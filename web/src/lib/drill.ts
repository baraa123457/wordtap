/**
 * The drill set: words that have been missed at least once in review.
 *
 * The dashboard "Tricky words" card, the practice missed mode and the words
 * page drill filter all share this rule, so their counts always agree.
 */
export function isDrillWord(word: { wrong_count?: number | null }): boolean {
  return (word.wrong_count || 0) > 0;
}

/** Sorts the worst offenders first, for drill lists. */
export function byMostMissed(
  a: { wrong_count?: number | null },
  b: { wrong_count?: number | null },
): number {
  return (b.wrong_count || 0) - (a.wrong_count || 0);
}
