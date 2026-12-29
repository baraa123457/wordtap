// Service worker: translation, TTS audio, context menus, and syncing saved words to WordTap.
import { CONFIG, getWebsiteUrl, normalizePdfUrl } from "./config.js";

// ---------------------------------------------------------------------------
// Translation & TTS
// ---------------------------------------------------------------------------
const CACHE_VERSION = "v6|";
const cache = new Map();
const ttsCache = new Map();

// Initialize persistent translation cache from chrome.storage.local (versioned to purge stale spellcheck entries)
chrome.storage.local.get({ tr_cache: {} }).then(({ tr_cache }) => {
  if (tr_cache && typeof tr_cache === "object") {
    for (const [k, v] of Object.entries(tr_cache)) {
      if (k && k.startsWith(CACHE_VERSION) && v && typeof v === "object") cache.set(k, v);
    }
  }
}).catch(() => {});

let persistCacheTimer = null;
const pendingCacheBatch = new Map();

function persistCacheEntry(key, value) {
  if (cache.size > 1500) cache.delete(cache.keys().next().value);
  cache.set(key, value);
  pendingCacheBatch.set(key, value);

  if (!persistCacheTimer) {
    persistCacheTimer = setTimeout(async () => {
      persistCacheTimer = null;
      try {
        const { tr_cache = {} } = await chrome.storage.local.get({ tr_cache: {} });
        const batchSnapshot = new Map(pendingCacheBatch);
        pendingCacheBatch.clear();
        for (const [k, v] of batchSnapshot.entries()) {
          tr_cache[k] = v;
        }

        // Keep local cache bounded to 1,000 items
        const keys = Object.keys(tr_cache);
        if (keys.length > 1000) {
          for (let i = 0; i < keys.length - 1000; i++) {
            delete tr_cache[keys[i]];
          }
        }
        await chrome.storage.local.set({ tr_cache });
      } catch (_) {}
    }, 1500);
  }
}

function stripHtmlTags(str) {
  return String(str || "").replace(/<[^>]+>/g, "").trim();
}

function isInflectionOrPlural(input, candidate) {
  const a = input.toLowerCase().trim();
  const b = candidate.toLowerCase().trim();
  if (a === b) return true;
  const suffixes = ["s", "es", "d", "ed", "ing", "ly", "er", "est", "ment", "ness", "tion", "able", "al", "ic", "ity", "y"];
  for (const s of suffixes) {
    if (b === a + s || a === b + s) return true;
  }
  return false;
}

function levenshtein(a, b) {
  const an = a.length;
  const bn = b.length;
  if (an === 0) return bn;
  if (bn === 0) return an;
  const matrix = Array.from({ length: bn + 1 }, () => Array(an + 1).fill(0));
  for (let i = 0; i <= an; ++i) matrix[0][i] = i;
  for (let i = 1; i <= bn; ++i) matrix[i][0] = i;
  for (let i = 1; i <= bn; ++i) {
    for (let j = 1; j <= an; ++j) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          Math.min(matrix[i][j - 1] + 1, matrix[i - 1][j] + 1)
        );
      }
    }
  }
  return matrix[bn][an];
}

async function findSuggestCorrection(text) {
  const clean = text.trim();
  if (!clean || clean.length < 3 || clean.length > 50) return null;
  const lowerInput = clean.toLowerCase();

  try {
    const suggestUrl = `https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(clean)}`;
    const sRes = await fetch(suggestUrl, { signal: AbortSignal.timeout(2500) });
    if (!sRes.ok) return null;
    const sData = await sRes.json();
    const suggestions = Array.isArray(sData && sData[1]) ? sData[1] : [];

    let bestCandidate = null;
    let lowestDist = 999;

    for (const raw of suggestions) {
      if (typeof raw !== "string") continue;
      const stripped = raw
        .replace(/[\u0600-\u06FF]+/g, "")
        .replace(/\b(meaning|translate|translation|definition|synonyms?|antonyms?|in python|in java|movie|film)\b/gi, "")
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
        if (isInflectionOrPlural(lowerInput, candLower)) continue;
        const maxLen = Math.max(lowerInput.length, candLower.length);

        const maxAllowedDist = maxLen >= 7 ? 3 : 2;
        if (Math.abs(lowerInput.length - candLower.length) > maxAllowedDist) continue;
        const dist = levenshtein(lowerInput, candLower);
        const similarity = 1 - dist / maxLen;
        if (dist <= maxAllowedDist && similarity >= 0.6) {
          if (dist < lowestDist) {
            lowestDist = dist;
            bestCandidate = candLower;
          }
        }
      }
    }

    return bestCandidate;
  } catch (_) {
    return null;
  }
}

// Only use dictionary evidence for the exact English word, never guess from suffixes.
function normalizePos(value) {
  const key = String(value || "").trim().toLowerCase().replace(/\.$/, "");
  const aliases = { n: "noun", v: "verb", vt: "verb", vi: "verb", adj: "adjective", adv: "adverb", pron: "pronoun", prep: "preposition", conj: "conjunction", interj: "interjection" };
  return aliases[key] || (["noun", "verb", "adjective", "adverb", "pronoun", "preposition", "conjunction", "interjection", "determiner", "article", "numeral", "phrase", "idiom"].includes(key) ? key : null);
}

