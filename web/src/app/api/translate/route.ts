import { NextResponse } from "next/server";
import { getCorsHeaders, guardApiRequestShared, handleCorsPreflight } from "@/lib/api-guard";
import { resolveEnglishVerbConjugation } from "@/lib/verb-lookup";
import { levenshtein } from "@/lib/text";
import {
  TRANSLATION_CACHE_HEADERS,
  cacheKeyOf,
  translationCache,
} from "@/lib/translation-cache";
import { readCachedTranslation, writeCachedTranslation } from "@/lib/translation-store";
import { preferWordTap, translateWithWordTap, wordTapCacheKey, wordTapPair, usableWordTapOutput, type WordTapPair } from "@/lib/wordtap-translator";
import { resolveWordTapSelection } from "@/lib/wordtap-fallback";

export async function OPTIONS(req: Request) {
  return handleCorsPreflight(req);
}

const MAX_TRANSLATE_CHARS = 2000;

type GoogleTranslateData = unknown[];

type SpellCorrection = {
  originalText: string;
  correctedText: string;
  autoCorrected: boolean;
};

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export async function GET(req: Request) {
  const blocked = await guardApiRequestShared(req, "translate", 60, 6000);
  if (blocked) return blocked;

  const corsHeaders = getCorsHeaders(req);
  const url = new URL(req.url);
  const text = (url.searchParams.get("text") || "").trim().slice(0, MAX_TRANSLATE_CHARS);
  const src = url.searchParams.get("src") || "auto";
  const target = url.searchParams.get("target") || "ar";
  const forceExact = url.searchParams.get("forceExact") === "true";
  const provider = (url.searchParams.get("provider") || "google").toLowerCase();
  const context = (url.searchParams.get("context") || "").trim();
  const apiKey = (url.searchParams.get("apiKey") || req.headers.get("x-api-key") || "").trim();
  return handleTranslateCached(req, text, src, target, forceExact, provider, corsHeaders, context, apiKey, url.searchParams.get("strictProvider") === "true");
}

export async function POST(req: Request) {
  const blocked = await guardApiRequestShared(req, "translate", 60, 6000);
  if (blocked) return blocked;

  const corsHeaders = getCorsHeaders(req);
  try {
    const body = (await req.json()) as {
      text?: string;
      src?: string;
      target?: string;
      forceExact?: boolean;
      provider?: string;
      context?: string;
      apiKey?: string;
      strictProvider?: boolean;
    };
    const text = (body.text || "").trim().slice(0, MAX_TRANSLATE_CHARS);
    const src = body.src || "auto";
    const target = body.target || "ar";
    const forceExact = Boolean(body.forceExact);
    const provider = (body.provider || "google").toLowerCase();
    const context = (body.context || "").trim();
    const apiKey = (body.apiKey || req.headers.get("x-api-key") || "").trim();
    return handleTranslateCached(req, text, src, target, forceExact, provider, corsHeaders, context, apiKey, body.strictProvider === true);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Invalid JSON") },
      { status: 400, headers: corsHeaders },
    );
  }
}

function isInflectionOrPlural(input: string, candidate: string): boolean {
  const a = input.toLowerCase().trim();
  const b = candidate.toLowerCase().trim();
  if (a === b) return true;
  const suffixes = ["s", "es", "d", "ed", "ing", "ly", "er", "est", "ment", "ness", "tion", "able", "al", "ic", "ity", "y"];
  for (const s of suffixes) {
    if (b === a + s || a === b + s) return true;
  }
  return false;
}

