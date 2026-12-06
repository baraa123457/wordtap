import { describe, expect, it } from "vitest";
import { findSavedWord, normalizeWordKey, sameTranslation } from "./word-identity";
import type { Word } from "./schemas";

function word(overrides: Partial<Word>): Word {
  return {
    id: "id",
    text: "",
    translation: "",
    src_lang: "en",
    target_lang: "ar",
    box: 1,
    next_review: "2026-01-01",
    created_at: "2026-01-01T00:00:00Z",
    times_seen: 1,
    correct_count: 0,
    wrong_count: 0,
    ...overrides,
  } as unknown as Word;
}

describe("normalizeWordKey", () => {
  it("ignores case, extra spaces and the stored ::lang tag", () => {
    expect(normalizeWordKey("  Approach ")).toBe("approach");
    expect(normalizeWordKey("folgende::de")).toBe("folgende");
    expect(normalizeWordKey("New   York::en")).toBe("new york");
  });
});

describe("findSavedWord", () => {
  it("finds a saved word even though the translation changed", () => {
    const saved = word({ text: "approach", translation: "يقترب - نهج" });
    expect(findSavedWord([saved], "approach", "en", "ar")).toBe(saved);
  });

  it("matches words stored with a language tag", () => {
    const saved = word({ text: "folgende::de", translation: "the following", src_lang: "de" });
    expect(findSavedWord([saved], "Folgende", "de", "ar")).toBe(saved);
  });

  it("prefers the row for the same language pair", () => {
    const toArabic = word({ id: "ar", text: "approach", translation: "يقترب", target_lang: "ar" });
    const toFrench = word({ id: "fr", text: "approach", translation: "approche", target_lang: "fr" });
    expect(findSavedWord([toFrench, toArabic], "approach", "en", "ar")?.id).toBe("ar");
  });

  it("returns null for a word that was never saved", () => {
    expect(findSavedWord([word({ text: "approach" })], "approachable", "en", "ar")).toBeNull();
    expect(findSavedWord([], "approach", "en", "ar")).toBeNull();
    expect(findSavedWord([word({ text: "approach" })], "   ", "en", "ar")).toBeNull();
  });
});

describe("sameTranslation", () => {
  it("compares translations case- and space-insensitively", () => {
    expect(sameTranslation(" Yaqtarib ", "yaqtarib")).toBe(true);
    expect(sameTranslation("يقترب", "يقترب - نهج")).toBe(false);
  });
});
