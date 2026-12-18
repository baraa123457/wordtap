import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { preferWordTap, translateWithWordTap, wordTapCacheKey, wordTapPair } from "./wordtap-translator";

const env = {
  WORDTAP_TRANSLATION_URL: "https://translate.example.test",
  WORDTAP_TRANSLATION_TOKEN: "test-token-not-a-production-secret-1234",
  WORDTAP_TRANSLATION_MODE: "prefer-phrases",
};
const pair = { source: "en", target: "ar" } as const;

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
    expect(preferWordTap("I am ready", "en", "ar", "google", "", "", env)).toBe(true);
    expect(preferWordTap("ready", "en", "ar", "google", "", "", env)).toBe(false);
    expect(preferWordTap("I am ready", "en", "ar", "google", "", "", {})).toBe(false);
    expect(preferWordTap("I am ready", "en", "ar", "google", "A longer context", "", env)).toBe(false);
    expect(preferWordTap("I am ready", "en", "ar", "google", "", "personal", env)).toBe(false);
    expect(preferWordTap("I am ready", "en", "ar", "udictionary", "", "", env)).toBe(false);
  });

  it("calls the private service with a server-only token", async () => {
    const fetcher = vi.fn(async () => Response.json({
      translation: "مرحبا", source: "en", target: "ar", engine: "opus-mt-int8",
    }));
    const response = await translateWithWordTap("Hello", pair, env, fetcher);
    expect(response?.provider).toBe("wordtap");
    expect(response?.translation).toBe("مرحبا");
    expect(fetcher).toHaveBeenCalledWith("https://translate.example.test/translate", expect.objectContaining({
      method: "POST", redirect: "error", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.WORDTAP_TRANSLATION_TOKEN}` },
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
      translation: "مرحبا", source: "en", target: "ar", engine: "opus-mt-int8",
    }));
    const nativeEnv = { VERCEL_ENV: "production", CRON_SECRET: "fixture-cron-secret" };
    const expectedToken = createHmac("sha256", nativeEnv.CRON_SECRET).update("wordtap-native-translation-v1").digest("hex");
    expect(await translateWithWordTap("Hello", pair, nativeEnv, fetcher)).toMatchObject({ provider: "wordtap" });
    expect(fetcher).toHaveBeenCalledWith("https://wordtap.tech/api/wordtap-en-ar", expect.objectContaining({
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${expectedToken}` },
    }));
    expect(fetcher.mock.calls).toHaveLength(1);
    expect(await translateWithWordTap("Hello", pair, { VERCEL_ENV: "production" }, fetcher)).toBeNull();
    expect(fetcher.mock.calls).toHaveLength(1);
  });

  it("does not mix cache keys across case, direction or model version", () => {
    expect(wordTapCacheKey("US", pair, env)).not.toBe(wordTapCacheKey("us", pair, env));
    expect(wordTapCacheKey("Hello", pair, env)).not.toBe(wordTapCacheKey("Hello", pair, {
      ...env, WORDTAP_TRANSLATION_CACHE_VERSION: "v2",
    }));
  });
});
