import { needsDictionary, usableWordTapOutput, wordTapPair, type WordTapPair } from "./wordtap-translator";

type Translation = Record<string, unknown> & { translation: string; provider: string };
type Alternative = "google" | "udictionary";

/** Use WordTap for supported sentences. Dictionary lookups use providers that
 * can return word meanings, alternatives and POS. Never disguise a fallback. */
export async function resolveWordTapSelection(
  text: string, src: string, target: string,
  native: (pair: WordTapPair) => Promise<Translation | null>,
  alternative: (provider: Alternative) => Promise<Translation | null>,
  context = "",
): Promise<Translation | null> {
  if (needsDictionary(text, context)) {
    // Sentence models can hallucinate even on common words. Do not use an
    // unverified sentence-model result as a dictionary entry.
    return await alternative("google") || await alternative("udictionary");
  }
  const validatedNative = async (direction: WordTapPair) => {
    const result = await native(direction);
    return result && usableWordTapOutput(text, direction, result.translation) ? result : null;
  };
  const pair = wordTapPair(text, src, target);
  if (pair) {
    const result = await validatedNative(pair);
    if (result) return result;
  }
  const google = await alternative("google");
  // Auto cannot distinguish English from French, German, etc. Never guess.
  if (!pair && src.toLowerCase() === "auto" && google && typeof google.detectedSrcLang === "string") {
    const detectedPair = wordTapPair(text, google.detectedSrcLang, target);
    if (detectedPair) {
      const result = await validatedNative(detectedPair);
      if (result) return result;
    }
  }
  return google || await alternative("udictionary");
}


