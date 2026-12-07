"use client";

import { useEffect, useState } from "react";
import type { Word } from "./schemas";

const posCache = new Map<string, string>();
const inFlight = new Map<string, Promise<string>>();

async function lookupPos(text: string, lang: string): Promise<string> {
  const clean = text.trim().toLowerCase();
  if (!clean || clean.includes(" ")) return "";
  const key = `${lang}:${clean}`;
  const cached = posCache.get(key);
  if (cached !== undefined) return cached;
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
  const [fetchedPos, setFetchedPos] = useState("");

  useEffect(() => {
    setFetchedPos("");
    if (existing || !text) return;
    const cached = posCache.get(`${srcLang}:${text.trim().toLowerCase()}`);
    if (cached !== undefined) {
      setFetchedPos(cached);
      return;
    }
    let active = true;
    void lookupPos(text, srcLang).then((pos) => {
      if (active && pos) setFetchedPos(pos);
    });
    return () => {
      active = false;
    };
  }, [existing, text, srcLang]);

  return existing || fetchedPos;
}
