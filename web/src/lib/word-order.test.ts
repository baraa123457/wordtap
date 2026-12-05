import { describe, expect, it } from "vitest";
import { sortWordsOldestFirst } from "./word-order";
import type { Word } from "./schemas";

function makeWord(id: string, created_at: string): Word {
  return {
    id,
    text: id,
    translation: id,
    src_lang: "en",
    target_lang: "ar",
    source_title: "",
    source_url: "",
    sentence: "",
    times_seen: 0,
    box: 0,
    next_review: "2026-01-01T00:00:00.000Z",
    correct_count: 0,
    wrong_count: 0,
    last_practiced: null,
    created_at,
    review_box: 0,
    next_review_at: "2026-01-01T00:00:00.000Z",
    correct_streak: 0,
    last_reviewed_at: null,
    lapses: 0,
  } as Word;
}

describe("sortWordsOldestFirst", () => {
  it("puts the oldest saved word first", () => {
    const words = [
      makeWord("newest", "2026-03-01T00:00:00.000Z"),
      makeWord("oldest", "2025-01-01T00:00:00.000Z"),
      makeWord("middle", "2025-08-01T00:00:00.000Z"),
    ];

    expect(sortWordsOldestFirst(words).map((w) => w.id)).toEqual([
      "oldest",
      "middle",
      "newest",
    ]);
  });

  it("does not mutate the input array", () => {
    const words = [
      makeWord("newest", "2026-03-01T00:00:00.000Z"),
      makeWord("oldest", "2025-01-01T00:00:00.000Z"),
    ];

    const sorted = sortWordsOldestFirst(words);

    expect(sorted).not.toBe(words);
    expect(words.map((w) => w.id)).toEqual(["newest", "oldest"]);
  });

  it("keeps ties and undated words stable instead of reshuffling them", () => {
    const words = [
      makeWord("undated-a", ""),
      makeWord("tie-a", "2025-05-05T00:00:00.000Z"),
      makeWord("undated-b", "not-a-date"),
      makeWord("tie-b", "2025-05-05T00:00:00.000Z"),
      makeWord("older", "2024-01-01T00:00:00.000Z"),
    ];

    expect(sortWordsOldestFirst(words).map((w) => w.id)).toEqual([
      "older",
      "tie-a",
      "tie-b",
      "undated-a",
      "undated-b",
    ]);
  });
});
