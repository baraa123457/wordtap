import { afterEach, describe, expect, it, vi } from "vitest";
import { cachedPartOfSpeech, preloadPartsOfSpeech } from "./pos-lookup";

afterEach(() => vi.unstubAllGlobals());

describe("review part-of-speech preparation", () => {
  it("preloads missing labels and reuses the result synchronously", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ meanings: [{ partOfSpeech: "adjective" }] }],
    });
    vi.stubGlobal("fetch", fetchMock);
    const word = { text: "hypothetical", src_lang: "en", part_of_speech: null };
    await Promise.all([preloadPartsOfSpeech([word]), preloadPartsOfSpeech([word])]);
    expect(cachedPartOfSpeech(word)).toBe("adjective");
    await preloadPartsOfSpeech([word]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("recognizes resiliency and resilience without a remote dictionary", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const words = ["Resiliency", "resilience"].map(text => ({ text, src_lang: "en", part_of_speech: null }));
    await preloadPartsOfSpeech(words);
    expect(words.map(cachedPartOfSpeech)).toEqual(["noun", "noun"]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(cachedPartOfSpeech({ ...words[0], src_lang: "de" })).toBe("");
  });

  it("uses saved labels without fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const word = { text: "estimate", src_lang: "en", part_of_speech: "verb" };
    await preloadPartsOfSpeech([word]);
    expect(cachedPartOfSpeech(word)).toBe("verb");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
