import type { Word } from "./schemas";

/** Creation time in milliseconds, or NaN when it is missing or invalid. */
function createdAtMs(word: Word): number {
  const raw = word.created_at;
  if (!raw) return NaN;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : NaN;
}

/**
 * Orders words oldest-first by `created_at`.
 *
 * Practice always starts with the word you saved first. Words without a usable
 * timestamp keep their incoming relative order and follow the dated ones, so a
 * missing date can never reshuffle the rest of the list.
 */
export function sortWordsOldestFirst(words: Word[]): Word[] {
  return words
    .map((word, index) => ({ word, index, createdAt: createdAtMs(word) }))
    .sort((a, b) => {
      const aDated = !Number.isNaN(a.createdAt);
      const bDated = !Number.isNaN(b.createdAt);
      if (aDated && bDated) {
        if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      } else if (aDated !== bDated) {
        return aDated ? -1 : 1;
      }
      return a.index - b.index;
    })
    .map(({ word }) => word);
}
