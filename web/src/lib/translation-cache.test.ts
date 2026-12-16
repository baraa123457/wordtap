import { describe, expect, it } from "vitest";

import { TranslationCache, cacheKeyOf } from "./translation-cache";

const base = {
  text: "  Errand  ",
  src: "EN",
  target: "ar",
  provider: "google",
  forceExact: false,
  context: "",
};

describe("cacheKeyOf", () => {
  it("invalidates old English verb metadata without discarding unrelated cached translations", () => {
    expect(cacheKeyOf({ ...base, text: "convinced", src: "auto" }).split("\u0001")[0]).toBe("v4");
    expect(cacheKeyOf({ ...base, text: "convinced", src: "en-US" }).split("\u0001")[0]).toBe("v4");
    expect(cacheKeyOf({ ...base, text: "hello world", src: "en" }).split("\u0001")[0]).toBe("v3");
    expect(cacheKeyOf({ ...base, text: "hallo", src: "de" }).split("\u0001")[0]).toBe("v3");
  });

  it("ignores case and whitespace differences", () => {
    const a = cacheKeyOf(base);
    const b = cacheKeyOf({ ...base, text: "errand", src: "en" });
    expect(a).toBe(b);
  });

  it("separates provider, direction, context and exactness", () => {
    const key = cacheKeyOf(base);
    expect(cacheKeyOf({ ...base, provider: "gemini" })).not.toBe(key);
    expect(cacheKeyOf({ ...base, target: "de" })).not.toBe(key);
    expect(cacheKeyOf({ ...base, forceExact: true })).not.toBe(key);
    expect(cacheKeyOf({ ...base, context: "He ran an errand." })).not.toBe(key);
  });
});

describe("TranslationCache", () => {
  it("returns a stored response", () => {
    const cache = new TranslationCache(4, 1000);
    cache.set("k", { translation: "مهمة" }, 0);
    expect(cache.get("k", 10)).toEqual({ translation: "مهمة" });
  });

  it("drops entries once the TTL passes", () => {
    const cache = new TranslationCache(4, 1000);
    cache.set("k", { translation: "x" }, 0);
    expect(cache.get("k", 1001)).toBeNull();
    expect(cache.size).toBe(0);
  });

  it("evicts the least recently used entry when full", () => {
    const cache = new TranslationCache(2, 10_000);
    cache.set("a", 1, 0);
    cache.set("b", 2, 0);
    cache.get("a", 1); // "a" becomes the freshest entry
    cache.set("c", 3, 2);
    expect(cache.get("b", 3)).toBeNull();
    expect(cache.get("a", 3)).toBe(1);
    expect(cache.get("c", 3)).toBe(3);
  });
});
