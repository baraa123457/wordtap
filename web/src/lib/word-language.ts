import { detectSubtitleLanguage } from "./video/subtitle-language-checker";

const LANG_TAG_RE = /::([a-z]{2,5})$/i;

/** Languages the context detector can name with confidence. */
const CONCRETE_LANGUAGES = new Set(["en", "de", "fr", "es"]);

/** Language carried by an explicit `word::de` tag, if the text still has one. */
export function taggedLanguage(text: string): string | null {
  const match = (text || "").match(LANG_TAG_RE);
  return match ? match[1]!.toLowerCase() : null;
}

/**
 * The sentence a word was saved from. The extension stores it in `sentence`,
 * and echoes it at the start of `source_title` (`"<line>" — <page title>`).
 */
function contextSentence(word: { sentence?: string | null; source_title?: string | null }): string {
  const sentence = (word.sentence || "").trim();
  if (sentence) return sentence;
  const quoted = (word.source_title || "").trim().match(/^"([^"]+)"/);
  return quoted ? quoted[1]!.trim() : "";
}

// High-confidence vocabulary also works for a single tap without a subtitle.
const wordHints: Record<string, ReadonlySet<string>> = {
  en: new Set("thrust into wanna everything coming something anything nothing gonna through without together because should could would they them myself yourself".split(" ")),
  es: new Set("quiero tienes tengo muchas gracias nunca siempre mientras porque entonces aunque puedo nosotros vosotros".split(" ")),
  de: new Set("möchte können vielleicht trotzdem überhaupt wirklich zwischen deshalb zusammen manchmal brauchen natürlich".split(" ")),
};

/**
 * Language of the sentence the word was tapped in, when it is decisive.
 * Needs a real sentence: a lone word says nothing about its language.
 */
export function contextLanguage(word: {
  sentence?: string | null;
  source_title?: string | null;
}): string | null {
  const sample = contextSentence(word);
  if (!sample) return null;
  if (sample.length < 12 || sample.split(/\s+/).filter(Boolean).length < 3) return null;
  const detected = detectSubtitleLanguage(sample);
  return detected && CONCRETE_LANGUAGES.has(detected) ? detected : null;
}

export function resolveWordLanguage(word: {
  text: string;
  sentence?: string | null;
  source_title?: string | null;
  src_lang?: string | null;
}): string {
  const tagged = taggedLanguage(word.text);
  if (tagged) return tagged;

  const stored = (word.src_lang || "auto").trim().toLowerCase().split(/[-_]/)[0] || "auto";
  const token = word.text.trim().toLowerCase().normalize("NFC");
  if (!["en", "de", "es", "auto", "und"].includes(stored)) return stored;

  for (const [lang, words] of Object.entries(wordHints)) {
    if (words.has(token)) return lang;
  }

  const detected = contextLanguage(word);
  const tokens = contextSentence(word).toLowerCase().normalize("NFC").match(/\p{L}+/gu) || [];
  if (detected && (stored === "en" || stored === "auto" || tokens.some(t => t === token))) return detected;
  if (/[\u00df\u00e4\u00f6]/u.test(token)) return "de";
  if (/[\u00f1\u00bf\u00a1]/u.test(token)) return "es";
  return stored === "und" ? "auto" : stored;
}
