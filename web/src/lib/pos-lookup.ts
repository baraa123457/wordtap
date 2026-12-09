"use client";

import { useEffect, useState } from "react";
import type { Word } from "./schemas";

const posCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();
const failedUntil = new Map<string, number>();

type PosWord = Pick<Word, "text" | "part_of_speech" | "src_lang">;
const posKey = (word: PosWord) => `${word.src_lang || "en"}:${word.text.trim().toLowerCase()}`;

const englishPosFallback: ReadonlyMap<string, string> = new Map([["resiliency", "noun"], ["resilience", "noun"]]);

export function cachedPartOfSpeech(word: PosWord): string {
  return (word.part_of_speech || "").trim() || posCache.get(posKey(word)) || ((word.src_lang || "en") === "en" ? englishPosFallback.get(word.text.trim().toLowerCase()) : undefined) || "";
}

export async function preloadPartsOfSpeech(words: PosWord[]): Promise<void> {
  // Only the current small review batch, not the entire vocabulary.
  await Promise.all(words.map(word => cachedPartOfSpeech(word) ? Promise.resolve("") : lookupPos(word.text, word.src_lang || "en")));
}

async function lookupPos(text: string, lang: string): Promise<string> {
  const clean = text.trim().toLowerCase();
  if (!clean || clean.includes(" ")) return "";
  const key = `${lang}:${clean}`;
  const cached = posCache.get(key);
  if (cached !== undefined) return cached;
  if ((failedUntil.get(key) || 0) > Date.now()) return "";
  const pending = inFlight.get(key);
  if (pending) return pending;
  const request = (async () => {
    if (lang === "en") {
      try {
        const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`, { signal: AbortSignal.timeout(3000) });
        if (res.ok) {
          const data = await res.json() as Array<{ meanings?: Array<{ partOfSpeech?: string }> }>;
          const pos = data?.[0]?.meanings?.[0]?.partOfSpeech?.trim();
          if (pos) return pos;
        }
      } catch { /* use server translation dictionary */ }
    }
    try {
      const params = new URLSearchParams({ text: clean, src: lang, target: "ar" });
      const res = await fetch(`/api/translate?${params}`, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const data = await res.json() as { primaryPartOfSpeech?: string; partsOfSpeech?: string[] };
        return data.primaryPartOfSpeech?.trim() || data.partsOfSpeech?.[0]?.trim() || "";
      }
    } catch { /* leave unknown rather than guessing */ }
    return "";
  })().then(pos => {
    if (pos) {
      if (posCache.size >= 500) posCache.delete(posCache.keys().next().value!);
      posCache.set(key, pos);
      failedUntil.delete(key);
    } else {
      if (failedUntil.size >= 500) failedUntil.delete(failedUntil.keys().next().value!);
      failedUntil.set(key, Date.now() + 60_000);
    }
    return pos;
  }).finally(() => { inFlight.delete(key); });
  inFlight.set(key, request);
  return request;
}

export function usePartOfSpeech(word: Pick<Word, "text" | "part_of_speech" | "src_lang"> | undefined): string {
  const existing = (word?.part_of_speech || "").trim();
  const text = word?.text || "";
  const srcLang = word?.src_lang || "en";
  const [fetchedPos, setFetchedPos] = useState<{ key: string; pos: string } | null>(null);
  const key = word ? posKey(word) : "";

  useEffect(() => {
    setFetchedPos(null);
    if (existing || !text || (srcLang === "en" && englishPosFallback.has(text.trim().toLowerCase()))) return;
    const cached = posCache.get(`${srcLang}:${text.trim().toLowerCase()}`);
    if (cached !== undefined) {
      setFetchedPos({ key, pos: cached });
      return;
    }
    let active = true;
    void lookupPos(text, srcLang).then((pos) => {
      if (active && pos) setFetchedPos({ key, pos });
    });
    return () => {
      active = false;
    };
  }, [existing, text, srcLang, key]);

  return existing || (word ? cachedPartOfSpeech(word) : "") || (fetchedPos?.key === key ? fetchedPos.pos : "");
}
