import { describe, expect, it, vi } from "vitest";
import { resolveWordTapSelection } from "./wordtap-fallback";

const sentence = "I am learning English.";
const native = { translation: "أنا أتعلم الإنجليزية.", provider: "wordtap", detectedSrcLang: "en" };
const google = { translation: "أنا أتعلم اللغة الإنجليزية.", provider: "google", detectedSrcLang: "en" };
const oxford = { translation: "أنا أتعلم الإنجليزية.", provider: "udictionary" };

describe("WordTap provider selection", () => {
  it("uses native inference first for an explicit supported sentence", async () => {
    const own = vi.fn(async () => native);
    const backup = vi.fn(async () => google);
    expect(await resolveWordTapSelection(sentence, "en", "ar", own, backup)).toEqual(native);
    expect(own).toHaveBeenCalledWith({ source: "en", target: "ar" });
    expect(backup).not.toHaveBeenCalled();
  });

  it("uses Google dictionary for hello instead of trusting the bad native result", async () => {
    const own = vi.fn(async () => ({ ...native, translation: "1 - ف 1" }));
    const hello = { ...google, translation: "مرحبا" };
    const backup = vi.fn(async () => hello);
    expect(await resolveWordTapSelection("hello", "en", "ar", own, backup)).toEqual(hello);
    expect(own).toHaveBeenCalledWith({ source: "en", target: "ar" });
    expect(backup.mock.calls).toEqual([["google"]]);
  });

  it("uses WordTap for a valid isolated word before trying a dictionary", async () => {
    const word = { translation: "مرحباً", provider: "wordtap" };
    const own = vi.fn(async () => word);
    const backup = vi.fn(async () => google);
    expect(await resolveWordTapSelection("hello", "en", "ar", own, backup)).toEqual(word);
    expect(own).toHaveBeenCalledWith({ source: "en", target: "ar" });
    expect(backup).not.toHaveBeenCalled();
  });

  it("uses dictionary providers for contextual selections", async () => {
    const own = vi.fn(async () => native);
    const backup = vi.fn(async () => google);
    await resolveWordTapSelection(sentence, "en", "ar", own, backup, "He said: I am learning English.");
    expect(own).not.toHaveBeenCalled();
    expect(backup.mock.calls).toEqual([["google"]]);
  });

  it("rejects corrupted native output and falls back without changing its provider", async () => {
    const own = vi.fn(async () => ({ ...native, translation: "1 - ف 1" }));
    const backup = vi.fn(async () => google);
    expect(await resolveWordTapSelection(sentence, "en", "ar", own, backup)).toEqual(google);
    expect(backup.mock.calls).toEqual([["google"]]);
  });

  it("falls back to Google, then Oxford if Google also fails", async () => {
    const own = vi.fn(async () => null);
    const backup = vi.fn(async (p: string) => p === "google" ? null : oxford);
    expect(await resolveWordTapSelection(sentence, "en", "ar", own, backup)).toEqual(oxford);
    expect(backup.mock.calls).toEqual([["google"], ["udictionary"]]);
    const available = vi.fn(async () => google);
    expect(await resolveWordTapSelection(sentence, "en", "ar", own, available)).toEqual(google);
    expect(available.mock.calls).toEqual([["google"]]);
  });

  it("uses Oxford when Google dictionary is down, and does not hallucinate if both fail", async () => {
    const own = vi.fn(async () => ({ ...native, translation: "1 - ف 1" }));
    const backup = vi.fn(async (p: string) => p === "google" ? null : { ...oxford, translation: "مرحبا" });
    expect(await resolveWordTapSelection("hello", "en", "ar", own, backup)).toMatchObject({ provider: "udictionary" });
    expect(backup.mock.calls).toEqual([["google"], ["udictionary"]]);
    expect(await resolveWordTapSelection("hello", "en", "ar", own, async () => null)).toBeNull();
    expect(own).toHaveBeenCalledWith({ source: "en", target: "ar" });
  });

  it("uses detected English for auto-to-Arabic, but never mislabels other languages", async () => {
    const own = vi.fn(async () => native);
    const backup = vi.fn(async () => google);
    expect(await resolveWordTapSelection(sentence, "auto", "ar", own, backup)).toEqual(native);
    expect(own).toHaveBeenCalledWith({ source: "en", target: "ar" });
    own.mockClear();
    const french = { ...google, detectedSrcLang: "fr" };
    expect(await resolveWordTapSelection("Je parle un peu anglais.", "auto", "ar", own, vi.fn(async () => french))).toEqual(french);
    expect(own).not.toHaveBeenCalled();
  });

  it("returns null if all providers fail", async () => {
    expect(await resolveWordTapSelection(sentence, "en", "ar", async () => null, async () => null)).toBeNull();
  });
});


