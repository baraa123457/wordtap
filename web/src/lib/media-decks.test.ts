import { describe, expect, it } from "vitest";
import { cleanMediaTitle, groupWordsIntoMediaDecks } from "./media-decks";
import type { Word } from "./schemas";

function makeWord(overrides: Partial<Word> = {}): Word {
  return {
    id: "w-1",
    text: "resilient",
    translation: "مرن",
    src_lang: "en",
    target_lang: "ar",
    source_title: "",
    source_url: "",
    sentence: "",
    times_seen: 1,
    box: 1,
    next_review: "2026-01-01T00:00:00.000Z",
    correct_count: 1,
    wrong_count: 0,
    last_practiced: null,
    created_at: "2026-01-01T00:00:00.000Z",
    review_box: 0,
    next_review_at: "2026-01-01T00:00:00.000Z",
    correct_streak: 0,
    last_reviewed_at: null,
    lapses: 0,
    ...overrides,
  } as Word;
}

describe("cleanMediaTitle", () => {
  it("groups a PDF by the book name instead of the sentence context", () => {
    const result = cleanMediaTitle(
      '"Hierarchical planning helps agents" — AI Engineering.pdf',
      "https://raw.githubusercontent.com/user/books/main/AI%20Engineering.pdf",
    );

    expect(result.sourceType).toBe("pdf");
    expect(result.categoryLabel).toBe("Book / PDF");
    expect(result.cleanTitle).toBe("AI Engineering");
  });

  it("keeps video sources separate from books", () => {
    expect(
      cleanMediaTitle("Money Talk | Episode 5 - YouTube", "https://www.youtube.com/watch?v=1").sourceType,
    ).toBe("youtube");
    expect(cleanMediaTitle("Movie.mkv", "wordtap-vlc-player").sourceType).toBe("vlc");
    expect(cleanMediaTitle("Article", "https://example.com/post").sourceType).toBe("web");
  });
});

describe("groupWordsIntoMediaDecks", () => {
  it("puts all words from the same PDF into one book deck", () => {
    const words = [
      makeWord({
        id: "1",
        text: "hierarchical",
        source_title: '"Hierarchical planning" — AI Engineering.pdf',
        source_url: "https://raw.githubusercontent.com/user/books/main/AI%20Engineering.pdf",
      }),
      makeWord({
        id: "2",
        text: "occurrence",
        source_title: '"An occurrence happens" — AI Engineering.pdf',
        source_url: "https://raw.githubusercontent.com/user/books/main/AI%20Engineering.pdf",
      }),
    ];

    const decks = groupWordsIntoMediaDecks(words);

    expect(decks).toHaveLength(1);
    expect(decks[0].title).toBe("AI Engineering");
    expect(decks[0].sourceType).toBe("pdf");
    expect(decks[0].categoryLabel).toBe("Book / PDF");
    expect(decks[0].wordCount).toBe(2);
    expect(decks[0].subtitle).toContain("while reading");
  });

  it("does not merge a YouTube deck with a VLC deck", () => {
    const words = [
      makeWord({
        id: "1",
        text: "deficit",
        source_title: "Money Talk | Episode 5 - YouTube",
        source_url: "https://www.youtube.com/watch?v=1",
      }),
      makeWord({
        id: "2",
        text: "accumulation",
        source_title: "Money Talk | Episode 5",
        source_url: "wordtap-vlc-player",
      }),
    ];

    const decks = groupWordsIntoMediaDecks(words);
    const types = decks.map((deck) => deck.sourceType).sort();

    expect(types).toEqual(["vlc", "youtube"]);
  });
});