async function lookupEnglishPos(text, language, timeout = 2200) {
  const word = text.trim().toLowerCase();
  if (!/^en(?:-|$)/i.test(language) || !/^[a-z][a-z'-]{0,39}$/.test(word)) return [];
  try {
    const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { signal: AbortSignal.timeout(timeout) });
    if (!response.ok) return [];
    const entries = await response.json();
    if (!Array.isArray(entries)) return [];
    return [...new Set(entries.filter(entry => entry?.word?.toLowerCase() === word).flatMap(entry => Array.isArray(entry.meanings) ? entry.meanings.map(meaning => normalizePos(meaning.partOfSpeech)).filter(Boolean) : []))];
  } catch (_) {
    return [];
  }
}

async function translate(text, target, srcLang = "auto", context = "", requestedProvider = null, preload = false, onMeaning = null, triedWordTap = false, subtitle = false) {
  let provider = requestedProvider;
  if (!provider) {
    const s = await chrome.storage.sync.get({ translationProvider: "google" }).catch(() => ({}));
    provider = s.translationProvider || "google";
  }

  let sl = srcLang && srcLang !== "auto" ? srcLang.toLowerCase() : "auto";

  // Fast offline context inference if language is auto (0ms, zero network delay)
  if (sl === "auto" && context) {
    const c = context.toLowerCase();
    if (/[äöüß]/.test(c)) sl = "de";
    else if (/[éèêëàâùûîïôçœæ]/.test(c)) sl = "fr";
    else if (/[áéíóúüñ¿¡]/.test(c)) sl = "es";
    else if (/[àèéìíîòóùú]/.test(c)) sl = "it";
    else if (/[ğüşöçıİ]/.test(c)) sl = "tr";
    else if (/[\u0400-\u04FF]/.test(c)) sl = "ru";
    else if (/[\u0600-\u06FF]/.test(c)) sl = "ar";
    else if (/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(c)) sl = "ja";
    else if (/[\uac00-\ud7af]/.test(c)) sl = "ko";
  }

  const key = CACHE_VERSION + JSON.stringify([provider, sl, target, text.trim(), String(context || "").trim()]);
  if (cache.has(key)) return cache.get(key);

  if (provider === "wordtap") {
    async function gateway() {
      const webUrl = await getWebsiteUrl();
      const response = await fetch(`${webUrl}/api/translate`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, src: sl, target, context, provider: "wordtap" }),
        signal: AbortSignal.timeout(subtitle ? 6000 : 35000),
      });
      if (response.ok) {
        const body = await response.json();
        if (typeof body?.translation === "string" && body.translation.trim()) {
          onMeaning?.(body.translation);
          const detected = body.detectedSrcLang || sl;
          const partsOfSpeech = Array.isArray(body.partsOfSpeech) ? body.partsOfSpeech.map(normalizePos).filter(Boolean) : [];
          if (!partsOfSpeech.length) partsOfSpeech.push(...await lookupEnglishPos(text, detected, subtitle ? 450 : 2200));
          const result = {
            text: body.translation, src: detected, partsOfSpeech: [...new Set(partsOfSpeech)],
            pos: partsOfSpeech[0] || null, alternatives: [], correction: body.correction || null,
            phonetic: body.sourcePronunciation || "", examples: body.examples || [],
            provider: body.provider || "google",
          };
          // Do not cache a fallback under the selected native provider's namespace.
          if (!preload && result.provider === "wordtap") persistCacheEntry(key, result);
          return result;
        }
      }
      throw new Error("WordTap returned no translation");
    }
    const direct = () => translate(text, target, sl, context, "google", preload, onMeaning, true, subtitle);
    try {
      if (subtitle && (!preload || onMeaning?.clicked)) {
        // Keep the gateway alive if direct Google access is blocked. Start the
        // existing fallback early only when a clicked word is still waiting.
        const primary = gateway();
        let timer;
        // Keep the WordTap gateway as the preferred result, but start the direct
        // Google fallback quickly for a clicked subtitle word if it is still pending.
        const delayed = new Promise(resolve => { timer = setTimeout(resolve, 250); });
        try {
          // A preload only earns the early retry once someone clicks it.
          const retry = preload ? Promise.all([delayed, onMeaning.clicked]).then(() => null) : delayed;
          const first = await Promise.race([primary.catch(() => null), retry]);
          if (first) return first;
          return await Promise.any([primary, direct()]);
        } finally {
          clearTimeout(timer);
        }
      }
      try { return await gateway(); }
      catch (_) { return await direct(); }
    } catch (_) {
      return translate(text, target, sl, context, "udictionary", preload, onMeaning, true, subtitle);
    }
  }

  // -------------------------------------------------------------------------
  // Provider: U-Dictionary (Youdao Deep Dictionary API)
  // -------------------------------------------------------------------------
  if (provider === "udictionary") {
    try {
      const uRes = await fetch("https://dict.youdao.com/jsonapi?q=" + encodeURIComponent(text.trim()), {
        signal: AbortSignal.timeout(subtitle ? 1200 : 4000),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });
      if (uRes.ok) {
        const uData = await uRes.json();
        const simple = uData.simple?.word?.[0];
        const usphone = simple?.usphone || simple?.ukphone || "";
        const phonetic = usphone ? `/${usphone}/` : "";

        const partsOfSpeech = [];
        const altSet = new Set();
        const eeTrs = uData.ee?.word?.trs || [];
        for (const item of eeTrs) {
          if (item.pos) {
            const p = normalizePos(item.pos);
            if (p && !partsOfSpeech.includes(p)) partsOfSpeech.push(p);
          }
          if (Array.isArray(item.tr)) {
            for (const t of item.tr) {
              const defText = t.l?.i || t.i;
              if (defText && typeof defText === "string") altSet.add(defText);
            }
          }
        }

        let trans = "";
        let detectedSource = sl;
        if (target.startsWith("zh")) {
          trans = uData.ec?.word?.[0]?.trs?.[0]?.tr?.[0]?.l?.i?.[0] || "";
        }
        if (!trans) {
          const gUrl =
            "https://translate.googleapis.com/translate_a/single?client=gtx&sl=" +
            encodeURIComponent(sl) +
            "&tl=" +
            encodeURIComponent(target) +
            "&dt=t&dt=bd&q=" +
            encodeURIComponent(text);
          const gRes = await fetch(gUrl, { signal: AbortSignal.timeout(subtitle ? 1200 : 4000) });
          if (gRes.ok) {
            const gData = await gRes.json();
            trans = (gData[0] || []).map((p) => p[0]).join("");
            if (sl === "auto" && typeof gData[2] === "string") detectedSource = gData[2];
            if (Array.isArray(gData[1])) {
              for (const group of gData[1]) {
                if (Array.isArray(group) && Array.isArray(group[1])) {
                  for (const term of group[1]) {
                    if (term && typeof term === "string") altSet.add(term.trim());
                  }
                }
              }
            }
          }
        }

        const authSents = uData.auth_sents_part?.sent || [];
        const examples = authSents
          .slice(0, 2)
          .map((s) => String(s.foreign || "").replace(/<[^>]+>/g, "").trim())
          .filter(Boolean);

        if (trans.trim()) onMeaning?.(trans);
        if (!partsOfSpeech.length) partsOfSpeech.push(...await lookupEnglishPos(text, detectedSource, subtitle ? 450 : 2200));
        if (!trans.trim()) throw new Error("Dictionary returned no translation");
        const result = {
          text: trans,
          src: detectedSource,
          partsOfSpeech,
          pos: partsOfSpeech[0] || null,
          alternatives: Array.from(altSet).slice(0, 6),
          phonetic,
          examples,
          provider: "udictionary",
        };

        if (!preload) persistCacheEntry(key, result);
        return result;
      }
    } catch (e) {
      console.warn("Extension U-Dictionary lookup failed, falling back to Google:", e);
    }
  }

  // -------------------------------------------------------------------------
  // Provider: Google Translate with Multi-Client Rotation & Backend Failover
  // -------------------------------------------------------------------------

  let data = null;
  let actualProvider = "google";
  const canSwitch = provider === "google" && !triedWordTap;
  const clients = subtitle ? ["gtx", "dict-chrome-ex"] : ["dict-chrome-ex", "gtx", "webapp"];

  for (const client of clients) {
    const url =
      `https://translate.googleapis.com/translate_a/single?client=${client}&sl=` +
      encodeURIComponent(sl) +
      "&tl=" +
      encodeURIComponent(target) +
      "&dt=t&dt=bd&dt=md&dt=qca&dt=at&q=" +
      encodeURIComponent(text);

    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(subtitle ? 1100 : 1800) });
      if (res.ok) {
        const candidate = await res.json();
        if (!Array.isArray(candidate?.[0]) || !candidate[0].some(part => typeof part?.[0] === "string" && part[0].trim())) continue;
        data = candidate;
        if (data && data[2] && sl === "auto") {
          sl = data[2].toLowerCase();
        }
        break;
      }
      if (res.status === 429 || res.status === 403) break;
    } catch (netErr) {
      console.warn(`Translation client ${client} network error:`, netErr);
    }
  }

  // Never send a WordTap fallback back through the same gateway.
  if (!data && !triedWordTap) {
    try {
      const webUrl = await getWebsiteUrl();
      const s = await chrome.storage.sync.get({ customApiKey: "" }).catch(() => ({}));
      const fallbackRes = await fetch(`${webUrl}/api/translate`, {
        method: "POST",
        signal: AbortSignal.timeout(subtitle ? 3500 : 12000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          src: sl,
          target,
          context,
          provider: canSwitch ? "wordtap" : undefined,
          apiKey: s.customApiKey || undefined,
        }),
      });
      if (fallbackRes.ok) {
        const fbData = await fallbackRes.json();
        if (typeof fbData?.translation === "string" && fbData.translation.trim()) {
          // A speculative request must not change the user's provider.
          if (canSwitch && !preload) {
            try {
              const current = await chrome.storage.sync.get({ translationProvider: "google" });
              if (current.translationProvider === "google") {
                await chrome.storage.sync.set({ translationProvider: "wordtap" });
              }
            } catch (error) {
              console.warn("Could not save WordTap provider selection:", error);
            }
          }
          actualProvider = fbData.provider || "google";
          data = [
            [[fbData.translation]],
            [...new Set([fbData.primaryPartOfSpeech, ...(Array.isArray(fbData.partsOfSpeech) ? fbData.partsOfSpeech : [])].filter(Boolean))].map(pos => [pos, []]),
            fbData.detectedSrcLang || (sl !== "auto" ? sl : "en"),
          ];
        }
      }
    } catch (fbErr) {
      console.warn("WordTap backend translation fallback error:", fbErr);
    }
  }

  if (!data) throw new Error("All translation providers failed");

  let detected = sl !== "auto" ? sl : data[2] ? data[2].toLowerCase() : "auto";
  if ((detected === "hi" || detected === "mr") && /^[a-zA-Z\s'-]+$/.test(text.trim())) {
    detected = "en";
  }

  const mainText = (data[0] || []).map((part) => part[0]).join("");

  if (mainText) onMeaning?.(mainText);
  let partsOfSpeech = [];
  const altSet = new Set();

  if (Array.isArray(data[1])) {
    partsOfSpeech = data[1]
      .map((item) => (Array.isArray(item) && typeof item[0] === "string" ? item[0].toLowerCase() : null))
      .filter(Boolean);
    for (const group of data[1]) {
      if (Array.isArray(group) && Array.isArray(group[1])) {
        for (const term of group[1]) {
          if (typeof term === "string" && term.trim() && term.trim().toLowerCase() !== mainText.trim().toLowerCase()) {
            altSet.add(term.trim());
          }
        }
      }
    }
  }

  // Check English dictionary definitions in data[12] for verb tenses
  if (Array.isArray(data[12])) {
    for (const group of data[12]) {
      const definitionPos = Array.isArray(group) ? normalizePos(group[0]) : null;
      if (definitionPos && !partsOfSpeech.includes(definitionPos)) partsOfSpeech.push(definitionPos);
      if (Array.isArray(group) && group[0] === "verb") {
        if (!partsOfSpeech.includes("verb")) partsOfSpeech.unshift("verb");
        const defStr = JSON.stringify(group[1] || "").toLowerCase();
        if (defStr.includes("past participle") && !partsOfSpeech.includes("past_participle")) {
          partsOfSpeech.push("past_participle");
        }
        if (defStr.includes("past of") || defStr.includes("past tense") || defStr.includes("past and")) {
          if (!partsOfSpeech.includes("past")) partsOfSpeech.push("past");
        }
      }
    }
  }

  if (Array.isArray(data[5]) && Array.isArray(data[5][0]) && Array.isArray(data[5][0][2])) {
    for (const cand of data[5][0][2]) {
      if (Array.isArray(cand) && typeof cand[0] === "string") {
        const val = cand[0].trim();
        if (val && val.toLowerCase() !== mainText.trim().toLowerCase()) {
          altSet.add(val);
        }
      }
    }
  }

  if (!partsOfSpeech.length) partsOfSpeech = await lookupEnglishPos(text, detected, subtitle ? 450 : 2200);

  let correction = null;
  let correctionFromGoogleSpell = false;
  if (Array.isArray(data[7])) {
    const rawCorr = typeof data[7][1] === "string" && data[7][1].trim() ? data[7][1] : stripHtmlTags(data[7][0]);
    if (rawCorr && rawCorr.toLowerCase() !== text.trim().toLowerCase() && !isInflectionOrPlural(text, rawCorr)) {
      if (!/^[a-zA-Z]/.test(text.trim()) || /[a-zA-Z]/.test(rawCorr)) {
        correction = rawCorr;
        correctionFromGoogleSpell = true;
      }
    }
  }

  // Fallback to Google Suggest spell-check ONLY if:
  // 1. Google Translate data[7] didn't find a spelling correction
  // 2. The word is NOT already an established dictionary word with parts of speech (e.g. "fundamental" is an [adj])
  // 3. The word has no dictionary alternative translations
  const isEstablishedWord = partsOfSpeech.length > 0;
  if (!subtitle && !correction && !isEstablishedWord && altSet.size === 0 && !text.includes(" ") && text.trim().length >= 3 && text.trim().length <= 40 && /^[a-zA-Z'-]+$/.test(text.trim())) {
    try {
      const suggestCorr = await findSuggestCorrection(text.trim());
      if (suggestCorr && suggestCorr.toLowerCase() !== text.trim().toLowerCase()) {
        correction = suggestCorr;
      }
    } catch (_) {}
  }

  // Definite safety check: if not explicitly flagged as a typo by Google Translate data[7],
  // an established dictionary word with definitions must NEVER show "Did you mean"
  if (!correctionFromGoogleSpell && partsOfSpeech.length > 0) {
    correction = null;
  }

  // If word was a typo and dictionary had no POS or alternatives, fetch dictionary for the corrected word!
  if (!subtitle && correction && partsOfSpeech.length === 0) {
    try {
      const corrDictUrl =
        "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=" +
        encodeURIComponent(target) +
        "&dt=t&dt=bd&dt=qca&dt=at&q=" +
        encodeURIComponent(correction);
      const cRes = await fetch(corrDictUrl, { signal: AbortSignal.timeout(2500) });
      if (cRes.ok) {
        const cData = await cRes.json();
        if (Array.isArray(cData[1])) {
          partsOfSpeech = cData[1]
            .map((item) => (Array.isArray(item) && typeof item[0] === "string" ? item[0].toLowerCase() : null))
            .filter(Boolean);
          for (const group of cData[1]) {
            if (Array.isArray(group) && Array.isArray(group[1])) {
              for (const term of group[1]) {
                if (typeof term === "string" && term.trim() && term.trim().toLowerCase() !== mainText.trim().toLowerCase()) {
                  altSet.add(term.trim());
                }
              }
            }
          }
        }
      }
    } catch (_) {}
  }

  // Fallback dictionary for non-English words if dictionary was empty
  if (!subtitle && partsOfSpeech.length === 0 && !/^en(?:-|$)/i.test(detected) && !text.includes(" ") && text.trim().length <= 35) {
    try {
      const enDictUrl =
        "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=bd&q=" +
        encodeURIComponent(text.trim());
      const enRes = await fetch(enDictUrl, { signal: AbortSignal.timeout(2500) });
      if (enRes.ok) {
        const enData = await enRes.json();
        if (Array.isArray(enData[1])) {
          partsOfSpeech = enData[1]
            .map((item) => (Array.isArray(item) && typeof item[0] === "string" ? item[0].toLowerCase() : null))
            .filter(Boolean);
        }
      }
    } catch (_) {}
  }

  const primaryPos = partsOfSpeech[0] || null;
  const alternatives = Array.from(altSet).slice(0, 6);

  const result = {
    text: mainText,
    src: detected,
    partsOfSpeech,
    pos: primaryPos,
    alternatives,
    correction,
    provider: actualProvider,
  };

  if (!preload && actualProvider === provider) persistCacheEntry(key, result);
  return result;
}

async function fetchTtsDataUrl(text, lang = "en") {
  const clean = (text || "").trim().slice(0, 180);
  if (!clean) return { ok: false, error: "Empty text" };
  const tl = (lang && lang !== "auto" ? lang : "en").toLowerCase().split("-")[0];
  const cacheKey = `${tl}|${clean}`;
  if (ttsCache.has(cacheKey)) {
    return { ok: true, dataUrl: ttsCache.get(cacheKey) };
  }

  try {
    const ttsUrl =
      `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(clean)}`;
    const res = await fetch(ttsUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    const dataUrl = `data:audio/mpeg;base64,${btoa(binary)}`;
    if (ttsCache.size > 80) ttsCache.delete(ttsCache.keys().next().value);
    ttsCache.set(cacheKey, dataUrl);
    return { ok: true, dataUrl };
  } catch (e) {
    return { ok: false, error: e?.message || "TTS fetch failed" };
  }
}

// ---------------------------------------------------------------------------
// Local word list
//
// Every saved word is kept on this device first, as { "<src>|<target>|<word>": entry }.
// Separating by source language prevents words with identical spellings across
// languages (e.g. "in", "name", "hand" in German vs English) from clashing.
// ---------------------------------------------------------------------------
let chain = Promise.resolve();
function enqueue(fn) {
  const run = chain.then(fn);
  chain = run.catch(() => {});
  return run;
}

const readWords = async () => (await chrome.storage.local.get({ words: {} })).words;
const pendingOf = (w) => (typeof w.pending === "number" ? w.pending : w.count || 1);

function storageKeyForWord(e) {
  const src = (e.src && e.src !== "auto") ? e.src.toLowerCase() : "auto";
  return src + "|" + e.lang + "|" + e.text.toLowerCase();
}

function saveLocal(e, userId) {
  return enqueue(async () => {
    const { session, words = {}, deleted = [] } = await chrome.storage.local.get({ session: null, words: {}, deleted: [] });
    if (session?.owned !== true || session.user_id !== userId) throw new HttpError(401, "Account changed");
    const wordText = cleanWordText(e.text).toLowerCase();
    const key = storageKeyForWord(e);
    const now = Date.now();
    const prev = words[key];
    words[key] = prev
      ? {
          ...prev,
          translation: e.translation,
          title: e.title || prev.title || "",
          page: e.page || prev.page || "",
          sentence: e.sentence || prev.sentence || "",
          count: (prev.count || 1) + 1,
          pending: pendingOf(prev) + 1,
          rejected: false,
          lastSeen: now,
        }
      : {
          text: e.text,
          translation: e.translation,
          lang: e.lang,
          src: e.src,
          title: e.title || "",
          page: e.page || "",
          sentence: e.sentence || "",
          count: 1,
          pending: 1,
          firstSeen: now,
          lastSeen: now,
        };
    // A deliberate save after deletion must remove the old tombstone.
    await chrome.storage.local.set({ words, deleted: deleted.filter(text => text !== wordText) });
  });
}

async function pendingTotal() {
  const words = await readWords();
  return Object.values(words).filter((w) => pendingOf(w) > 0).length;
}

// ---------------------------------------------------------------------------
// Supabase over plain REST (no SDK needed in a service worker)
// ---------------------------------------------------------------------------
class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function configured() {
  const { SUPABASE_URL: url, SUPABASE_ANON_KEY: key } = CONFIG;
  return Boolean(url && key) && !url.includes("YOUR-PROJECT") && !key.startsWith("YOUR-");
}

async function request(path, { body, token, method } = {}) {
  const httpMethod = method || (body ? "POST" : "GET");
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: "Bearer " + (token || CONFIG.SUPABASE_ANON_KEY),
  };
  if (body) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(CONFIG.SUPABASE_URL + path, {
    method: httpMethod,
    signal: AbortSignal.timeout(12000),
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = null;
  }
  if (!res.ok) {
    const message =
      (data && (data.error_description || data.msg || data.message || data.error)) || "HTTP " + res.status;
    throw new HttpError(res.status, message, data?.code);
  }
  return data;
}

function buildSession(data, fallbackUserId, fallbackEmail = "") {
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
    email: (data.user && data.user.email) || fallbackEmail,
    user_id: (data.user && data.user.id) || fallbackUserId || "",
    // Tag sessions this extension created itself. Older builds copied the website's
    // session instead, which is no longer allowed (see dropLegacySharedSession).
    owned: true,
  };
}

/**
 * The website and the extension are separate Supabase clients. Older extension builds
 * copied the website's session (same refresh_token) into chrome.storage. With refresh
 * token rotation, whichever client refreshed first rotated the token and the other one
 * was rejected ("Invalid Refresh Token: Already Used"), revoking the session and signing
 * BOTH out. Drop any untagged legacy session so the extension asks for its own sign-in.
 */
async function dropLegacySharedSession() {
  await enqueue(async () => {
    const { session } = await chrome.storage.local.get("session");
    if (session && session.owned !== true) await chrome.storage.local.remove("session");
  });
}

let refreshing = null;
const sameSession = (a, b) => Boolean(a && b && a.user_id === b.user_id && a.refresh_token === b.refresh_token);
const ownsAccount = async (userId) => {
  const { session } = await chrome.storage.local.get("session");
  return session?.owned === true && session.user_id === userId;
};

/** Returns a valid access token for the expected account, refreshing it when needed. */
async function getToken(force = false, expectedUserId = null) {
  const { session } = await chrome.storage.local.get("session");
  if (!session) return null;
  if (session.owned !== true) {
    await dropLegacySharedSession();
    return null;
  }
  if (expectedUserId !== null && session.user_id !== expectedUserId) return null;
  if (!force && session.expires_at - 60 > Date.now() / 1000) return session.access_token;

  if (sameSession(refreshing?.session, session)) return refreshing.promise;
  const refresh = { session, promise: null };
  refreshing = refresh;
  refresh.promise = (async () => {
    try {
      const data = await request("/auth/v1/token?grant_type=refresh_token", {
        body: { refresh_token: session.refresh_token },
      });
      return await enqueue(async () => {
        const { session: current } = await chrome.storage.local.get("session");
        // Never let a late response overwrite a newly signed-in account.
        if (!sameSession(current, session)) return null;
        const next = buildSession(data, session.user_id, session.email);
        await chrome.storage.local.set({ session: next });
        return next.access_token;
      });
    } catch (e) {
      if (e instanceof HttpError && [400, 401, 403].includes(e.status)) {
        await enqueue(async () => {
          const { session: current } = await chrome.storage.local.get("session");
          if (sameSession(current, session)) await chrome.storage.local.remove("session");
        });
        return null;
      }
      throw e; // keep the session on transient network failures
    } finally {
      if (refreshing === refresh) refreshing = null;
    }
  })();
  return refresh.promise;
}

async function finalizeSignIn(data) {
  const session = buildSession(data);
  if (!session.user_id || !session.access_token || !session.refresh_token) {
    throw new Error("Incomplete sign-in response");
  }
  await enqueue(async () => {
    const current = await chrome.storage.local.get({ lastUserId: "", words: {}, deleted: [], session: null });
    const previousUserId = current.lastUserId || current.session?.user_id;
    const update = { session, lastUserId: session.user_id };
    if (previousUserId && previousUserId !== session.user_id) {
      // Preserve the outgoing user's pending saves, and restore only the new
      // account's own queue. Synced rows are fetched again from Supabase.
      update["wordtapAccountQueue:" + previousUserId] = {
        words: Object.fromEntries(Object.entries(current.words).filter(([, word]) => pendingOf(word) > 0)),
        deleted: current.deleted,
      };
      const key = "wordtapAccountQueue:" + session.user_id;
      const saved = (await chrome.storage.local.get(key))[key];
      update.words = saved?.words || {};
      update.deleted = saved?.deleted || [];
      await chrome.storage.local.set(update);
      await chrome.storage.local.remove(key);
    } else {
      await chrome.storage.local.set(update);
    }
  });

  try {
    await flush();
    await pullCloudWords();
    await pullCloudSettings();
  } catch (_) {
    // Offline right after signing in: the queue is kept and retried later.
  }
  return { ok: true, ...(await status()) };
}

async function signIn(email, password) {
  if (!configured()) throw new Error("The extension is not connected to a Supabase project yet (see config.js).");
  const data = await request("/auth/v1/token?grant_type=password", { body: { email, password } });
  return finalizeSignIn(data);
}

async function signInWithGoogle() {
  if (!configured()) throw new Error("The extension is not connected to a Supabase project yet (see config.js).");
  if (!chrome.identity || typeof chrome.identity.launchWebAuthFlow !== "function") {
    throw new Error("Google sign-in is unavailable in this browser.");
  }

  const redirectTo = chrome.identity.getRedirectURL();
  const webUrl = await getWebsiteUrl();
  const bridgeUrl = `${webUrl}/auth/extension?redirect_uri=${encodeURIComponent(redirectTo)}`;
  const authUrl =
    `${CONFIG.SUPABASE_URL}/auth/v1/authorize?provider=google` +
    `&redirect_to=${encodeURIComponent(redirectTo)}`;

  // Prefer the website's /auth/extension bridge because Supabase only allows
  // pre-registered redirect URLs (which breaks unpacked/local extension IDs).
  let selectedAuthUrl = authUrl;
  try {
    const probe = await fetch(`${webUrl}/auth/extension`, { method: "HEAD" });
    if (probe.ok) selectedAuthUrl = bridgeUrl;
  } catch {}

  const responseUrl = await new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url: selectedAuthUrl, interactive: true }, (cbUrl) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message || "Google sign-in was cancelled."));
        return;
      }
      if (!cbUrl) {
        reject(new Error("Google sign-in was cancelled."));
        return;
      }
      resolve(cbUrl);
    });
  });

  const parsed = new URL(responseUrl);
  const hashParams = new URLSearchParams(parsed.hash ? parsed.hash.slice(1) : "");
  const queryParams = parsed.searchParams;
  const oauthError =
    hashParams.get("error_description") ||
    queryParams.get("error_description") ||
    hashParams.get("error") ||
    queryParams.get("error");
  if (oauthError) {
    throw new Error(oauthError);
  }

  const tokenHash = hashParams.get("token_hash") || queryParams.get("token_hash");
  if (tokenHash) {
    const tokenType = hashParams.get("type") || queryParams.get("type") || "magiclink";
    const verified = await request("/auth/v1/verify", {
      body: { token_hash: tokenHash, type: tokenType },
    });
    return finalizeSignIn(verified);
  }

  const accessToken = hashParams.get("access_token");
  const refreshToken = hashParams.get("refresh_token");
  const expiresIn = Number(hashParams.get("expires_in") || "3600");
  const expiresAt = hashParams.has('expires_at') ? Number(hashParams.get('expires_at')) : undefined;

  if (!accessToken || !refreshToken) {
    throw new Error("Could not complete Google sign-in. Make sure the extension redirect URL is allowed in Supabase.");
  }

  const user = await request("/auth/v1/user", { token: accessToken });
  return finalizeSignIn({
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: expiresIn,
    expires_at: expiresAt,
    user,
  });
}

