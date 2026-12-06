import type { Word } from "./schemas";

/**
 * Identity of a word for "is this already in my words?".
 *
 * The stored text can still carry a "::lang" tag and the same word can come back
 * with a different translation (Google vs U-Dictionary, a different alternate), so
 * neither the tag nor the translation may be part of the identity: comparing both
 * is what left a saved word offering "Save to My Words" on every translation.
 */
export function normalizeWordKey(text: string): string {
  return text
    .replace(/::[a-z]{2,5}$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** The saved row for this word and language pair, whatever its translation is. */
export function findSavedWord(
  words: Word[],
  text: string,
  srcLang: string,
  targetLang: string,
): Word | null {
  const wanted = normalizeWordKey(text);
  if (!wanted) return null;

  const sameWord = words.filter((w) => normalizeWordKey(w.text) === wanted);
  if (sameWord.length === 0) return null;

  const samePair = sameWord.find(
    (w) =>
      (w.src_lang || "auto") === (srcLang || "auto") &&
      (w.target_lang || "ar") === (targetLang || "ar"),
  );
  return samePair || sameWord[0];
}

/** True when the stored translation is the one on screen. */
export function sameTranslation(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
