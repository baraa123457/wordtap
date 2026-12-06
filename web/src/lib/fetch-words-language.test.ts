import { describe, expect, it, vi } from "vitest";

// Two words, both filed as English: one really is, one is German saved from
// German subtitles while language detection was still falling back to "en".
const rows = [
  {
    id: "german",
    text: "eigentlich",
    translation: "في الحقيقة",
    src_lang: "en",
    target_lang: "ar",
    sentence: "Eigentlich ist das nicht so schlimm, oder?",
    source_title: "\"Eigentlich ist das nicht so schlimm, oder?\" — YouTube",
    times_seen: 0,
    box: 0,
    next_review: "2026-01-01",
    correct_count: 0,
    wrong_count: 0,
    last_practiced: null,
    created_at: "2026-01-01",
  },
  {
    id: "english",
    text: "actually",
    translation: "في الحقيقة",
    src_lang: "en",
    target_lang: "ar",
    sentence: "I was not sure about that at all.",
    source_title: "Translator",
    times_seen: 0,
    box: 0,
    next_review: "2026-01-01",
    correct_count: 0,
    wrong_count: 0,
    last_practiced: null,
    created_at: "2026-01-02",
  },
];

vi.mock("./supabase", () => ({
  getSupabase: () => ({
    from: () => {
      const q = {
        select: () => q,
        order: () => q,
        range: () => Promise.resolve({ data: rows, error: null }),
        update: () => q,
        rpc: () => Promise.resolve({ data: null, error: { message: "not supported" } }),
      };
      return q;
    },
  }),
}));

import { fetchWords } from "./api";

describe("fetchWords language recovery", () => {
  it("moves a German word out of the English bucket", async () => {
    const words = await fetchWords();
    const byId = new Map(words.map((w) => [w.id, w]));

    expect(byId.get("german")?.src_lang).toBe("de");
    expect(byId.get("english")?.src_lang).toBe("en");
  });

  it("keeps the English practice session free of that German word", async () => {
    const words = await fetchWords();
    const englishSession = words.filter(
      (w) => (w.src_lang || "auto").toLowerCase() === "en",
    );

    expect(englishSession.map((w) => w.id)).toEqual(["english"]);
  });
});