async function signOut() {
  const token = await enqueue(async () => {
    const { session } = await chrome.storage.local.get("session");
    await chrome.storage.local.remove("session");
    return session?.owned === true ? session.access_token : null;
  });
  // Revoke only the captured extension session, not a later sign-in.
  if (token) await request("/auth/v1/logout?scope=local", { token }).catch(() => {});
  return { ok: true, ...(await status()) };
}

async function status() {
  const { session } = await chrome.storage.local.get("session");
  // A legacy session shared with the website is treated as signed out until cleaned up.
  const owned = session && session.owned === true ? session : null;
  return {
    configured: configured(),
    signedIn: Boolean(owned),
    email: owned ? owned.email : "",
    pending: await pendingTotal(),
  };
}

function cleanWordText(text) {
  return (text || "")
    .replace(/::[a-z]{2,5}$/i, "")
    .replace(/[\u200B-\u200F\uFEFF\u2060]/g, "")
    .trim();
}

function tagWordByLang(text, lang) {
  const clean = cleanWordText(text);
  const code = (lang || "en").toLowerCase().slice(0, 2);
  if (code === "en" || code === "auto" || !code) return clean;
  return clean + "::" + code;
}

// ---------------------------------------------------------------------------
// Syncing
// ---------------------------------------------------------------------------
async function pushEntry(w, times, userId) {
  let srcCode = (w.src || "auto").toLowerCase();
  let text = w.text || "";
  let translation = w.translation || "";
  let targetLang = w.lang || "ar";

  const isTextArabic = /[\u0600-\u06FF]/.test(text);
  const isTransArabic = /[\u0600-\u06FF]/.test(translation);
  const isTransLatin = /[a-zA-Z]/.test(translation);

  if ((isTextArabic && isTransLatin && !isTransArabic) || (srcCode === "ar" && isTransLatin)) {
    const temp = text;
    text = translation;
    translation = temp;
    srcCode = srcCode === "ar" ? "en" : srcCode;
    targetLang = "ar";
  } else if (srcCode === "ar" && (targetLang === "ar" || !isTextArabic)) {
    srcCode = "en";
  } else if (srcCode === "auto" && isTransArabic && !isTextArabic) {
    srcCode = "en";
  }

  const taggedText = tagWordByLang(text, srcCode);
  const titleContext =
    w.sentence && w.title && !w.title.includes(w.sentence)
      ? `"${w.sentence}" — ${w.title}`
      : w.title || "";
  const args = {
    p_text: taggedText,
    p_translation: translation,
    p_src_lang: srcCode,
    p_target_lang: targetLang,
    p_source_title: titleContext,
    p_source_url: w.page || "",
    p_times: times,
    p_sentence: w.sentence || "",
  };
  let token = await getToken(false, userId);
  if (!token) throw new HttpError(401, "signed out");
  try {
    await request("/rest/v1/rpc/save_word", { body: args, token });
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) {
      token = await getToken(true, userId); // token expired early: refresh once and retry
      if (!token) throw e;
      await request("/rest/v1/rpc/save_word", { body: args, token });
      return;
    }
    // Gracefully fallback if migration 006 hasn't added p_sentence yet
    if (e instanceof HttpError && e.code === "PGRST202" && args.p_sentence !== undefined) {
      const noSentence = { ...args };
      delete noSentence.p_sentence;
      try {
        await request("/rest/v1/rpc/save_word", { body: noSentence, token });
        return;
      } catch (e2) {
        if (e2 instanceof HttpError && e2.code === "PGRST202" && noSentence.p_src_lang) {
          const legacy = { ...noSentence };
          delete legacy.p_src_lang;
          await request("/rest/v1/rpc/save_word", { body: legacy, token });
          return;
        }
        throw e2;
      }
    }
    throw e;
  }
}

