/** Server-only adapter for WordTap's private English/Arabic inference service. */
type WordTapLanguage = "en" | "ar";
export type WordTapPair = { source: WordTapLanguage; target: WordTapLanguage };

type EngineEnv = {
  WORDTAP_TRANSLATION_URL?: string;
  WORDTAP_TRANSLATION_TOKEN?: string;
  WORDTAP_TRANSLATION_MODE?: string;
  WORDTAP_TRANSLATION_CACHE_VERSION?: string;
  NODE_ENV?: string;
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

export function preferWordTap(
  text: string, src: string, target: string, provider: string, context: string, apiKey: string,
  env: EngineEnv = process.env,
): boolean {
  // Start with full phrases only. Single-word dictionary/POS and context-dependent
  // lookups remain on the existing provider until the independent engine is validated.
  return env.WORDTAP_TRANSLATION_MODE === "prefer-phrases" &&
    provider === "google" && !apiKey && /\s/u.test(text.trim()) &&
    (!context.trim() || context.trim() === text.trim()) &&
    Boolean(wordTapPair(text, src, target) && engineConfig(env));
}

function engineConfig(env: EngineEnv) {
  const raw = env.WORDTAP_TRANSLATION_URL?.trim();
  const token = env.WORDTAP_TRANSLATION_TOKEN?.trim();
  if (!raw || !token || token.length < 32 || /\s/.test(token)) return null;
  try {
    const url = new URL(raw);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol !== "https:" &&
      !(url.protocol === "http:" && loopback && env.NODE_ENV !== "production")) return null;
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    url.pathname = "/translate";
    return { url: url.toString(), token };
  } catch {
    return null;
  }
}

export function wordTapCacheKey(text: string, pair: WordTapPair, env: EngineEnv = process.env): string {
  // Case-sensitive and separate from Google; changing the deployed model can bump the version.
  return JSON.stringify(["wordtap", env.WORDTAP_TRANSLATION_CACHE_VERSION || "opus-int8-v1",
    pair.source, pair.target, text.trim()]);
}

export async function translateWithWordTap(
  text: string, pair: WordTapPair, env: EngineEnv = process.env,
  fetcher: typeof fetch = fetch,
) {
  const config = engineConfig(env);
  if (!config || !text.trim() || text.length > 2000) return null;
  try {
    const response = await fetcher(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.token}` },
      body: JSON.stringify({ text, source: pair.source, target: pair.target }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return null;
    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("translation" in result) ||
        typeof result.translation !== "string" || !result.translation.trim() ||
        !("source" in result) || result.source !== pair.source ||
        !("target" in result) || result.target !== pair.target ||
        !("engine" in result) || result.engine !== "opus-mt-int8") return null;
    return {
      text,
      translation: result.translation.trim(),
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