function cleanEnglishDefinition(str: string): string {
  return str
    .replace(/<[^>]+>/g, "")
    // Strip Chinese/Japanese/Korean characters in parentheses: (短程) or （差使）
    .replace(/\s*[\(\（\[\【][^\)\）\]\】]*[\u4e00-\u9fa5\u3040-\u30ff\u3400-\u4dbf]+[^\)\）\]\】]*[\)\）\]\】]/g, "")
    // Strip any remaining bare CJK characters
    .replace(/[\u4e00-\u9fa5\u3040-\u30ff\u3400-\u4dbf\uac00-\ud7af]+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

async function findSuggestCorrection(text: string): Promise<string | null> {
  const clean = text.trim();
  if (!clean || clean.length < 3 || clean.length > 50) return null;
  const lowerInput = clean.toLowerCase();

  try {
    const suggestUrl = `https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(clean)}`;
    const sRes = await fetch(suggestUrl, {
      signal: AbortSignal.timeout(2000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (!sRes.ok) return null;
    const sData = (await sRes.json()) as unknown[];
    const suggestions = Array.isArray(sData?.[1]) ? sData[1] : [];

    let bestCandidate: string | null = null;
    let lowestDist = 999;

    for (const raw of suggestions) {
      if (typeof raw !== "string") continue;
      const stripped = raw
        .replace(/[\u0600-\u06FF]+/g, "")
        .replace(
          /\b(meaning|translate|translation|definition|synonyms?|antonyms?|in python|in java|movie|film)\b/gi,
          "",
        )
        .replace(/[^a-zA-Z\s'-]/g, "")
        .trim();
      if (!stripped) continue;

      const tokens = stripped.split(/\s+/).filter(Boolean);
      const isSingle = !lowerInput.includes(" ");
      const candidateList = isSingle ? [tokens[0]].filter(Boolean) : [stripped, tokens[0]];

      for (const cand of candidateList) {
        if (!cand) continue;
        const candLower = cand.toLowerCase();
        if (!candLower || candLower === lowerInput) continue;
        // Never suggest plurals or simple inflections of a word (e.g. "errands" for "errand")
        if (isInflectionOrPlural(lowerInput, candLower)) continue;

        const dist = levenshtein(lowerInput, candLower);
        const maxLen = Math.max(lowerInput.length, candLower.length);
        const similarity = 1 - dist / maxLen;

        const maxAllowedDist = maxLen >= 7 ? 4 : 3;
        if (dist <= maxAllowedDist && similarity >= 0.55) {
          if (dist < lowestDist) {
            lowestDist = dist;
            bestCandidate = candLower;
          }
        }
      }
    }

    return bestCandidate;
  } catch {
    return null;
  }
}

function normalizePartOfSpeech(raw: string): string {
  const p = raw.toLowerCase().replace(/[^a-z_-]/g, "");
  if (p === "n" || p === "noun" || p.startsWith("n-") || p.startsWith("n_")) return "noun";
  if (p === "v" || p === "verb" || p.startsWith("v-") || p === "vt" || p === "vi") return "verb";
  if (p === "adj" || p === "adjective" || p.startsWith("adj-")) return "adjective";
  if (p === "adv" || p === "adverb" || p.startsWith("adv-")) return "adverb";
  if (p === "prep" || p === "preposition") return "preposition";
  if (p === "conj" || p === "conjunction") return "conjunction";
  if (p === "pron" || p === "pronoun") return "pronoun";
  if (p === "phrase" || p === "phr") return "phrase";
  if (p === "idiom") return "idiom";
  if (p === "past") return "past";
  if (p === "present") return "present";
  if (p === "past_participle") return "past_participle";
  if (p === "continuous") return "continuous";
  return "";
}

async function translateWithGemini(
  text: string,
  src: string,
  target: string,
  context = "",
  customKey = "",
) {
  const apiKey = customKey || process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const prompt =
      context && context.length > text.length
        ? `Translate the word or short phrase "${text}" into language code "${target}". Context from media dialogue: "${context}". Return a JSON object with keys "translation" (string) and "detectedSrc" (string code). Return only raw JSON without formatting.`
        : `Translate "${text}" into language code "${target}". Return a JSON object with keys "translation" (string) and "detectedSrc" (string code). Return only raw JSON without formatting.`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      console.warn("Gemini translate error status:", res.status);
      return null;
    }

    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return null;

    const parsed = JSON.parse(raw.replace(/```json/g, "").replace(/```/g, "").trim());
    if (!parsed || !parsed.translation) return null;

    return {
      text,
      translation: String(parsed.translation).trim(),
      // Unknown source stays unknown instead of being mislabeled as English.
      detectedSrcLang: parsed.detectedSrc || src,
      sourcePronunciation: "",
      targetPronunciation: "",
      definitions: [],
      sourceDefinitions: [],
      correction: null,
      provider: "gemini",
    };
  } catch (err) {
    console.warn("Gemini fallback exception:", err);
    return null;
  }
}

/**
 * Cache layer in front of `handleTranslate`.
 *
 * - In-process LRU: repeat lookups inside one serverless instance never leave it.
 * - `s-maxage` on GET: the CDN answers across instances and across users.
 * - Requests that bring a personal `apiKey` bypass the cache entirely.
 */
async function handleTranslateCached(
  req: Request,
  text: string,
  src: string,
  target: string,
  forceExact: boolean,
  provider: string,
  corsHeaders: Record<string, string>,
  context: string,
  apiKey: string,
  strictProvider = false,
  skipWordTapPreference = false,
) {
  const preferred = !skipWordTapPreference && preferWordTap(text, src, target, provider, context, apiKey);
  const explicit = provider === "wordtap";
  if (explicit || preferred) {
    const localHeaders = { ...corsHeaders, "Cache-Control": "no-store" };
    const pair = wordTapPair(text, src, target);
    const native = async (direction: WordTapPair) => {
      const key = wordTapCacheKey(text, direction);
      // Strict requests remain uncached for genuine native-engine health checks.
      if (!strictProvider && !apiKey) {
        const hit = translationCache.get(key) || await readCachedTranslation(key);
        if (hit && typeof hit === "object" && "provider" in hit && hit.provider === "wordtap" &&
          "translation" in hit && typeof hit.translation === "string" && usableWordTapOutput(text, direction, hit.translation)) {
          translationCache.set(key, hit);
          return { ...hit, translation: hit.translation, provider: "wordtap" };
        }
      }
      const result = await translateWithWordTap(text, direction);
      if (result && !strictProvider && !apiKey) {
        translationCache.set(key, result);
        await writeCachedTranslation(key, result);
      }
      return result;
    };
    if (explicit && !strictProvider) {
      const result = await resolveWordTapSelection(text, src, target, native, async (alternative) => {
        const response = await handleTranslateCached(req, text, src, target, forceExact, alternative,
          corsHeaders, context, apiKey, false, true);
        if (!response.ok) return null;
        const body = await response.json().catch(() => null);
        if (!body || typeof body.translation !== "string" || !body.translation.trim()) return null;
        return { ...body, provider: typeof body.provider === "string" ? body.provider : "google" };
      }, context);
      if (result) return NextResponse.json({ ...result, requestedProvider: "wordtap" }, { headers: localHeaders });
      return NextResponse.json({ error: "All translation providers are unavailable" }, { status: 503, headers: localHeaders });
    }
    if (pair && text.trim()) {
      const result = await native(pair);
      if (result) return NextResponse.json(result, { headers: localHeaders });
    }
    if (explicit) return NextResponse.json({ error: pair ? "WordTap translation engine is unavailable" : "Select English and Arabic explicitly" },
      { status: pair ? 503 : 400, headers: localHeaders });
    // Automatic phrase preference falls back without polluting native cache.
  }

  const canCache = !apiKey;
  const cacheable = req.method === "GET" && !preferred;
  const key = cacheKeyOf({ text, src, target, provider, forceExact, context });

  const respond = (body: unknown, source: string) =>
    NextResponse.json(body, {
      headers: {
        ...corsHeaders,
        "X-WT-Cache": source,
        ...(cacheable ? { "Cache-Control": TRANSLATION_CACHE_HEADERS } : preferred ? { "Cache-Control": "no-store" } : {}),
      },
    });

  if (canCache) {
    const hit = translationCache.get(key);
    if (hit) return respond(hit, "hit");

    // L2: shared across instances and users (durable Postgres cache).
    const stored = await readCachedTranslation(key);
    if (stored && typeof stored === "object") {
      translationCache.set(key, stored);
      return respond(stored, "db-hit");
    }
  }

  const res = await handleTranslate(text, src, target, forceExact, provider, corsHeaders, context, apiKey);
  if (!canCache) return res;
  if (res.status !== 200) {
    if (res.status === 429 || res.status >= 500) {
      const stale = await readCachedTranslation(key, true);
      if (stale && typeof stale === "object") return respond(stale, "stale-db-hit");
    }
    return res;
  }

  let body: unknown;
  try {
    body = await res.clone().json();
  } catch {
    return res;
  }
  if (!body || typeof body !== "object" || !("translation" in body) || typeof body.translation !== "string" || !body.translation.trim()) return res;

  translationCache.set(key, body);
  await writeCachedTranslation(key, body);
  const headers = new Headers(res.headers);
  headers.set("X-WT-Cache", "miss");
  if (cacheable) headers.set("Cache-Control", TRANSLATION_CACHE_HEADERS);
  else if (preferred) headers.set("Cache-Control", "no-store");
  return new NextResponse(JSON.stringify(body), { status: 200, headers });
}

async function handleTranslate(
  text: string,
  src: string,
  target: string,
  forceExact = false,
  provider = "google",
  corsHeaders: Record<string, string> = {},
  context = "",
  apiKey = "",
) {
  try {
    if (!text) {
      return NextResponse.json(
        {
          text: "",
          translation: "",
          detectedSrcLang: src === "auto" ? "en" : src,
          sourcePronunciation: "",
          targetPronunciation: "",
          definitions: [],
          sourceDefinitions: [],
          correction: null,
          provider,
        },
        { headers: corsHeaders },
      );
    }

    // Direct custom key bypass if user provided a personal AI key
    if (apiKey) {
      const aiDirect = await translateWithGemini(text, src, target, context, apiKey);
      if (aiDirect) {
        return NextResponse.json(aiDirect, { headers: corsHeaders });
      }
    }

    // -------------------------------------------------------------------------
    // Provider: U-Dictionary (Youdao Deep Dictionary API)
    // -------------------------------------------------------------------------
    if (provider === "udictionary") {
      try {
        const udictUrl = `https://dict.youdao.com/jsonapi?q=${encodeURIComponent(text)}`;
        const udictRes = await fetch(udictUrl, {
          signal: AbortSignal.timeout(6000),
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
        });

        let uData = udictRes.ok ? ((await udictRes.json()) as Record<string, unknown>) : null;

        // Dynamic Did-You-Mean Spell Suggestion
        let correction: SpellCorrection | null = null;
        const queryWord = text;
        const hasDirectDefs = Boolean(uData?.ee || uData?.collins);

        // Only search for typo suggestion if the word is NOT already a recognized word in the dictionary
        if (!forceExact && !hasDirectDefs) {
          const candidate = await findSuggestCorrection(text);
          if (candidate && candidate.toLowerCase() !== text.trim().toLowerCase()) {
            correction = {
              correctedText: candidate,
              originalText: text,
              autoCorrected: false,
            };

            // A suggestion must not silently substitute another dictionary entry.
            // Fall back to translation of the original spelling.
            uData = null;
          }
        }

        // Youdao can return an approximate headword for an incomplete query.
        const simpleWord = (uData?.simple as { word?: Array<{ return_phrase?: string; "return-phrase"?: { l?: { i?: string } } }> } | undefined)?.word?.[0];
        const returnedHeadword = simpleWord?.return_phrase || simpleWord?.["return-phrase"]?.l?.i;
        if (typeof returnedHeadword === "string" && returnedHeadword.trim().toLowerCase() !== text.trim().toLowerCase()) {
          uData = null;
        }

        if (uData) {
          const simple = uData.simple as { word?: Array<{ usphone?: string; ukphone?: string }> } | undefined;
          const usphone = simple?.word?.[0]?.usphone || simple?.word?.[0]?.ukphone || "";
          const sourcePronunciation = usphone ? `/${usphone}/` : "";

          // 1. Extract Monolingual Source Definitions (English definitions of the source word)
          const sourceDefinitions: Array<{ partOfSpeech: string; text: string }> = [];
          const ee = uData.ee as {
            word?: {
              trs?: Array<{
                pos?: string;
                tr?: Array<{ l?: { i?: string }; i?: string }>;
              }>;
            };
          } | undefined;

          if (Array.isArray(ee?.word?.trs)) {
            for (const item of ee.word.trs) {
              const pos = normalizePartOfSpeech(item.pos || "") || "noun";
              if (Array.isArray(item.tr)) {
                for (const t of item.tr) {
                  const m = t.l?.i || (typeof t.i === "string" ? t.i : "");
                  if (m && typeof m === "string") {
                    const clean = cleanEnglishDefinition(m);
                    if (clean && !sourceDefinitions.some((sd) => sd.text === clean)) {
                      sourceDefinitions.push({ partOfSpeech: pos, text: clean });
                    }
                  }
                }
              }
            }
          }

          // Extract Collins English definitions if available
          const collins = uData.collins as {
            collins_entries?: Array<{
              entries?: {
                entry?: Array<{
                  pos_entry?: { pos?: string };
                  tran_entry?: Array<{
                    pos_entry?: { pos?: string };
                    tran?: string;
                  }>;
                }>;
              };
            }>;
          } | undefined;

          const cEntries = collins?.collins_entries?.[0]?.entries?.entry || [];
          for (const ce of cEntries) {
            for (const te of ce.tran_entry || []) {
              const pos =
                normalizePartOfSpeech(te.pos_entry?.pos || "") ||
                normalizePartOfSpeech(ce.pos_entry?.pos || "") ||
                "noun";
              if (te.tran) {
                const clean = cleanEnglishDefinition(String(te.tran));
                if (clean && !sourceDefinitions.some((sd) => sd.text === clean)) {
                  sourceDefinitions.push({ partOfSpeech: pos, text: clean });
                }
              }
            }
          }

          // Extract authentic example sentences
          const authSents = uData.auth_sents_part as {
            sent?: Array<{ foreign?: string; source?: string }>;
          } | undefined;

          const examples = (authSents?.sent || [])
            .slice(0, 24)
            .map((s) => ({
              sentence: String(s.foreign || "").replace(/<[^>]+>/g, "").trim(),
              source: String(s.source || "").replace(/<[^>]+>/g, "").trim(),
            }))
            .filter((ex) => Boolean(ex.sentence));

          // 2. Extract Bilingual Target Alternative Translations (e.g. Arabic words)
          let translation = "";
          const targetAlternatives: Array<{ partOfSpeech: string; meanings: string[] }> = [];

          const ec = uData.ec as {
            word?: Array<{ trs?: Array<{ tr?: Array<{ l?: { i?: string[] } }> }> }>;
          } | undefined;

          if (target.startsWith("zh")) {
            translation = ec?.word?.[0]?.trs?.[0]?.tr?.[0]?.l?.i?.[0] || "";
          }

          const translateQuery = !hasDirectDefs && queryWord ? queryWord : text;
          try {
            const transUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
              src,
            )}&tl=${encodeURIComponent(target)}&dt=t&dt=bd&q=${encodeURIComponent(translateQuery)}`;
            const transRes = await fetch(transUrl, { signal: AbortSignal.timeout(4000) });
            if (transRes.ok) {
              const transData = await transRes.json();
              if (!translation) {
                translation = Array.isArray(transData?.[0])
                  ? transData[0].map((p: [string]) => p[0]).join("")
                  : "";
              }
              if (Array.isArray(transData?.[1])) {
                for (const g of transData[1]) {
                  if (Array.isArray(g) && typeof g[0] === "string" && Array.isArray(g[1])) {
                    const pos = normalizePartOfSpeech(g[0]) || g[0].toLowerCase();
                    const meanings = g[1]
                      .filter((m: unknown): m is string => typeof m === "string" && Boolean(m.trim()))
                      .slice(0, 8);
                    if (meanings.length > 0) {
                      targetAlternatives.push({ partOfSpeech: pos, meanings });
                    }
                  }
                }
              }
            }
          } catch {}

          const englishSource = src === "auto" || src.toLowerCase().split("-")[0] === "en";
          const verbInfo = englishSource ? await resolveEnglishVerbConjugation(queryWord, {
            hasVerbEvidence: sourceDefinitions.some(d => d.partOfSpeech === "verb") ||
              targetAlternatives.some(d => d.partOfSpeech === "verb"),
            hasParticipialEvidence: /(?:ed|ing)$/i.test(queryWord) &&
              sourceDefinitions.some(d => d.partOfSpeech === "adjective"),
          }) : null;
          const posSet = new Set<string>();
          for (const sd of sourceDefinitions) {
            if (sd.partOfSpeech) posSet.add(sd.partOfSpeech);
          }
          for (const alt of targetAlternatives) {
            if (alt.partOfSpeech) posSet.add(alt.partOfSpeech);
          }
          if (verbInfo) posSet.add("verb");
          const partsOfSpeech = Array.from(posSet);

          if (!translation.trim()) throw new Error("Dictionary returned no target-language translation");
          return NextResponse.json(
            {
              text,
              translation,
              detectedSrcLang: src === "auto" ? "en" : src,
              sourcePronunciation,
              targetPronunciation: "",
              definitions: targetAlternatives,
              sourceDefinitions,
              partsOfSpeech,
              primaryPartOfSpeech: partsOfSpeech[0] || null,
              correction,
              verbInfo,
              examples,
              provider: "udictionary",
            },
            { headers: corsHeaders },
          );
        }
      } catch (uErr) {
        console.warn("U-Dictionary lookup failed, falling back to Google:", uErr);
      }
    }

    // -------------------------------------------------------------------------
    // Provider: Google Translate (Default primary)
    // -------------------------------------------------------------------------
    const dtParams = forceExact
      ? "&dt=t&dt=bd&dt=rm&dt=at&dt=rw&dt=md"
      : "&dt=t&dt=bd&dt=rm&dt=qca&dt=sp&dt=at&dt=rw&dt=md";

    const url = `https://translate.googleapis.com/translate_a/single?client=dict-chrome-ex&sl=${encodeURIComponent(
      src,
    )}&tl=${encodeURIComponent(target)}${dtParams}&q=${encodeURIComponent(text)}`;

    let data: GoogleTranslateData | null = null;
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(6000),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });

      if (res.ok) {
        data = (await res.json()) as GoogleTranslateData;
      }
    } catch (err: unknown) {
      console.warn("Google translate primary fetch error, trying gtx fallback:", err);
    }

    // Resilient fallback to secondary gtx client if primary was throttled or failed
    if (!data) {
      try {
        const fallbackUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
          src,
        )}&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`;
        const fbRes = await fetch(fallbackUrl, {
          signal: AbortSignal.timeout(5000),
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
        });
        if (fbRes.ok) {
          data = (await fbRes.json()) as GoogleTranslateData;
        }
      } catch (fbErr: unknown) {
        console.warn("Google translate fallback error:", fbErr);
      }
    }

    let correction: {
      correctedText: string;
      originalText: string;
      autoCorrected: boolean;
    } | null = null;

    const isLatinInput = /^[a-zA-Z\s'-]+$/.test(text);

    if (
      !forceExact &&
      data &&
      Array.isArray(data[7]) &&
      data[7].length >= 2 &&
      typeof data[7][1] === "string" &&
      data[7][1].trim()
    ) {
      const clean = data[7][1].replace(/<[^>]+>/g, "").trim();
      const isLatinCorrection = /^[a-zA-Z\s'-]+$/.test(clean);
      if ((!isLatinInput || isLatinCorrection) && clean.toLowerCase() !== text.toLowerCase()) {
        correction = {
          correctedText: clean,
          originalText: text,
          autoCorrected: Boolean(data[7][5]),
        };
      }
    }

    // Retry with sl=en to surface spell correction when auto-detect misclassifies an English typo
    if (
      !forceExact &&
      !correction &&
      (src === "auto" || src === "en") &&
      isLatinInput
    ) {
      try {
        const enUrl = `https://translate.googleapis.com/translate_a/single?client=dict-chrome-ex&sl=en&tl=${encodeURIComponent(
          target,
        )}&dt=t&dt=bd&dt=rm&dt=qca&dt=sp&q=${encodeURIComponent(text)}`;
        const enRes = await fetch(enUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
        });
        if (enRes.ok) {
          const enData = (await enRes.json()) as GoogleTranslateData;
          if (
            Array.isArray(enData[7]) &&
            enData[7].length >= 2 &&
            typeof enData[7][1] === "string" &&
            enData[7][1].trim()
          ) {
            const clean = enData[7][1].replace(/<[^>]+>/g, "").trim();
            const isLatinCorrection = /^[a-zA-Z\s'-]+$/.test(clean);
            if ((!isLatinInput || isLatinCorrection) && clean.toLowerCase() !== text.toLowerCase()) {
              data = enData;
              correction = {
                correctedText: clean,
                originalText: text,
                autoCorrected: Boolean(enData[7][5]),
              };
            }
          }
        }
      } catch {
        // ignore retry error
      }
    }

    if (data && Array.isArray(data[0])) {
      let translation = "";
      let sourcePronunciation = "";
      let targetPronunciation = "";

      for (const item of data[0]) {
        if (!Array.isArray(item)) continue;
        if (typeof item[0] === "string") {
          translation += item[0];
        }
        if (item[0] === null) {
          if (typeof item[2] === "string") targetPronunciation = item[2];
          if (typeof item[3] === "string") sourcePronunciation = item[3];
        }
      }

      const definitions: Array<{ partOfSpeech: string; meanings: string[] }> = [];
      if (Array.isArray(data[1])) {
        for (const entry of data[1]) {
          if (Array.isArray(entry) && typeof entry[0] === "string" && Array.isArray(entry[1])) {
            definitions.push({
              partOfSpeech: entry[0],
              meanings: entry[1]
                .filter((m: unknown): m is string => typeof m === "string")
                .slice(0, 5),
            });
          }
        }
      }

      const headword = Array.isArray(data[1]) && Array.isArray(data[1][0]) ? data[1][0][3] : undefined;
      const hasDict = Array.isArray(data[1]) && data[1].length > 0;
      const isEcho = translation.trim().toLowerCase() === text.trim().toLowerCase();
      const headwordDiffers =
        hasDict &&
        typeof headword === "string" &&
        headword.trim().toLowerCase() !== text.trim().toLowerCase();

      if (!forceExact && !correction && headwordDiffers && typeof headword === "string") {
        correction = {
          correctedText: headword.trim(),
          originalText: text,
          autoCorrected: false,
        };
      }

      const isLikelyTypo = !hasDict || isEcho || headwordDiffers;
      if (!forceExact && !correction && isLikelyTypo) {
        const candidate = await findSuggestCorrection(text);
        if (candidate) {
          correction = {
            correctedText: candidate,
            originalText: text,
            autoCorrected: false,
          };

          if (isEcho) {
            try {
              const candUrl = `https://translate.googleapis.com/translate_a/single?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(
                target,
              )}&dt=t&dt=bd&dt=rm&q=${encodeURIComponent(candidate)}`;
              const candRes = await fetch(candUrl, {
                signal: AbortSignal.timeout(2500),
                headers: {
                  "User-Agent":
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                },
              });
              if (candRes.ok) {
                const candData = (await candRes.json()) as GoogleTranslateData;
                if (
                  candData &&
                  Array.isArray(candData[0]) &&
                  Array.isArray(candData[0][0]) &&
                  typeof candData[0][0][0] === "string"
                ) {
                  translation = candData[0][0][0];
                  if (Array.isArray(candData[0][1])) {
                    if (typeof candData[0][1][2] === "string") targetPronunciation = candData[0][1][2];
                    if (typeof candData[0][1][3] === "string") sourcePronunciation = candData[0][1][3];
                  }
                  correction.autoCorrected = true;
                }
              }
            } catch {
              // ignore candidate translation error
            }
          }
        }
      }

      if (Array.isArray(data[5])) {
        for (const group of data[5]) {
          if (Array.isArray(group) && Array.isArray(group[2])) {
            const altMeanings: string[] = [];
            for (const item of group[2]) {
              if (Array.isArray(item) && typeof item[0] === "string" && item[0].trim()) {
                const alt = item[0].trim();
                if (!altMeanings.includes(alt) && alt.toLowerCase() !== translation.trim().toLowerCase()) {
                  altMeanings.push(alt);
                }
              }
            }
            if (altMeanings.length > 0) {
              const existingAlt = definitions.find((d) => d.partOfSpeech === "alternatives");
              if (existingAlt) {
                for (const m of altMeanings) {
                  if (!existingAlt.meanings.includes(m)) existingAlt.meanings.push(m);
                }
              } else {
                definitions.push({
                  partOfSpeech: "alternatives",
                  meanings: altMeanings.slice(0, 6),
                });
              }
            }
          }
        }
      }

      const detectedSrcLang =
        correction && correction.autoCorrected
          ? "en"
          : typeof data[2] === "string"
          ? data[2]
          : src === "auto"
          ? "en"
          : src;

      if (
        definitions.length === 0 &&
        text.trim().length >= 2 &&
        text.trim().length <= 40 &&
        !text.trim().includes(" ")
      ) {
        try {
          const dictUrl = `https://translate.googleapis.com/translate_a/single?client=dict-chrome-ex&sl=auto&tl=en&dt=bd&q=${encodeURIComponent(
            text.trim(),
          )}`;
          const dRes = await fetch(dictUrl, {
            signal: AbortSignal.timeout(2000),
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            },
          });
          if (dRes.ok) {
            const dJson = (await dRes.json()) as GoogleTranslateData;
            if (Array.isArray(dJson[1])) {
              for (const entry of dJson[1]) {
                if (Array.isArray(entry) && typeof entry[0] === "string" && Array.isArray(entry[1])) {
                  definitions.push({
                    partOfSpeech: entry[0],
                    meanings: entry[1]
                      .filter((m: unknown): m is string => typeof m === "string")
                      .slice(0, 5),
                  });
                }
              }
            }
          }
        } catch {
          // ignore dict error
        }
      }

      let verbBaseHint: string | undefined;
      if (Array.isArray(data[14]) && Array.isArray(data[14][0]) && typeof data[14][0][0] === "string") {
        verbBaseHint = data[14][0][0];
      } else if (typeof headword === "string") {
        verbBaseHint = headword;
      }

      let hasVerbInGoogleDef = false;
      const sourceDefinitions: Array<{ partOfSpeech: string; text: string }> = [];
      if (Array.isArray(data[12])) {
        for (const group of data[12]) {
          if (Array.isArray(group) && typeof group[0] === "string" && Array.isArray(group[1])) {
            const pos = normalizePartOfSpeech(group[0]) || group[0].toLowerCase();
            if (pos === "verb") hasVerbInGoogleDef = true;
            for (const item of group[1]) {
              if (Array.isArray(item) && typeof item[0] === "string" && item[0].trim()) {
                sourceDefinitions.push({ partOfSpeech: pos, text: item[0].trim() });
              }
            }
          }
        }
      }

      const isEnglish = detectedSrcLang.split("-")[0].toLowerCase() === "en";
      const hasVerbEvidence = hasVerbInGoogleDef || definitions.some(d => normalizePartOfSpeech(d.partOfSpeech) === "verb");
      const verbInfo = isEnglish && /^[a-z]{2,30}$/i.test(text.trim())
        ? await resolveEnglishVerbConjugation(text, {
            hintBase: verbBaseHint,
            hasVerbEvidence,
            hasParticipialEvidence: /(?:ed|ing)$/i.test(text.trim()) &&
              (sourceDefinitions.some(d => d.partOfSpeech === "adjective") ||
                definitions.some(d => normalizePartOfSpeech(d.partOfSpeech) === "adjective")),
          })
        : null;

      const posSet = new Set<string>();
      for (const d of definitions) {
        const norm = normalizePartOfSpeech(d.partOfSpeech);
        if (norm) posSet.add(norm);
      }
      for (const sd of sourceDefinitions) {
        const norm = normalizePartOfSpeech(sd.partOfSpeech);
        if (norm) posSet.add(norm);
      }
      if (verbInfo || hasVerbInGoogleDef) {
        posSet.add("verb");
        if (verbInfo) {
          for (const t of verbInfo.currentTenses) {
            if (t === "past") posSet.add("past");
            if (t === "past_participle") posSet.add("past_participle");
            if (t === "present_participle") posSet.add("continuous");
            if (t === "base") posSet.add("present");
          }
        }
      }

      // Enrich parts of speech & dictionary alternatives when Google omits dictionary POS
      // (e.g. colloquial Arabic spelling like "مظبوط" -> standard "مضبوط", or single-word EN translations)
      if (posSet.size === 0 && !/\s/.test(text.trim())) {
        const cleanSingle = text.trim();
        const isArabicSingle = /[\u0600-\u06FF]/.test(cleanSingle);

        if (isArabicSingle) {
          const arVariants: string[] = [];
          if (cleanSingle.includes("ظ")) arVariants.push(cleanSingle.replace(/ظ/g, "ض"));
          if (cleanSingle.endsWith("ه") && cleanSingle.length >= 3) {
            arVariants.push(cleanSingle.slice(0, -1) + "ة");
          }
          if (cleanSingle.endsWith("ى") && cleanSingle.length >= 3) {
            arVariants.push(cleanSingle.slice(0, -1) + "ي");
          }
          for (const variant of arVariants) {
            if (posSet.size > 0) break;
            try {
              const vUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=${encodeURIComponent(
                target,
              )}&dt=bd&dt=md&q=${encodeURIComponent(variant)}`;
              const vRes = await fetch(vUrl, { signal: AbortSignal.timeout(2500) });
              if (!vRes.ok) continue;
              const vData = (await vRes.json()) as GoogleTranslateData;
              if (Array.isArray(vData[1])) {
                for (const entry of vData[1]) {
                  if (Array.isArray(entry) && typeof entry[0] === "string" && Array.isArray(entry[1])) {
                    const normPos = normalizePartOfSpeech(entry[0]);
                    if (normPos) posSet.add(normPos);
                    const meanings = entry[1]
                      .filter((m: unknown): m is string => typeof m === "string" && m.trim().length > 0)
                      .slice(0, 6);
                    if (meanings.length > 0) {
                      definitions.push({
                        partOfSpeech: normPos || entry[0].toLowerCase(),
                        meanings,
                      });
                    }
                  }
                }
              }
            } catch {
              // ignore enrichment timeout
            }
          }
        }

        // General single-word English POS fallback (e.g. translating into a single English word)
        if (posSet.size === 0) {
          const englishCandidate =
            target.toLowerCase().startsWith("en") && /^[A-Za-z][A-Za-z'-]{1,30}$/.test(translation.trim())
              ? translation.trim()
              : detectedSrcLang.toLowerCase().startsWith("en") && /^[A-Za-z][A-Za-z'-]{1,30}$/.test(cleanSingle)
              ? cleanSingle
              : null;

          if (englishCandidate) {
            try {
              const eUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=bd&dt=md&q=${encodeURIComponent(
                englishCandidate,
              )}`;
              const eRes = await fetch(eUrl, { signal: AbortSignal.timeout(2500) });
              if (eRes.ok) {
                const eData = (await eRes.json()) as GoogleTranslateData;
                if (Array.isArray(eData[1])) {
                  for (const entry of eData[1]) {
                    if (Array.isArray(entry) && typeof entry[0] === "string") {
                      const normPos = normalizePartOfSpeech(entry[0]);
                      if (normPos) posSet.add(normPos);
                    }
                  }
                }
                if (Array.isArray(eData[12])) {
                  for (const group of eData[12]) {
                    if (Array.isArray(group) && typeof group[0] === "string") {
                      const normPos = normalizePartOfSpeech(group[0]);
                      if (normPos) posSet.add(normPos);
                    }
                  }
                }
              }
            } catch {
              // ignore enrichment timeout
            }
          }
        }
      }

      const partsOfSpeech = Array.from(posSet);
      const primaryPartOfSpeech = partsOfSpeech[0] || null;

      return NextResponse.json(
        {
          text,
          translation: translation || text,
          detectedSrcLang,
          sourcePronunciation,
          targetPronunciation,
          definitions,
          sourceDefinitions,
          partsOfSpeech,
          primaryPartOfSpeech,
          correction,
          verbInfo,
          provider: "google",
        },
        { headers: corsHeaders },
      );
    }

    // Secondary fallback: Free Google GTX single endpoint
    const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      src,
    )}&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`;
    const gtxRes = await fetch(gtxUrl, { signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (gtxRes?.ok) {
      const gtxData = await gtxRes.json();
      const translation = Array.isArray(gtxData?.[0])
        ? gtxData[0].map((p: [string]) => p[0]).join("")
        : "";
      if (!translation.trim()) throw new Error("Empty Google translation");
      // data[2] is the language Google detected; claiming "en" here filed
      // German/French/Spanish words under English.
      const gtxDetected =
        typeof gtxData?.[2] === "string" ? gtxData[2].toLowerCase() : "";
      return NextResponse.json(
        {
          text,
          translation,
          detectedSrcLang: src === "auto" ? gtxDetected || "auto" : src,
          sourcePronunciation: "",
          targetPronunciation: "",
          definitions: [],
          sourceDefinitions: [],
          correction: null,
          provider: "google",
        },
        { headers: corsHeaders },
      );
    }

    // Tertiary fallback: Context-aware Gemini AI Translation
    const geminiFallback = await translateWithGemini(text, src, target, context, apiKey);
    if (geminiFallback) {
      return NextResponse.json(geminiFallback, { headers: corsHeaders });
    }

    throw new Error("All translation providers failed");
  } catch (err: unknown) {
    console.error("Translation API error:", err);
    return NextResponse.json(
      { error: getErrorMessage(err, "Translation failed") },
      { status: 500, headers: corsHeaders },
    );
  }
}