async function doFlush() {
  if (!configured()) return;
  const { session, words: snapshot } = await enqueue(() => chrome.storage.local.get({ session: null, words: {} }));
  if (session?.owned !== true) return;
  const userId = session.user_id;

  for (const [key, w] of Object.entries(snapshot)) {
    if (!await ownsAccount(userId)) return;
    const sending = pendingOf(w);
    if (sending <= 0 || w.rejected) continue;

    const current = await enqueue(async () => {
      if (!await ownsAccount(userId)) return null;
      const { words = {}, deleted = [] } = await chrome.storage.local.get({ words: {}, deleted: [] });
      const row = words[key];
      if (!row || row.firstSeen !== w.firstSeen || deleted.includes(cleanWordText(row.text).toLowerCase())) return null;
      return row;
    });
    if (!current) continue;

    let rejected = false;
    try {
      await pushEntry(w, sending, userId);
    } catch (e) {
      // Only definitive input errors are held for correction. Network, permissions,
      // missing migrations and server errors stay queued for the next sync.
      if (!(e instanceof HttpError && [400, 422].includes(e.status) && e.code !== "PGRST202")) throw e;
      rejected = true;
    }

    await enqueue(async () => {
      if (!await ownsAccount(userId)) return;
      const words = await readWords();
      const cur = words[key];
      if (!cur || cur.firstSeen !== w.firstSeen) return;
      if (rejected) {
        // Do not falsely report a server-rejected word as uploaded. A new
        // deliberate save clears rejection so corrected entries can retry.
        if (cur.lastSeen === w.lastSeen) cur.rejected = true;
      } else {
        cur.pending = Math.max(0, pendingOf(cur) - sending);
      }
      await chrome.storage.local.set({ words });
    });
  }
}

