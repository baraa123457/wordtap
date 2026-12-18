export const LANGUAGES = [
  ["auto", "Detect language"], ["en", "English"], ["ar", "Arabic"], ["de", "German"],
  ["fr", "French"], ["es", "Spanish"], ["it", "Italian"], ["pt", "Portuguese"],
  ["tr", "Turkish"], ["ru", "Russian"], ["ja", "Japanese"], ["ko", "Korean"], ["zh", "Chinese"]
] as const;
export type Translation = {
  text: string; translation: string; detectedSrcLang: string; target: string;
  provider?: string;
  sourcePronunciation?: string; targetPronunciation?: string;
  definitions?: { partOfSpeech: string; meanings: string[] }[];
  sourceDefinitions?: { partOfSpeech: string; text: string }[];
  partsOfSpeech?: string[]; primaryPartOfSpeech?: string | null;
  examples?: { sentence: string; source?: string }[];
  correction?: { correctedText: string; originalText?: string } | null;
  verbInfo?: Record<string, unknown> | null;
};
export function cleanWord(text: string): string {
  return text.replace(/::[a-z]{2,5}$/i, "").replace(/[\u200B-\u200F\uFEFF\u2060]/g, "").trim();
}
export function normalizeSelection(text: unknown): string {
  if (typeof text !== "string") return "";
  const s = text.trim();
  return s.length <= 2000 ? s : "";
}
export function parseSelectionUrl(raw: string | null): {text: string; fromSelection: boolean} | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "wordtap:" || url.hostname !== "translate") return null;
    const text = normalizeSelection(url.searchParams.get("text"));
    return text ? { text, fromSelection: url.searchParams.get("from") === "selection" } : null;
  } catch { return null; }
}
export function languageName(code: string): string {
  return LANGUAGES.find(l => l[0] === code)?.[1] || code.toUpperCase();
}
export function savePayload(result: Translation, meaning = result.translation, source = "", sentence = "") {
  let text = cleanWord(result.text), translation = meaning.trim();
  let src = result.detectedSrcLang.toLowerCase(), target = result.target.toLowerCase();
  // Match WordTap's foreign-language vocabulary convention for Arabic queries.
  if (src === "ar" && target !== "ar" && /[a-zA-Z]/.test(translation)) {
    [text, translation] = [translation, text]; [src, target] = [target, src];
  }
  if (src === "auto" && /[\u0600-\u06FF]/.test(translation) && /[a-zA-Z]/.test(text)) src = "en";
  const code = src.slice(0, 2);
  const tagged = code && code !== "en" && src !== "auto" ? text + "::" + code : text;
  if (!text || !translation || tagged.length > 200 || translation.length > 500) {
    throw new Error("Save a word or short phrase (up to 200 characters; translation up to 500).");
  }
  return { p_text: tagged, p_translation: translation, p_src_lang: src || "auto",
    p_target_lang: target, p_source_title: source.slice(0, 300),
    p_source_url: "", p_times: 1, p_sentence: sentence.slice(0, 600) };
}
export function isTrustedWebUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.origin === "https://wordtap.tech" && !url.username && !url.password;
  } catch { return false; }
}
export const WEB_PATHS = ["/dashboard", "/words", "/practice", "/practice?mode=learn", "/practice?easy=1", "/review", "/decks", "/history", "/settings", "/pricing"] as const;
export type WebPath = typeof WEB_PATHS[number];
export function safeWebPath(raw: string): WebPath {
  return (WEB_PATHS as readonly string[]).includes(raw) ? raw as WebPath : "/dashboard";
}
