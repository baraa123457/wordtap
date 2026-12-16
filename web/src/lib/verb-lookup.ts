import { getVerbConjugation, possibleRegularVerbBases, type VerbConjugation } from "./verbs";

type VerbEvidence = {
  hintBase?: string;
  hasVerbEvidence: boolean;
  hasParticipialEvidence?: boolean;
};

type DictionaryLookup = (base: string) => Promise<boolean>;

/** Exact dictionary headword and verb POS; a noun-only result cannot confirm a stem. */
async function dictionaryHasVerb(base: string): Promise<boolean> {
  try {
    const response = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(base)}`,
      { signal: AbortSignal.timeout(1600) },
    );
    if (!response.ok) return false;
    const entries: unknown = await response.json();
    if (!Array.isArray(entries)) return false;
    return entries.some(entry =>
      entry?.word?.toLowerCase() === base &&
      Array.isArray(entry.meanings) &&
      entry.meanings.some((meaning: { partOfSpeech?: string }) => meaning?.partOfSpeech === "verb"),
    );
  } catch {
    return false;
  }
}

/** Resolve uncertain English inflections without ever displaying an invented stem. */
export async function resolveEnglishVerbConjugation(
  rawWord: string,
  evidence: VerbEvidence,
  lookup: DictionaryLookup = dictionaryHasVerb,
): Promise<VerbConjugation | null> {
  const word = rawWord.trim().toLowerCase();
  if (!/^[a-z]{2,30}$/.test(word)) return null;
  const hint = evidence.hintBase?.trim().toLowerCase();
  // Respect a known, matching dictionary headword, but never treat a
  // truncated stem or a same-word inflection as independently verified.
  const hinted = hint && hint !== word && evidence.hasVerbEvidence
    ? getVerbConjugation(word, hint) : null;
  if (hinted && hinted.base === hint && getVerbConjugation(hint)?.base === hint) return hinted;
  const known = getVerbConjugation(word);
  if (known) return known;
  if (!evidence.hasVerbEvidence && !evidence.hasParticipialEvidence) return null;

  const candidates = possibleRegularVerbBases(word);
  if (hinted && !candidates.includes(hinted.base)) candidates.unshift(hinted.base);
  if (!candidates.length) {
    return evidence.hasVerbEvidence ? getVerbConjugation(word, word) : null;
  }

  // At most four parallel lookups, only for uncommon words with actual
  // verb/participial evidence. Common words take no extra network requests.
  if (evidence.hasVerbEvidence) candidates.push(word);
  const checked = await Promise.all(
    [...new Set(candidates)].slice(0, 4).map(async base => ({
      base,
      valid: await lookup(base).catch(() => false),
    })),
  );
  const verified = checked.filter(candidate => candidate.valid);
  // If two different verbs could match, show no guessed conjugation.
  return verified.length === 1 ? getVerbConjugation(word, verified[0].base) : null;
}
