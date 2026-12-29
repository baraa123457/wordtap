/** Server-only adapter for WordTap's private English/Arabic inference service. */
import { createHmac } from "node:crypto";
type WordTapLanguage = "en" | "ar";
export type WordTapPair = { source: WordTapLanguage; target: WordTapLanguage };

type EngineEnv = {
  WORDTAP_TRANSLATION_URL?: string;
  WORDTAP_TRANSLATION_TOKEN?: string;
  WORDTAP_TRANSLATION_MODE?: string;
  WORDTAP_TRANSLATION_CACHE_VERSION?: string;
  NODE_ENV?: string;
  VERCEL_ENV?: string;
  VERCEL_URL?: string;
  CRON_SECRET?: string;
  WORDTAP_TRANSLATION_NATIVE_TOKEN?: string;
};

function language(code: string): WordTapLanguage | null {
  const base = code.toLowerCase().trim().split("-")[0];
  return base === "en" || base === "ar" ? base : null;
}

export function wordTapPair(text: string, src: string, target: string): WordTapPair | null {
  const destination = language(target);
  let source = language(src);
  // Latin script alone cannot distinguish English from other languages.
  // Auto-detect only an unambiguous Arabic-script input; require explicit English.
  if (!source && src.toLowerCase() === "auto" && destination === "en") {
    const letters = text.match(/\p{L}/gu) || [];
    if (letters.length && letters.every((letter) => /\p{Script=Arabic}/u.test(letter))) {
      source = "ar";
    }
  }
  return source && destination && source !== destination ? { source, target: destination } : null;
}

/** OPUS-MT is a sentence translator, not a bilingual dictionary. Use dictionary
 * providers for isolated words, short fragments and context-sensitive selections. */
export function needsDictionary(text: string, context = ""): boolean {
  const clean = text.trim();
  return (!!context.trim() && context.trim() !== clean) ||
    !/\s/u.test(clean) ||
    (clean.split(/\s+/u).length <= 3 && !/[.!?؟。]$/u.test(clean));
}

/** Cheap rejection checks, not a semantic accuracy score. A rejected result is
 * treated as unavailable and never shown or cached as a WordTap translation. */
export function usableWordTapOutput(text: string, pair: WordTapPair, output: string): boolean {
  const clean = output.normalize("NFKC").trim();
  if (!clean || /[\uFFFD]|<unk>|<pad>|<\/s>/iu.test(clean)) return false;
  const input = text.normalize("NFKC").trim();
  if (!/\p{L}/u.test(input)) return true; // allow numbers and punctuation-only inputs
  // A greeting or ordinary sentence should not suddenly turn into numeric tokens.
  if (!/\p{N}/u.test(input) && /\p{N}/u.test(clean)) return false;
  if (input.toLocaleLowerCase() === clean.toLocaleLowerCase()) return false;
  const letters = clean.match(/\p{L}/gu) || [];
  const script = pair.target === "ar" ? /\p{Script=Arabic}/u : /\p{Script=Latin}/u;
  const targetLetters = letters.filter((letter) => script.test(letter)).length;
  return targetLetters > 0 && targetLetters * 2 >= letters.length;
}

export function preferWordTap(
  text: string, src: string, target: string, provider: string, context: string, apiKey: string,
  env: EngineEnv = process.env,
): boolean {
  // Start with full phrases only. Single-word dictionary/POS and context-dependent
  // lookups remain on the existing provider until the independent engine is validated.
  const pair = wordTapPair(text, src, target);
  return env.WORDTAP_TRANSLATION_MODE === "prefer-phrases" &&
    provider === "google" && !apiKey && !needsDictionary(text, context) &&
    Boolean(pair && engineConfig(pair, env));
}