let flushing = null;
function flush() {
  if (!flushing) flushing = doFlush().finally(() => (flushing = null));
  return flushing;
}

function isValidWordToSave(text) {
  if (!text || typeof text !== "string") return false;
  const clean = text.trim();
  if (clean.length < 2) return false;
  if (clean.length > 150) return false;
  return true;
}

async function postUserWordClip(wordText, clip, token) {
  if (!clip || !clip.video_id || !token) return;
  try {
    const webUrl = await getWebsiteUrl();
    await fetch(`${webUrl}/api/learn/word-clips`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify({
        word: wordText,
        video_id: clip.video_id,
        start_sec: clip.start_sec,
        end_sec: clip.end_sec,
        sentence: clip.sentence,
      }),
    });
  } catch (_) {
    // Best-effort community clip cache
  }
}

/** Called after every save. Reports where the word ended up. */
async function saveWord(entry, verifyEntry = false) {
  if (!entry || !entry.text || !isValidWordToSave(entry.text)) {
    return { ok: false, error: "Invalid word" };
  }
  const { session } = await chrome.storage.local.get("session");
  if (session?.owned !== true) {
    return {
      ok: false,
      error: "Failed to save · Please sign in to WordTap",
      cloud: "signed-out",
      notSignedIn: true,
    };
  }
  if (typeof entry.translation !== "string" || !entry.translation.trim() || typeof entry.lang !== "string") {
    return { ok: false, error: "Missing translation or target language" };
  }
  await saveLocal(entry, session.user_id);
  if (entry.clip && configured()) {
    getToken(false, session.user_id)
      .then((tok) => postUserWordClip(entry.text, entry.clip, tok))
      .catch(() => {});
  }
  if (!configured()) return { ok: true, cloud: "local" };
  try {
    await flush();
    // A run that started before this tap won't include it; run once more if needed.
    if ((await pendingTotal()) > 0) await flush();
  } catch (_) {
    if (!verifyEntry) return { ok: true, cloud: "queued" };
  }
  if (verifyEntry) {
    // A different pending word must not obscure this particular save.
    const data = await chrome.storage.local.get({ session: null, words: {} });
    if (!data.session?.owned || data.session.user_id !== session.user_id)
      return { ok: false, error: "Account changed · Please sign in again" };
    const row = data.words[storageKeyForWord(entry)];
    if (!row || row.translation !== entry.translation)
      return { ok: false, error: "Could not confirm this translation" };
    if (row.rejected)
      return { ok: false, error: "WordTap rejected this entry · Edit or retry" };
    return { ok: true, cloud: pendingOf(row) > 0 ? "queued" : "synced" };
  }
  return { ok: true, cloud: (await pendingTotal()) === 0 ? "synced" : "queued" };
}

// Read the whole cloud list in pages. A single unbounded request returned every row
// a learner ever saved in one body, which gets slow and memory-heavy as the list grows.
const CLOUD_WORDS_PAGE_SIZE = 500;
const CLOUD_WORDS_MAX_PAGES = 60;

async function fetchCloudWordPages(token) {
  const rows = [];
  for (let page = 0; page < CLOUD_WORDS_MAX_PAGES; page += 1) {
    const from = page * CLOUD_WORDS_PAGE_SIZE;
    const batch = await request(
      `/rest/v1/words?select=id,text,translation,src_lang,target_lang&order=id.asc&limit=${CLOUD_WORDS_PAGE_SIZE}&offset=${from}`,
      { token },
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < CLOUD_WORDS_PAGE_SIZE) break;
  }
  return rows;
}

async function pullCloudWords() {
  const { session } = await chrome.storage.local.get("session");
  if (session?.owned !== true) return;
  const token = await getToken(false, session.user_id).catch(() => null);
  if (!token) return;
  try {
    const list = await fetchCloudWordPages(token);
    if (Array.isArray(list)) {
      await enqueue(async () => {
        if (!await ownsAccount(session.user_id)) return;
        const { words = {}, deleted = [] } = await chrome.storage.local.get({ words: {}, deleted: [] });
        for (const item of list) {
          if (!item.text) continue;
          let clean = item.text.replace(/::[a-z]{2,5}$/i, "").trim();
          let trans = item.translation || "";
          let src = (item.src_lang && item.src_lang !== "auto") ? item.src_lang.toLowerCase() : "auto";
          let target = item.target_lang || "ar";

          const isTextArabic = /[\u0600-\u06FF]/.test(clean);
          const isTransArabic = /[\u0600-\u06FF]/.test(trans);
          const isTransLatin = /[a-zA-Z]/.test(trans);

          if ((isTextArabic && isTransLatin && !isTransArabic) || (src === "ar" && isTransLatin)) {
            const temp = clean;
            clean = trans;
            trans = temp;
            src = src === "ar" ? "en" : src;
            target = "ar";
          } else if (src === "ar" && target === "ar") {
            src = "en";
          }

          if (deleted.includes(clean.toLowerCase())) continue;
          const key = src + "|" + target + "|" + clean.toLowerCase();
          if (!words[key]) {
            words[key] = {
              text: clean,
              translation: trans,
              src: src,
              lang: target,
              count: 1,
              pending: 0,
              firstSeen: Date.now(),
              lastSeen: Date.now(),
            };
          }
        }
        await chrome.storage.local.set({ words });
      });
    }
  } catch (_) {
    // Non-fatal if offline
  }
}

async function isWordSavedInDb(rawText) {
  if (!rawText) return false;
  const norm = rawText.trim().toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  const { deleted = [] } = await chrome.storage.local.get({ deleted: [] });
  if (deleted.includes(norm) || deleted.includes(rawText.trim().toLowerCase())) return false;

  const words = await readWords();
  for (const [k, w] of Object.entries(words)) {
    if (w && w.text) {
      const wNorm = w.text.trim().toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      if (wNorm === norm || w.text.trim().toLowerCase() === rawText.trim().toLowerCase()) {
        return true;
      }
    }
    const parts = k.split("|");
    if (parts.length >= 3) {
      const kWord = parts.slice(2).join("|").trim().toLowerCase();
      const kNorm = kWord.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      if (kNorm === norm || kWord === rawText.trim().toLowerCase()) {
        return true;
      }
    }
  }
  return false;
}

let applyingCloudSettings = false;

async function pullCloudSettings() {
  try {
    const { session } = await chrome.storage.local.get("session");
    if (session?.owned !== true) return;
    const token = await getToken(false, session.user_id);
    if (!token || !configured()) return;
    const rows = await request("/rest/v1/user_settings?select=settings", { token });
    const cloud = Array.isArray(rows) && rows[0] && rows[0].settings && typeof rows[0].settings === "object"
      ? rows[0].settings
      : null;
    if (!cloud || !await ownsAccount(session.user_id)) return;

    const patch = {};
    if (typeof cloud.targetLang === "string" && cloud.targetLang) {
      patch.targetLang = cloud.targetLang;
    }
    if (["wordtap", "google", "udictionary"].includes(cloud.translationProvider)) {
      patch.translationProvider = cloud.translationProvider;
    }
    if (typeof cloud.translateSaveMode === "string" && ["manual", "subtitles_only", "auto"].includes(cloud.translateSaveMode)) {
      patch.translateSaveMode = cloud.translateSaveMode;
      patch.saveWords = cloud.translateSaveMode === "auto";
    }
    if (typeof cloud.subFontSize === "number" && cloud.subFontSize >= 12 && cloud.subFontSize <= 48) {
      patch.subFontSize = cloud.subFontSize;
    }
    if (Object.keys(patch).length > 0) {
      applyingCloudSettings = true;
      await chrome.storage.sync.set(patch).catch(() => {});
      setTimeout(() => { applyingCloudSettings = false; }, 150);
    }
  } catch (_) {}
}

async function pushCloudSettings(patch) {
  try {
    if (!patch || typeof patch !== "object" || Object.keys(patch).length === 0) return;
    const token = await getToken();
    if (!token || !configured()) return;
    await request("/rest/v1/rpc/upsert_user_settings", {
      token,
      body: { p_settings: patch },
    });
  } catch (_) {}
}

if (chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync" || applyingCloudSettings) return;
    const patch = {};
    if (changes.targetLang && typeof changes.targetLang.newValue === "string") {
      patch.targetLang = changes.targetLang.newValue;
    }
    if (changes.translationProvider && ["wordtap", "google", "udictionary"].includes(changes.translationProvider.newValue)) {
      patch.translationProvider = changes.translationProvider.newValue;
    }
    if (changes.translateSaveMode && typeof changes.translateSaveMode.newValue === "string") {
      patch.translateSaveMode = changes.translateSaveMode.newValue;
    } else if (changes.saveWords && typeof changes.saveWords.newValue === "boolean") {
      patch.translateSaveMode = changes.saveWords.newValue ? "auto" : "manual";
    }
    if (Object.keys(patch).length > 0) {
      void pushCloudSettings(patch);
    }
  });
}

