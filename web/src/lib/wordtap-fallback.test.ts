import { describe, expect, it, vi } from "vitest";
import { resolveWordTapSelection } from "./wordtap-fallback";

const native = { translation: "مرحبا", provider: "wordtap", detectedSrcLang: "en" };
const google = { translation: "أهلاً", provider: "google", detectedSrcLang: "en" };
const oxford = { translation: "مرحبا", provider: "udictionary" };

describe("WordTap provider selection", () => {
  it("uses native inference first for an explicit supported pair", async () => {
    const own = vi.fn(async () => native);
    const backup = vi.fn(async () => google);
    expect(await resolveWordTapSelection("hello", "en", "ar", own, backup)).toEqual(native);
    expect(own).toHaveBeenCalledWith({ source: "en", target: "ar" });
    expect(backup).not.toHaveBeenCalled();
  });
  it("falls back to Google, then Oxford if Google also fails", async () => {
    const own = vi.fn(async () => null);
    const backup = vi.fn(async (p: string) => p === "google" ? null : oxford);
    expect(await resolveWordTapSelection("hello", "en", "ar", own, backup)).toEqual(oxford);
    expect(backup.mock.calls).toEqual([["google"], ["udictionary"]]);
    const available = vi.fn(async () => google);
    expect(await resolveWordTapSelection("hello", "en", "ar", own, available)).toEqual(google);
    expect(available.mock.calls).toEqual([["google"]]);
  });
  it("uses detected English for auto-to-Arabic, but never mislabels other languages", async () => {
    const own = vi.fn(async () => native);
    const backup = vi.fn(async () => google);
    expect(await resolveWordTapSelection("hello", "auto", "ar", own, backup)).toEqual(native);
    expect(own).toHaveBeenCalledWith({ source: "en", target: "ar" });
    own.mockClear();
    const french = { ...google, detectedSrcLang: "fr" };
    expect(await resolveWordTapSelection("bonjour", "auto", "ar", own, vi.fn(async () => french))).toEqual(french);
    expect(own).not.toHaveBeenCalled();
  });
  it("returns null if all providers fail", async () => {
    expect(await resolveWordTapSelection("hello", "en", "ar", async () => null, async () => null)).toBeNull();
  });
});
