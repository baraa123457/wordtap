import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { needsDictionary, preferWordTap, translateWithWordTap, usableWordTapOutput, wordTapCacheKey, wordTapPair } from "./wordtap-translator";

const env = {
  WORDTAP_TRANSLATION_URL: "https://translate.example.test",
  WORDTAP_TRANSLATION_TOKEN: "test-token-not-a-production-secret-1234",
  WORDTAP_TRANSLATION_MODE: "prefer-phrases",
};
const pair = { source: "en", target: "ar" } as const;
const arabicToEnglish = { source: "ar", target: "en" } as const;

describe("WordTap translation pilot", () => {
  it("supports only English and Arabic", () => {
    expect(wordTapPair("Hello", "en-US", "ar-EG")).toEqual(pair);
    expect(wordTapPair("مرحبا", "auto", "en")).toEqual({ source: "ar", target: "en" });
    expect(wordTapPair("bonjour", "auto", "ar")).toBeNull();
    expect(wordTapPair("hello", "auto", "ar")).toBeNull();
    expect(wordTapPair("hello", "en", "en")).toBeNull();
    expect(wordTapPair("bonjour", "fr", "ar")).toBeNull();
    expect(wordTapPair("مرحبا hello", "auto", "en")).toBeNull();
  });

  it("prefers only configured, explicitly supported phrases", () => {
    expect(preferWordTap("I am ready to go", "en", "ar", "google", "", "", env)).toBe(true);
    expect(preferWordTap("ready", "en", "ar", "google", "", "", env)).toBe(false);
    expect(preferWordTap("I am ready to go", "en", "ar", "google", "", "", {})).toBe(false);
    expect(preferWordTap("I am ready to go", "en", "ar", "google", "A longer context", "", env)).toBe(false);
    expect(preferWordTap("I am ready to go", "en", "ar", "google", "", "personal", env)).toBe(false);
    expect(preferWordTap("I am ready to go", "en", "ar", "udictionary", "", "", env)).toBe(false);
  });

  it("routes words, short fragments and context-sensitive selections to the dictionary", () => {
    expect(needsDictionary("hello")).toBe(true);
    expect(needsDictionary("look up")).toBe(true);
    expect(needsDictionary("a little bit")).toBe(true);
    expect(needsDictionary("I am ready.")).toBe(false);
    expect(needsDictionary("I am ready to go")).toBe(false);
    expect(needsDictionary("I am ready to go", "He said I am ready to go.")).toBe(true);
  });

  it("rejects numeric garbage, wrong scripts and untranslated output", () => {
    expect(usableWordTapOutput("hello", pair, "1 - ف 1")).toBe(false);
    expect(usableWordTapOutput("hello", pair, "hello")).toBe(false);
    expect(usableWordTapOutput("hello", pair, "bonjour")).toBe(false);
    expect(usableWordTapOutput("hello", pair, "مرحباً <unk>")).toBe(false);
    expect(usableWordTapOutput("hello", pair, "مرحباً")).toBe(true);
    expect(usableWordTapOutput("and", pair, "و")).toBe(true);
    expect(usableWordTapOutput("I have 3 books", pair, "لدي ٣ كتب")).toBe(true);
    expect(usableWordTapOutput("123", pair, "١٢٣")).toBe(true);
    expect(usableWordTapOutput("أتعلم الإنجليزية", { source: "ar", target: "en" }, "I am learning English.")).toBe(true);
    expect(usableWordTapOutput("أتعلم الإنجليزية", { source: "ar", target: "en" }, "١ - x ١")).toBe(false);
  });

  it("rejects the exact corrupted native result before returning it", async () => {
    const fetcher = vi.fn(async () => Response.json({
      translation: "1 - ف 1", source: "en", target: "ar", engine: "opus-mt-int8",
    }));
    expect(await translateWithWordTap("hello", pair, env, fetcher)).toBeNull();
  });

  it("calls the private service with a server-only token", async () => {
    const fetcher = vi.fn(async () => Response.json({
      translation: "مرحبا.", source: "en", target: "ar", engine: "opus-mt-int8",
    }));
    const response = await translateWithWordTap("Hello", pair, env, fetcher);
    expect(response?.provider).toBe("wordtap");
    expect(response?.translation).toBe("مرحبا");
    expect(fetcher).toHaveBeenCalledWith("https://translate.example.test/translate", expect.objectContaining({
      method: "POST", redirect: "error", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.WORDTAP_TRANSLATION_TOKEN}` },
      body: JSON.stringify({ text: "Hello.", source: "en", target: "ar" }),
    }));
  });

  it("normalizes common Egyptian 'where are you' spelling before WordTap inference", async () => {
    const fetcher = vi.fn(async () => Response.json({
      translation: "Where are you?", source: "ar", target: "en", engine: "opus-mt-int8",
    }));
    const response = await translateWithWordTap("انت فين", arabicToEnglish, env, fetcher);
    expect(response).toMatchObject({ text: "انت فين", translation: "Where are you?", provider: "wordtap" });
    expect(fetcher).toHaveBeenCalledWith("https://translate.example.test/translate", expect.objectContaining({
      body: JSON.stringify({ text: "أين أنت؟", source: "ar", target: "en" }),
    }));
  });

  it("rejects failures, malformed responses, unsupported URLs and absent credentials", async () => {
    const failing = vi.fn(async () => new Response("", { status: 503 }));
    expect(await translateWithWordTap("Hello", pair, env, failing)).toBeNull();
    const wrongPair = vi.fn(async () => Response.json({
      translation: "Hello", source: "ar", target: "en", engine: "opus-mt-int8",
    }));
    expect(await translateWithWordTap("Hello", pair, env, wrongPair)).toBeNull();
    const badHttp = vi.fn(async () => Response.json({}));
    expect(await translateWithWordTap("Hello", pair, { ...env, WORDTAP_TRANSLATION_URL: "http://example.test" }, badHttp)).toBeNull();
    expect(await translateWithWordTap("Hello", pair, {}, badHttp)).toBeNull();
    expect(badHttp).not.toHaveBeenCalled();
    const rejected = vi.fn(async () => { throw new Error("network error"); });
    expect(await translateWithWordTap("Hello", pair, env, rejected)).toBeNull();
  });

  it("routes Vercel production to direction-specific Python functions with a derived token", async () => {
    const fetcher = vi.fn(async () => Response.json({
      translation: "مرحبا.", source: "en", target: "ar", engine: "opus-mt-int8",
    }));
    const nativeEnv = { VERCEL_ENV: "production", CRON_SECRET: "fixture-cron-secret" };
    const expectedToken = createHmac("sha256", nativeEnv.CRON_SECRET).update("wordtap-native-translation-v1").digest("hex");
    expect(await translateWithWordTap("Hello", pair, nativeEnv, fetcher)).toMatchObject({ provider: "wordtap" });
    expect(fetcher).toHaveBeenCalledWith("https://wordtap.tech/api/wordtap-en-ar", expect.objectContaining({
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${expectedToken}` },
      body: JSON.stringify({ text: "Hello.", source: "en", target: "ar" }),
    }));
    expect(fetcher.mock.calls).toHaveLength(1);
    expect(await translateWithWordTap("Hello", pair, { VERCEL_ENV: "production" }, fetcher)).toBeNull();
    expect(fetcher.mock.calls).toHaveLength(1);
  });

  it("does not mix cache keys across case, direction or model version", () => {
    expect(wordTapCacheKey("hello", pair)).toBe(JSON.stringify(["wordtap", "quality-v3", "opus-int8-v2", "en", "ar", "hello"]));
    expect(wordTapCacheKey("hello", pair, { ...env, WORDTAP_TRANSLATION_CACHE_VERSION: "opus-int8-v1" }))
      .not.toBe(JSON.stringify(["wordtap", "quality-v2", "opus-int8-v1", "en", "ar", "hello"]));
    expect(wordTapCacheKey("US", pair, env)).not.toBe(wordTapCacheKey("us", pair, env));
    expect(wordTapCacheKey("Hello", pair, env)).not.toBe(wordTapCacheKey("Hello", pair, {
      ...env, WORDTAP_TRANSLATION_CACHE_VERSION: "v2",
    }));
  });
});