async function syncNow(forceAll = true) {
  try {
    await flush(forceAll);
    if ((await pendingTotal()) > 0) await flush();
    await pullCloudWords();
    await pullCloudSettings();
    return { ok: true, ...(await status()) };
  } catch (e) {
    return { ok: false, error: e && e.message ? e.message : "Could not reach WordTap.", ...(await status()) };
  }
}

let contextMenuQueue = Promise.resolve();

function setupContextMenus() {
  if (!chrome.contextMenus) return;
  const create = (props) =>
    new Promise((resolve) => {
      chrome.contextMenus.create(props, () => {
        // Consume the result: without this Chrome reports an unchecked
        // runtime.lastError for every rejected create call.
        void chrome.runtime.lastError;
        resolve();
      });
    });
  const items = [
    {
      id: "wordtap-translate-selection",
      title: 'Translate "%s" with WordTap',
      contexts: ["selection"],
    },
    {
      id: "wordtap-open-pdf-page",
      title: "Open in WordTap Reader",
      contexts: ["page"],
      documentUrlPatterns: ["*://*/*.pdf*", "file://*/*.pdf*"],
    },
    {
      id: "wordtap-open-pdf-link",
      title: "Open in WordTap Reader",
      contexts: ["link"],
      targetUrlPatterns: ["*://*/*.pdf*", "file://*/*.pdf*"],
    },
    {
      id: "wordtap-ocr-snip",
      title: "WordTap: Capture Screen Text (OCR)",
      contexts: ["page", "video", "image"],
    },
  ];
  // onInstalled, onStartup and the immediate run can fire together. Running
  // removeAll/create in parallel let a second removeAll wipe items the first
  // run had just added, which surfaced as "Cannot create item with duplicate id".
  contextMenuQueue = contextMenuQueue
    .then(
      () =>
        new Promise((resolve) => {
          chrome.contextMenus.removeAll(() => {
            void chrome.runtime.lastError;
            Promise.all(items.map(create)).then(resolve, resolve);
          });
        })
    )
    .catch(() => {});
}

function openQuickTranslationPopup(text) {
  if (!text) return;
  try {
    const url = chrome.runtime.getURL(`popup.html?word=${encodeURIComponent(text.trim())}`);
    chrome.windows.create({
      url,
      type: "popup",
      width: 380,
      height: 520,
      focused: true,
    });
  } catch (err) {
    console.warn("Could not open quick translation popup window:", err);
  }
}

async function handleSelectionTranslation(tab, text) {
  if (!tab?.id || !text) return;
  const clean = text.trim();
  if (!clean) return;

  const url = (tab.url || "").toLowerCase();
  const isPdf = url.includes(".pdf") || url.startsWith("file://");

  // In Chrome's native PDF viewer, <embed> plugin covers page DOM elements.
  // Directly open the floating quick translate window so it floats reliably above the PDF!
  if (isPdf) {
    openQuickTranslationPopup(clean);
    return;
  }

  // 1. Try sending directly to content script if already loaded
  try {
    const res = await chrome.tabs.sendMessage(tab.id, {
      type: "wordtap:translate-context",
      text: clean,
    });
    if (res && res.ok) return;
  } catch (_) {}

  // 2. If content script was not loaded on this tab, attempt programmatic injection
  try {
    if (chrome.scripting) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["select-translate.js"],
      });
      setTimeout(async () => {
        try {
          await chrome.tabs.sendMessage(tab.id, {
            type: "wordtap:translate-context",
            text: clean,
          });
        } catch (_) {
          openQuickTranslationPopup(clean);
        }
      }, 120);
      return;
    }
  } catch (_) {}

  // 3. Fallback: open floating quick translate popup window
  openQuickTranslationPopup(clean);
}

if (chrome.contextMenus?.onClicked) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab?.id) return;
    if (info.menuItemId === "wordtap-translate-selection" && info.selectionText) {
      handleSelectionTranslation(tab, info.selectionText);
    } else if (info.menuItemId === "wordtap-open-pdf-page") {
      const target = normalizePdfUrl(tab.url);
      if (target) {
        chrome.tabs.create({
          url: chrome.runtime.getURL("pdf_viewer/viewer.html?file=" + encodeURIComponent(target)),
        });
      }
    } else if (info.menuItemId === "wordtap-open-pdf-link") {
      const target = normalizePdfUrl(info.linkUrl);
      if (target) {
        chrome.tabs.create({
          url: chrome.runtime.getURL("pdf_viewer/viewer.html?file=" + encodeURIComponent(target)),
        });
      }
    } else if (info.menuItemId === "wordtap-ocr-snip") {
      startSnipOnTab(tab.id);
    }
  });
}

// Alarms survive MV3 worker suspension. Retry queued saves even when no popup is open.
const SYNC_ALARM = "wordtap-reconnect";
let recovering = null;
function recoverConnection() {
  if (!recovering) recovering = doRecoverConnection().finally(() => { recovering = null; });
  return recovering;
}
async function doRecoverConnection() {
  try {
    await dropLegacySharedSession();
    const token = await getToken();
    if (!token) return;
    if (await pendingTotal() > 0) await flush();
  } catch (_) {
    // Preserve the owned session and pending words during transient failures.
    // The next alarm or startup will retry.
  }
}
async function ensureReconnectAlarm() {
  if (!await chrome.alarms.get(SYNC_ALARM)) {
    await chrome.alarms.create(SYNC_ALARM, { periodInMinutes: 1 });
  }
}
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === SYNC_ALARM) void recoverConnection();
});
chrome.runtime.onInstalled?.addListener(() => {
  cache.clear();
  chrome.storage.local.remove("tr_cache").catch(() => {});
  setupContextMenus();
  void ensureReconnectAlarm().catch(() => {});
  void recoverConnection().then(pullCloudWords).catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenus();
  void ensureReconnectAlarm().catch(() => {});
  void recoverConnection().then(pullCloudWords).catch(() => {});
});

// Immediate run when background script initializes:
setupContextMenus();
void ensureReconnectAlarm().catch(() => {});
void recoverConnection().then(pullCloudWords).catch(() => {});

// ── Automatic PDF Redirection to WordTap Reader ───────────────────────────
const skipRedirectTabs = new Map(); // tabId -> bypass expiry (10s)
const redirectOriginTabs = new Map(); // tabId -> URL that opened the reader

const PDF_REDIRECT_BYPASS_MS = 10000;

function skipPdfRedirectForTab(tabId) {
  if (tabId != null) skipRedirectTabs.set(tabId, Date.now() + PDF_REDIRECT_BYPASS_MS);
}

function shouldSkipPdfRedirect(tabId) {
  const expires = skipRedirectTabs.get(tabId);
  if (!expires) return false;
  if (Date.now() > expires) {
    skipRedirectTabs.delete(tabId);
    return false;
  }
  return true;
}

function buildPdfViewerUrl(target) {
  return (
    chrome.runtime.getURL("pdf_viewer/viewer.html") +
    "?file=" +
    encodeURIComponent(normalizePdfUrl(target))
  );
}