function engineConfig(pair: WordTapPair, env: EngineEnv) {
  const raw = env.WORDTAP_TRANSLATION_URL?.trim();
  const token = env.WORDTAP_TRANSLATION_TOKEN?.trim();
  // A separately hosted service (including local development) takes precedence.
  if (raw || token) {
    if (!raw || !token || token.length < 32 || /\s/.test(token)) return null;
    try {
      const url = new URL(raw);
      const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      if (url.protocol !== "https:" &&
          !(url.protocol === "http:" && loopback && env.NODE_ENV !== "production")) return null;
      if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
      url.pathname = "/translate";
      return { url: url.toString(), token, timeout: 4500 };
    } catch {
      return null;
    }
  }

  // Vercel native functions are only invoked from trusted, fixed deployment origins.
  // Never send the cron secret itself. Use a domain-separated MAC as a private service token.
  const dedicated = env.WORDTAP_TRANSLATION_NATIVE_TOKEN?.trim();
  const cron = env.CRON_SECRET?.trim();
  const nativeToken = dedicated && dedicated.length >= 32 && /^[\x21-\x7e]+$/.test(dedicated)
    ? dedicated : cron ? createHmac("sha256", cron).update("wordtap-native-translation-v1").digest("hex") : null;
  if (!nativeToken) return null;
  let origin: string;
  if (env.VERCEL_ENV === "production") {
    origin = "https://wordtap.tech";
  } else if (env.VERCEL_ENV === "preview" && /^[a-z0-9-]+\.vercel\.app$/i.test(env.VERCEL_URL || "")) {
    origin = `https://${env.VERCEL_URL}`;
  } else {
    return null;
  }
  return {
    url: `${origin}/api/wordtap-${pair.source}-${pair.target}`,
    token: nativeToken,
    timeout: 15000,
  };
}

export function wordTapCacheKey(text: string, pair: WordTapPair, env: EngineEnv = process.env): string {
  // Case-sensitive and separate from Google; changing the deployed model can bump the version.
  return JSON.stringify(["wordtap", "quality-v2", env.WORDTAP_TRANSLATION_CACHE_VERSION || "opus-int8-v1",
    pair.source, pair.target, text.trim()]);
}

function normalizeWordTapInput(text: string, pair: WordTapPair): string {
  if (pair.source !== "ar" || pair.target !== "en") return text;
  const clean = text.normalize("NFKC").trim();
  const ending = "[؟?!.]*";
  if (new RegExp(`^(?:أنت|انت|إنت)\\s+فين${ending}$`, "u").test(clean) ||
      new RegExp(`^فين\\s+(?:أنت|انت|إنت)${ending}$`, "u").test(clean)) return "أين أنت؟";
  if (new RegExp(`^(?:أنتِ|انتي|إنتي)\\s+فين${ending}$`, "u").test(clean) ||
      new RegExp(`^فين\\s+(?:أنتِ|انتي|إنتي)${ending}$`, "u").test(clean)) return "أين أنتِ؟";
  if (new RegExp(`^(?:أنتوا|انتوا|أنتو|انتو)\\s+فين${ending}$`, "u").test(clean) ||
      new RegExp(`^فين\\s+(?:أنتوا|انتوا|أنتو|انتو)${ending}$`, "u").test(clean)) return "أين أنتم؟";
  return text;
}

export async function translateWithWordTap(
  text: string, pair: WordTapPair, env: EngineEnv = process.env,
  fetcher: typeof fetch = fetch,
) {
  const config = engineConfig(pair, env);
  const cleanText = text.trim();
  if (!config || !cleanText || cleanText.length > 2000) return null;
  const normalizedText = normalizeWordTapInput(cleanText, pair);
  // OPUS-MT emits a numbered-list artifact for some bare English tokens
  // (for example, "hello" -> "1 ف - 1"). A period puts the token into the
  // sentence path the model handles correctly ("hello." -> "مرحباً.").
  const isolatedWord = !/\s/u.test(normalizedText) && /\p{L}/u.test(normalizedText) && !/[.!?؟。]$/u.test(normalizedText);
  const modelText = isolatedWord ? `${normalizedText}.` : normalizedText;
  try {
    const response = await fetcher(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.token}` },
      body: JSON.stringify({ text: modelText, source: pair.source, target: pair.target }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(config.timeout),
    });
    if (!response.ok) return null;
    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("translation" in result) ||
        typeof result.translation !== "string" ||
        !("source" in result) || result.source !== pair.source ||
        !("target" in result) || result.target !== pair.target ||
        !("engine" in result) || result.engine !== "opus-mt-int8") return null;
    const rawTranslation = result.translation.trim();
    const translation = isolatedWord ? rawTranslation.replace(/[.!?؟。]+$/u, "") : rawTranslation;
    if (!usableWordTapOutput(cleanText, pair, translation)) return null;
    return {
      text: cleanText,
      translation,
      detectedSrcLang: pair.source,
      sourcePronunciation: "",
      targetPronunciation: "",
      definitions: [],
      sourceDefinitions: [],
      partsOfSpeech: [],
      primaryPartOfSpeech: null,
      correction: null,
      verbInfo: null,
      provider: "wordtap" as const,
      engine: result.engine,
    };
  } catch {
    // The existing provider remains available. Never log text, tokens or response bodies.
    return null;
  }
}

