import { wordTapPair, type WordTapPair } from "./wordtap-translator";

type Translation = Record<string, unknown> & { translation: string; provider: string };
type Alternative = "google" | "udictionary";

/** Try WordTap first when the language pair is known; use Google only to detect
 * an ambiguous auto source, then reuse that result if WordTap is unavailable. */
export async function resolveWordTapSelection(
  text: string, src: string, target: string,
  native: (pair: WordTapPair) => Promise<Translation | null>,
  alternative: (provider: Alternative) => Promise<Translation | null>,
): Promise<Translation | null> {
  const pair = wordTapPair(text, src, target);
  if (pair) {
    const result = await native(pair);
    if (result) return result;
  }
  const google = await alternative("google");
  // Auto cannot distinguish English from French, German, etc. Never guess.
  if (!pair && src.toLowerCase() === "auto" && google && typeof google.detectedSrcLang === "string") {
    const detectedPair = wordTapPair(text, google.detectedSrcLang, target);
    if (detectedPair) {
      const result = await native(detectedPair);
      if (result) return result;
    }
  }
  return google || await alternative("udictionary");
}
