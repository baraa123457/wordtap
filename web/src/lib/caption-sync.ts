import { type MaskedSentence } from "./placeholder";
import type { CaptionCue } from "./video/types";

export type TimedCaptionToken = {
  id: string;
  text: string;
  isSpace: boolean;
  isTarget: boolean;
  start: number;
  end: number;
};

export type TimedCaptionLayout = {
  tokens: TimedCaptionToken[];
  sentenceStart: number;
  sentenceEnd: number;
};

export type WordSpeechState = "idle" | "upcoming" | "speaking" | "spoken";

function normalizeWord(w: string): string {
  return w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function wordSpeechWeight(text: string): number {
  const letters = text.replace(/[^A-Za-z0-9]/g, "").length;
  return Math.max(2, letters) + 1.5;
}

function splitKeepingSpaces(text: string): Array<{ text: string; isSpace: boolean }> {
  if (!text) return [];
  return text
    .split(/(\s+)/)
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      isSpace: /^\s+$/.test(part),
    }));
}

/**
 * Aligns every word in the displayed masked sentence (including the missing-word slot)
 * to real transcript cues; individual word times are estimated within each cue.
 */
export function buildTimedCaptionLayout(
  masked: MaskedSentence,
  captionCues?: CaptionCue[],
  clipStart?: number,
): TimedCaptionLayout | null {
  if (!captionCues || captionCues.length === 0) return null;

  // Build ordered display tokens (preserving spaces & exact hidden-word slot)
  const rawTokens: Array<{ text: string; isSpace: boolean; isTarget: boolean }> = [
    ...splitKeepingSpaces(masked.before).map((p) => ({ ...p, isTarget: false })),
    { text: masked.hiddenWord, isSpace: false, isTarget: true },
    ...splitKeepingSpaces(masked.after).map((p) => ({ ...p, isTarget: false })),
  ];

  const wordIndices: number[] = [];
  rawTokens.forEach((tok, idx) => {
    if (!tok.isSpace) wordIndices.push(idx);
  });
  if (wordIndices.length === 0) return null;

  // Match the displayed sentence verbatim to the actual transcript token sequence.
  // Do not divide a sentence across unrelated surrounding cues by word count.
  const displayWords = wordIndices.flatMap((index) =>
    rawTokens[index]!.text.split(/\s+/).map(normalizeWord).filter(Boolean).map((word) => ({ word, index })),
  );
  if (!displayWords.length) return null;
  const transcriptWords = [...captionCues]
    .filter((cue) => Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.end > cue.start)
    .sort((a, b) => a.start - b.start)
    .flatMap((cue) => {
      const words = cue.text.split(/\s+/).filter((word) => normalizeWord(word));
      const weights = words.map(wordSpeechWeight);
      const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
      let start = cue.start;
      return words.map((word, index) => {
        const end = index === words.length - 1 ? cue.end : start + (cue.end - cue.start) * weights[index]! / total;
        const token = { word: normalizeWord(word), start, end };
        start = end;
        return token;
      });
    });
  const matches: number[] = [];
  for (let i = 0; i <= transcriptWords.length - displayWords.length; i++) {
    if (displayWords.every((token, j) => token.word === transcriptWords[i + j]?.word &&
      (j === 0 || transcriptWords[i + j]!.start - transcriptWords[i + j - 1]!.end <= 3.5))) matches.push(i);
  }
  if (!matches.length) return null;
  const anchor = typeof clipStart === "number" ? clipStart : transcriptWords[matches[0]!]!.start;
  const match = matches.reduce((best, next) => Math.abs(transcriptWords[next]!.start - anchor) < Math.abs(transcriptWords[best]!.start - anchor) ? next : best);
  const timingByIndex = new Map<number, { start: number; end: number }>();
  displayWords.forEach(({ index }, offset) => {
    const token = transcriptWords[match + offset]!;
    const previous = timingByIndex.get(index);
    timingByIndex.set(index, { start: previous?.start ?? token.start, end: token.end });
  });
  const sentenceStart = transcriptWords[match]!.start;
  const sentenceEnd = transcriptWords[match + displayWords.length - 1]!.end;

  const tokens: TimedCaptionToken[] = rawTokens.map((tok, idx) => {
    const timing = timingByIndex.get(idx);
    return {
      id: `tok-${idx}`,
      text: tok.text,
      isSpace: tok.isSpace,
      isTarget: tok.isTarget,
      start: timing?.start ?? sentenceStart,
      end: timing?.end ?? sentenceEnd,
    };
  });

  return { tokens, sentenceStart, sentenceEnd };
}

/**
 * Determines the real-time highlight state of a single word token at `currentTimeSec`.
 */
export function getTokenSpeechState(
  token: TimedCaptionToken,
  currentTimeSec: number | undefined,
  sentenceStart: number,
): WordSpeechState {
  if (typeof currentTimeSec !== "number" || !Number.isFinite(currentTimeSec)) {
    return "idle";
  }
  // Before the speaker reaches this sentence, keep all words crisp and un-dimmed
  if (currentTimeSec < sentenceStart - 0.1) {
    return "idle";
  }
  if (currentTimeSec >= token.start && currentTimeSec < token.end) {
    return "speaking";
  }
  if (currentTimeSec >= token.end) {
    return "spoken";
  }
  return "upcoming";
}
