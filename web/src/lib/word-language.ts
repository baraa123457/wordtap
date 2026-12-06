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

/** Letters no native English word uses, so they name the language on their own. */
const GERMAN_LETTERS = /[äöüß]/i;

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

/**
 * The language a word is actually in.
 *
 * `src_lang` alone is not trustworthy: every older save path fell back to
 * "en" (or "auto") when detection was missing, so German words saved from
 * subtitles could be filed as English and then show up in the English
 * practice session. An explicit `::de` tag wins (it carries the user's own
 * choice), then the sentence the word came from, then the stored value.
 * A specific stored language is never overridden.
 */
export function resolveWordLanguage(word: {
  text: string;
  sentence?: string | null;
  source_title?: string | null;
  src_lang?: string | null;
}): string {
  const tagged = taggedLanguage(word.text);
  if (tagged) return tagged;

  const stored = (word.src_lang || "auto").toLowerCase();
  if (stored === "en" || stored === "auto") {
    if (GERMAN_LETTERS.test(word.text)) return "de";
    const detected = contextLanguage(word);
    if (detected && detected !== stored) return detected;
  }
  return stored;
}
