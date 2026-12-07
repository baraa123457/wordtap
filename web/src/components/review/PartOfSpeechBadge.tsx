"use client";
import { usePartOfSpeech } from "@/lib/pos-lookup";
import type { Word } from "@/lib/schemas";

export function PartOfSpeechBadge({ word }: { word: Word }) {
  const pos = usePartOfSpeech(word);
  if (!pos) return null;
  const kind = pos.toLowerCase();
  const color = /\badj(?:ective)?\b/.test(kind) ? "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/25"
    : /\badv(?:erb)?\b/.test(kind) ? "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25"
    : /\bnoun\b/.test(kind) ? "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25"
    : /\bverb\b/.test(kind) ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
    : "bg-surface text-muted border-line";
  const label = kind === "adj" ? "Adjective" : kind === "adv" ? "Adverb" : pos;
  return <span className={`inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${color}`}>{label}</span>;
}
