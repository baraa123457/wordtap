import { describe, expect, it, vi } from "vitest";

import { isFresh, readCachedTranslation, writeCachedTranslation } from "./translation-store";

describe("isFresh", () => {
  it("accepts an entry before its expiry", () => {
    const now = Date.UTC(2026, 0, 1);
    expect(isFresh(new Date(now + 60_000).toISOString(), now)).toBe(true);
  });

  it("rejects expired and malformed entries", () => {
    const now = Date.UTC(2026, 0, 1);
    expect(isFresh(new Date(now - 1).toISOString(), now)).toBe(false);
    expect(isFresh("", now)).toBe(false);
    expect(isFresh(null, now)).toBe(false);
    expect(isFresh("not-a-date", now)).toBe(false);
  });
});

describe("cache degradation", () => {
  it("treats a missing configuration as a miss instead of throwing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");

    await expect(readCachedTranslation("some-key")).resolves.toBeNull();
    await expect(writeCachedTranslation("some-key", { translation: "x" })).resolves.toBeUndefined();

    vi.unstubAllEnvs();
  });
});