function openPdfInReader(tabId, originalUrl) {
  if (tabId == null || !originalUrl) return;
  // Remember where we came from so the Back button can return to the website
  // instead of being captured by this redirect again.
  redirectOriginTabs.set(tabId, originalUrl);
  chrome.tabs.update(tabId, { url: buildPdfViewerUrl(originalUrl) });
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete") {
    skipRedirectTabs.delete(tabId);
    return;
  }
  if (changeInfo.status !== "loading" || !tab || !tab.url) return;

  const url = tab.url;
  if (url.includes("pdf_viewer/viewer.html")) return;

  if (redirectOriginTabs.get(tabId) === url) {
    redirectOriginTabs.delete(tabId);
    return;
  }

  if (shouldSkipPdfRedirect(tabId)) return;

  if (!/\.pdf($|[?#])/i.test(url)) return;

  if (url.startsWith("file://")) {
    try {
      if (chrome.extension && typeof chrome.extension.isAllowedFileSchemeAccess === "function") {
        chrome.extension.isAllowedFileSchemeAccess((isAllowed) => {
          if (isAllowed) openPdfInReader(tabId, url);
        });
      }
    } catch (_) {}
  } else if (url.startsWith("http://") || url.startsWith("https://")) {
    openPdfInReader(tabId, url);
  }
});

async function addHistory(entry) {
  try {
    const { history = [] } = await chrome.storage.local.get({ history: [] });
    const cleanText = (entry.text || "").trim();
    const filtered = history.filter(
      (h) => !(h.text && h.text.toLowerCase() === cleanText.toLowerCase() && h.lang === entry.lang && (Date.now() - new Date(h.timestamp).getTime()) < 60000)
    );
    const newItem = {
      id: "ext-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      text: cleanText,
      translation: (entry.translation || "").trim(),
      src: entry.src || "auto",
      lang: entry.lang || "ar",
      title: entry.title || "",
      page: entry.page || "",
      source: entry.source || "selection",
      timestamp: new Date().toISOString(),
      saved: Boolean(entry.saved),
    };
    const updated = [newItem, ...filtered].slice(0, 300);
    await chrome.storage.local.set({ history: updated });
    return { ok: true, item: newItem };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function deleteHistoryItem(id, text, lang) {
  try {
    const { history = [] } = await chrome.storage.local.get({ history: [] });
    const cleanText = (text || "").trim().toLowerCase();
    const updated = history.filter((h) => {
      if (id && h.id === id) return false;
      if (cleanText && h.text && h.text.trim().toLowerCase() === cleanText) {
        if (!lang || h.lang === lang) return false;
      }
      return true;
    });
    await chrome.storage.local.set({ history: updated });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function clearAllHistory() {
  try {
    await chrome.storage.local.set({ history: [] });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function getAccountStats() {
  if (!configured()) return { ok: false };
  try {
    const token = await getToken();
    if (!token) return { ok: false };
    const [wordRows, statsRows] = await Promise.all([
      request("/rest/v1/words?select=next_review,box", { method: "GET", token }),
      request("/rest/v1/user_stats?select=streak,xp,daily_goal,today_xp&limit=1", { method: "GET", token }),
    ]);
    const nowMs = Date.now();
    const words = Array.isArray(wordRows) ? wordRows : [];
    const due = words.filter((w) => w.next_review && new Date(w.next_review).getTime() <= nowMs).length;
    const st = Array.isArray(statsRows) && statsRows[0] ? statsRows[0] : {};
    if (chrome.action?.setBadgeText) {
      chrome.action.setBadgeText({ text: due > 0 ? (due > 99 ? "99+" : String(due)) : "" });
      chrome.action.setBadgeBackgroundColor({ color: "#facc3b" });
    }
    return {
      ok: true,
      due,
      total: words.length,
      streak: Number(st.streak || 0),
      xp: Number(st.xp || 0),
      dailyGoal: Number(st.daily_goal || 20),
      todayXp: Number(st.today_xp || 0),
    };
  } catch (_) {
    return { ok: false };
  }
}

async function deleteCloudWord(text, srcLang = "auto", targetLang = "ar") {
  if (!text) return { ok: true };
  if (typeof text !== "string") return { ok: false, error: "Invalid word" };
  const clean = cleanWordText(text);
  if (!clean) return { ok: false, error: "Invalid word" };
  const { session } = await chrome.storage.local.get("session");
  if (session?.owned !== true) return { ok: false, error: "Sign in first" };

  // 1. Remove from local words cache and record tombstone
  await enqueue(async () => {
    if (!await ownsAccount(session.user_id)) throw new HttpError(401, "Account changed");
    const words = await readWords();
    // Delete ALL matching keys in local words map regardless of language prefix
    for (const k of Object.keys(words)) {
      const w = words[k];
      if (w && w.text && w.text.trim().toLowerCase() === clean.toLowerCase()) {
        delete words[k];
      }
    }
    const { deleted = [] } = await chrome.storage.local.get({ deleted: [] });
    if (!deleted.includes(clean.toLowerCase())) {
      deleted.push(clean.toLowerCase());
      if (deleted.length > 500) deleted.shift();
    }
    await chrome.storage.local.set({ words, deleted });
  });

  // 2. Delete from Supabase if configured and user is signed in
  if (configured()) {
    try {
      const token = await getToken(false, session.user_id);
      if (token) {
        await request("/rest/v1/rpc/delete_word_by_text", {
          body: { p_text: clean, p_src_lang: srcLang || "auto" },
          token,
        });

      }
    } catch (e) {
      console.warn("Could not delete word from cloud:", e);
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// OCR & Screen Snip Translation
// ---------------------------------------------------------------------------
const OCR_LANG_MAP = {
  en: "eng",
  de: "ger",
  fr: "fre",
  es: "spa",
  it: "ita",
  pt: "por",
  tr: "tur",
  ru: "rus",
  ar: "ara",
  ja: "jpn",
  ko: "kor",
  zh: "chs",
};

async function recognizeTextFromImage(imageBase64, srcLang = "en") {
  // 1. Try local/configured WordTap server first if reachable (allows cold OCR initialization)
  const webUrl = await getWebsiteUrl();
  try {
    const localRes = await fetch(`${webUrl}/api/ocr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: imageBase64, lang: srcLang }),
      signal: AbortSignal.timeout(29000),
    });
    if (localRes.ok) {
      const data = await localRes.json();
      if (data && data.text && data.text.trim()) {
        return data.text.trim();
      }
    }
  } catch (_) {
    // Web server not running or timed out; proceed to Cloud OCR fallback
  }

  // 2. Cloud OCR Engine fallback (OCR Engine 2 is multi-threaded and 3-4x faster)
  const langCode = (srcLang && srcLang !== "auto" ? srcLang : "en").toLowerCase().slice(0, 2);
  const ocrLang = OCR_LANG_MAP[langCode] || "eng";

  const form = new URLSearchParams();
  form.append("base64Image", imageBase64);
  form.append("language", ocrLang);
  form.append("OCREngine", "2");
  form.append("scale", "false");
  form.append("isOverlayRequired", "false");
  form.append("detectOrientation", "false");

  const { ocrApiKey } = await chrome.storage.sync.get(["ocrApiKey"]).catch(() => ({}));
  if (typeof ocrApiKey === "string" && ocrApiKey.trim()) {
    const key = ocrApiKey.trim();
    try {
      const cloudRes = await fetch("https://api.ocr.space/parse/image", {
        method: "POST",
        signal: AbortSignal.timeout(6000),
        headers: {
          apikey: key,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form,
      });

      if (!cloudRes.ok) throw new Error("OCR provider unavailable");

      const cloudData = await cloudRes.json();
      if (cloudData && Array.isArray(cloudData.ParsedResults) && cloudData.ParsedResults.length > 0) {
        const text = (cloudData.ParsedResults[0].ParsedText || "")
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .join(" ")
          .trim();

        if (text) return text;
      }
    } catch (_) {}
  }

  throw new Error("No readable text detected in the selected area.");
}

async function processOcrAndTranslate(imageBase64, target = "ar", srcLang = "auto") {
  const extractedText = await Promise.race([
    recognizeTextFromImage(imageBase64, srcLang),
    new Promise((_, reject) => setTimeout(() => reject(new Error('OCR timeout')), 38000))
  ]);
  if (!extractedText) {
    throw new Error("No readable text detected in the selected area.");
  }

  // Immediately translate the extracted OCR text
  const trans = await translate(extractedText, target, srcLang);

  return {
    ok: true,
    text: extractedText,
    translation: trans.text,
    src: trans.src,
    pos: trans.pos || null,
    partsOfSpeech: trans.partsOfSpeech || [],
    alternatives: trans.alternatives || [],
    correction: trans.correction || null,
  };
}

async function startSnipOnTab(tabId) {
  if (!tabId) return;
  try {
    await chrome.tabs.sendMessage(tabId, { type: "ocr:start-snip" });
  } catch (_) {
    // If content script was not already loaded on this tab, inject it now!
    try {
      if (chrome.scripting) {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: ["select-translate.js"],
        });
        setTimeout(() => {
          chrome.tabs.sendMessage(tabId, { type: "ocr:start-snip" }).catch(() => {});
        }, 120);
      }
    } catch (e) {
      console.warn("Could not inject OCR script into tab:", e);
    }
  }
}

// ---------------------------------------------------------------------------
// Keyboard Shortcut & Commands Listener
// ---------------------------------------------------------------------------
chrome.commands.onCommand.addListener(async (command) => {
  if (command === "take-ocr-screenshot") {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
      if (tabs && tabs[0] && tabs[0].id) {
        startSnipOnTab(tabs[0].id);
      }
    });
  } else if (command === "translate-selection") {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, async (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab?.id) return;
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => window.getSelection()?.toString() || "",
        });
        const selected = results && results[0] && results[0].result ? results[0].result.trim() : "";
        if (selected) {
          handleSelectionTranslation(tab, selected);
        } else {
          const url = (tab.url || "").toLowerCase();
          if (url.includes(".pdf") || url.startsWith("file://")) {
            openQuickTranslationPopup("");
          } else {
            chrome.tabs.sendMessage(tab.id, { type: "wordtap:check-pdf-selection" }).catch(() => {});
          }
        }
      } catch (_) {
        const url = (tab.url || "").toLowerCase();
        if (url.includes(".pdf") || url.startsWith("file://")) {
          openQuickTranslationPopup("");
        } else {
          chrome.tabs.sendMessage(tab.id, { type: "wordtap:check-pdf-selection" }).catch(() => {});
        }
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Messages from the page script and the popup
// ---------------------------------------------------------------------------
// Word-only hints are never returned as contextual translations.
const pendingTranslations = new Map();
const pendingHints = new Map();
let hintTimer;

function saveHints(entries) {
  for (const [key, value] of entries) {
    if (value && value.length <= 160) pendingHints.set(key, value);
  }
  if (hintTimer || !pendingHints.size) return;
  hintTimer = setTimeout(async () => {
    try {
      const { subtitleHints = {} } = await chrome.storage.local.get({ subtitleHints: {} });
      for (const [key, value] of pendingHints) {
        delete subtitleHints[key];
        subtitleHints[key] = value;
      }
      pendingHints.clear();
      for (const key of Object.keys(subtitleHints).slice(0, -1500)) delete subtitleHints[key];
      await chrome.storage.local.set({ subtitleHints });
    } catch (_) {
      pendingHints.clear();
    } finally {
      hintTimer = null;
      if (pendingHints.size) saveHints([]);
    }
  }, 2500);
}

function sharedTranslation(msg, sender) {
  const key = JSON.stringify([msg.provider, msg.srcLang, msg.target, msg.text, msg.context]);
  let pending = pendingTranslations.get(key);
  if (!pending) {
    pending = { listeners: [], meaning: "" };
    // Notify a waiting subtitle tooltip before slower POS and spelling enrichment.
    const onMeaning = meaning => {
      pending.meaning = meaning;
      for (const notify of pending.listeners) notify(meaning);
    };
    // A click can join a preload, so both need the same short dictionary deadlines.
    const subtitle = Boolean(msg.previewToken || msg.preload) && !/\s/.test(msg.text.trim());
    if (subtitle && msg.preload && msg.provider === "wordtap") {
      onMeaning.clicked = new Promise(resolve => { pending.promote = resolve; });
    }
    pending.task = translate(msg.text, msg.target, msg.srcLang, msg.context, msg.provider, msg.preload === true, onMeaning, false, subtitle)
      .then(result => ({ ...result, ok: true, translation: result.text }))
      .finally(() => pendingTranslations.delete(key));
    pendingTranslations.set(key, pending);
  }
  if (msg.previewToken) pending.promote?.();
  if (msg.previewToken && sender?.tab?.id != null) {
    const notify = meaning => {
      chrome.tabs.sendMessage(sender.tab.id, {
        type: "subtitle:meaning", token: msg.previewToken, meaning,
      }, { frameId: sender.frameId }).catch(() => {});
    };
    pending.listeners.push(notify);
    if (pending.meaning) notify(pending.meaning);
  }
  return pending.task;
}

function parseHints(output, count) {
  // Reject merged, dropped or reordered lines instead of shifting meanings.
  const lines = output.trim().split(/\r?\n/).filter(s => s.trim());
  if (lines.length !== count) return [];
  const hints = lines.map((line, i) => {
    const match = line.trim().match(/^(\d+)[.)]\s*(.+)$/u);
    return match && Number(match[1]) === i + 1 ? match[2].trim() : "";
  });
  return hints.every(h => h && h.length <= 160) ? hints : [];
}

async function subtitleBatch({ words, srcLang, target, provider }) {
  if (!Array.isArray(words) || words.length < 2 || words.length > 10 ||
      !words.every(w => typeof w === "string" && /^[\p{L}\p{M}\p{N}'’-]{1,64}$/u.test(w))) return { ok: false };
  const text = words.map((w, i) => (i + 1) + ". " + w).join("\n");
  const signal = AbortSignal.timeout(4500);
  let output;
  if (provider === "wordtap") {
    const url = await getWebsiteUrl();
    const response = await fetch(url + "/api/translate", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal,
      body: JSON.stringify({ text, src: srcLang, target, provider, context: words.join(" "), forceExact: true }),
    });
    if (!response.ok) return { ok: false };
    output = (await response.json()).translation;
  } else if (provider === "google") {
    const query = new URLSearchParams({ client: "gtx", sl: srcLang, tl: target, dt: "t", q: text });
    const response = await fetch("https://translate.googleapis.com/translate_a/single?" + query, { signal });
    if (!response.ok) return { ok: false };
    output = (await response.json())[0].map(part => part[0]).join("");
  }
  const hints = parseHints(output || "", words.length);
  return { ok: hints.length === words.length, hints };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;

  const reply = (promise) => {
    promise
      .then((res) => {
        try {
          sendResponse(res);
        } catch (_) {}
      })
      .catch((e) => {
        try {
          sendResponse({ ok: false, error: e && e.message ? e.message : String(e) });
        } catch (_) {}
      });
    return true; // keep the channel open for the async response
  };

  switch (msg.type) {
    case "ocr:capture-screen":
      return reply(
        new Promise((resolve, reject) => {
          const winId = sender && sender.tab ? sender.tab.windowId : undefined;
          chrome.tabs.captureVisibleTab(winId, { format: "png" }, (dataUrl) => {
            if (chrome.runtime.lastError || !dataUrl) {
              chrome.tabs.captureVisibleTab(null, { format: "png" }, (retryUrl) => {
                if (chrome.runtime.lastError || !retryUrl) {
                  reject(
                    new Error(
                      chrome.runtime.lastError ? chrome.runtime.lastError.message : "Screen capture failed",
                    ),
                  );
                } else {
                  resolve({ ok: true, dataUrl: retryUrl });
                }
              });
            } else {
              resolve({ ok: true, dataUrl });
            }
          });
        }),
      );
    case "ocr:process":
      return reply(processOcrAndTranslate(msg.image, msg.target, msg.srcLang));
    case "ocr:start-tab":
    case "ocr:start-on-active-tab": {
      if (msg.tabId) {
        startSnipOnTab(msg.tabId);
        return reply(Promise.resolve({ ok: true }));
      }
      chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
        if (tabs && tabs[0] && tabs[0].id) {
          startSnipOnTab(tabs[0].id);
        }
      });
      return reply(Promise.resolve({ ok: true }));
    }
    case "telemetry:subtitle-health": {
      const healthData = msg.health;
      if (healthData && healthData.platform) {
        chrome.storage.local.get(["wordtap_subtitle_health"], (data) => {
          const current = data.wordtap_subtitle_health || {};
          current[healthData.platform] = {
            ...healthData,
            reportedAt: Date.now(),
          };
          chrome.storage.local.set({ wordtap_subtitle_health: current });
        });

        // Forward to backend telemetry endpoint if configured (fire-and-forget)
        getWebsiteUrl().then((webUrl) => {
          fetch(`${webUrl}/api/telemetry/subtitle-health`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(healthData),
            signal: AbortSignal.timeout(3000),
          }).catch(() => {});
        }).catch(() => {});
      }
      return reply(Promise.resolve({ ok: true }));
    }
    case "telemetry:get-health": {
      return reply(
        new Promise((resolve) => {
          chrome.storage.local.get(["wordtap_subtitle_health"], (data) => {
            resolve({ ok: true, health: data.wordtap_subtitle_health || {} });
          });
        })
      );
    }
    case "auth:sync-session": {
      // Never copy the website's Supabase session into the extension: sharing one
      // refresh_token makes the two clients invalidate each other on every rotation.
      // The extension has its own independent sign-in; if it is already signed in we
      // only refresh the cloud word list.
      return reply(
        chrome.storage.local.get("session").then(async ({ session }) => {
          if (session && session.owned === true) {
            try {
              await pullCloudWords();
            } catch (_) {}
          }
          return { ok: false, reason: "session-sharing-disabled" };
        })
      );
    }
    case "words:clear-local":
      return reply(enqueue(async () => {
        await chrome.storage.local.set({ words: {} });
        return { ok: true };
      }));
    case "words:save-batch": {
      if (Array.isArray(msg.words)) {
        return reply(
          enqueue(async () => {
            const words = await readWords();
            const { deleted = [] } = await chrome.storage.local.get({ deleted: [] });
            for (const item of msg.words) {
              if (!item || !item.text) continue;
              const clean = item.text.replace(/::[a-z]{2,5}$/i, "").trim();
              if (deleted.includes(clean.toLowerCase())) continue;
              const src = (item.src && item.src !== "auto") ? item.src.toLowerCase() : "auto";
              const target = item.target || "ar";
              const key = src + "|" + target + "|" + clean.toLowerCase();
              if (!words[key]) {
                words[key] = {
                  text: clean,
                  translation: item.translation || "",
                  src: item.src || "auto",
                  lang: target,
                  count: 1,
                  pending: 0,
                  firstSeen: Date.now(),
                  lastSeen: Date.now(),
                };
              }
            }
            await chrome.storage.local.set({ words });
            return { ok: true, count: Object.keys(words).length };
          })
        );
      }
      return reply(Promise.resolve({ ok: false }));
    }
    case "subtitle:batch":
      return reply(subtitleBatch(msg));
    case "subtitle:hints":
      saveHints(msg.entries);
      return reply(Promise.resolve({ ok: true }));
    case "translate":
      return reply(sharedTranslation(msg, sender));
    case "tts:speak":
      return reply(fetchTtsDataUrl(msg.text, msg.lang));
    case "stats:get":
      return reply(getAccountStats());
    case "config:get-web-url":
      return reply(getWebsiteUrl().then((url) => ({ ok: true, url })));
    case "open:dashboard":
      return reply(
        getWebsiteUrl().then(async url => {
          const q = (msg.word || "").trim();
          const target = new URL(url + "/dashboard");
          if (q) target.searchParams.set("q", q);
          await chrome.tabs.create({ url: target.href, active: true });
          return { ok: true, url: target.href };
        }),
      );
    case "ocr:save":
      return reply(saveWord(msg.entry, true));
    case "save":
    case "words:save":
      return reply(saveWord(msg.entry));
    case "word:is-saved":
      return reply(isWordSavedInDb(msg.text).then((saved) => ({ ok: true, saved })));
    case "word:delete":
      return reply(deleteCloudWord(msg.text, msg.srcLang, msg.targetLang));
    case "history:add":
      return reply(addHistory(msg.entry));
    case "history:get":
      return reply(chrome.storage.local.get({ history: [] }));
    case "history:delete":
      return reply(deleteHistoryItem(msg.id, msg.text, msg.lang));
    case "history:clear":
      return reply(clearAllHistory());
    case "auth:status":
      return reply(status().then((s) => ({ ok: true, ...s })));
    case "auth:signIn":
      return reply(signIn(msg.email, msg.password));
    case "auth:signInGoogle":
      return reply(signInWithGoogle());
    case "auth:signOut":
      return reply(signOut());
    case "sync":
      return reply(syncNow());
    case "wordtap:skip-pdf-redirect-once": {
      // Messages sent from the reader page itself have no sender.tab, so the
      // viewer passes its tab id explicitly.
      skipPdfRedirectForTab(msg.tabId ?? sender.tab?.id);
      return reply(Promise.resolve({ ok: true }));
    }
    default:
      sendResponse({ ok: false, error: 'unknown_message_type' });
      return false;
  }
});

