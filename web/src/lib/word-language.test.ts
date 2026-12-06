import { describe, expect, it } from "vitest";
import { contextLanguage, resolveWordLanguage, taggedLanguage } from "./word-language";

const GERMAN_SENTENCE = "Eigentlich ist das nicht so schlimm, oder?";
const ENGLISH_SENTENCE = "I was not sure about that at all.";

describe("taggedLanguage", () => {
  it("reads the language tag the app appends to non-English words", () => {
    expect(taggedLanguage("eigentlich::de")).toBe("de");
    expect(taggedLanguage("eigentlich")).toBeNull();
  });
});

describe("contextLanguage", () => {
  it("detects the sentence language", () => {
    expect(contextLanguage({ sentence: GERMAN_SENTENCE })).toBe("de");
    expect(contextLanguage({ sentence: ENGLISH_SENTENCE })).toBe("en");
  });

  it("falls back to the quoted line the extension keeps in the source title", () => {
    expect(
      contextLanguage({ source_title: `"${GERMAN_SENTENCE}" — YouTube` }),
    ).toBe("de");
  });

  it("ignores a lone word, a bare page title, or nothing at all", () => {
    expect(contextLanguage({ sentence: "eigentlich" })).toBeNull();
    expect(contextLanguage({ sentence: "Ja." })).toBeNull();
    expect(contextLanguage({ source_title: "WordTap" })).toBeNull();
    expect(contextLanguage({})).toBeNull();
  });
});

describe("resolveWordLanguage", () => {
  it.each(["thrust", "into", "wanna", "everything", "coming"])("recovers English %s filed under DE", text => {
    expect(resolveWordLanguage({ text, src_lang: "de" })).toBe("en");
  });

  it("uses the source sentence for shared words and normalizes regional tags", () => {
    expect(resolveWordLanguage({ text: "pan", sentence: "El pan con queso es delicioso", src_lang: "de" })).toBe("es");
    expect(resolveWordLanguage({ text: "Gift", sentence: "Das Gift ist nicht hier", src_lang: "es" })).toBe("de");
    expect(resolveWordLanguage({ text: "gift", src_lang: "en-US" })).toBe("en");
  });

  it("rescues a German word that was filed as English", () => {
    expect(
      resolveWordLanguage({
        text: "eigentlich",
        sentence: GERMAN_SENTENCE,
        src_lang: "en",
      }),
    ).toBe("de");
  });

  it("keeps English words saved from English subtitles as English", () => {
    expect(
      resolveWordLanguage({ text: "actually", sentence: ENGLISH_SENTENCE, src_lang: "en" }),
    ).toBe("en");
  });

  it("recognises German letters even without a context sentence", () => {
    expect(resolveWordLanguage({ text: "möglich", src_lang: "en" })).toBe("de");
    expect(resolveWordLanguage({ text: "Straße", src_lang: "auto" })).toBe("de");
  });

  it("never overrides an explicit tag", () => {
    expect(
      resolveWordLanguage({ text: "eigentlich::de", sentence: ENGLISH_SENTENCE, src_lang: "en" }),
    ).toBe("de");
  });

  it("never overrides a specific stored language", () => {
    expect(
      resolveWordLanguage({ text: "eigentlich", sentence: ENGLISH_SENTENCE, src_lang: "de" }),
    ).toBe("de");
  });

  it("keeps ambiguous words where they were", () => {
    expect(resolveWordLanguage({ text: "eigentlich", src_lang: "en" })).toBe("en");
    expect(resolveWordLanguage({ text: "eigentlich", sentence: "Ja.", src_lang: "auto" })).toBe(
      "auto",
    );
  });
});
