import { usableWordTapOutput, wordTapPair, type WordTapPair } from "./wordtap-translator";

type Translation = Record<string, unknown> & { translation: string; provider: string };
type Alternative = "google" | "udictionary";

/** Prefer native inference for explicit WordTap selections, including subtitle words.
 * Dictionary fallback can use the surrounding context when native inference fails. */
export async function resolveWordTapSelection(
  text: string, src: string, target: string,
  native: (pair: WordTapPair) => Promise<Translation | null>,
  alternative: (provider: Alternative) => Promise<Translation | null>,
): Promise<Translation | null> {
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

