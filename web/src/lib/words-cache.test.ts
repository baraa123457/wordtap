import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  invalidateWords,
  loadWords,
  patchWords,
  peekWords,
  resetWordsCacheForTests,
  setWordsCacheOwner,
} from "./words-cache";
import type { Word } from "./schemas";

function word(id: string, text = id): Word {
  return {
    id,
    text,
    translation: `${text}-ar`,
    src_lang: "en",
    target_lang: "ar",
    box: 1,
    next_review: "2026-01-01",
    created_at: "2026-01-01T00:00:00Z",
    times_seen: 0,
    correct_count: 0,
    wrong_count: 0,
  } as unknown as Word;
}

describe("words-cache", () => {
  beforeEach(() => {
    // The cache is browser-only; give the module a window so it engages.
    vi.stubGlobal("window", {});
    resetWordsCacheForTests();
  });

  afterEach(() => {
    resetWordsCacheForTests();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("shares one in-flight load between concurrent callers", async () => {
    const loader = vi.fn(async () => {
      await Promise.resolve();
      return [word("a")];
    });

    const [first, second] = await Promise.all([loadWords(loader), loadWords(loader)]);

    expect(loader).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(first).toHaveLength(1);
  });

  it("keeps a superseded read from replacing the refreshed snapshot", async () => {
    const old = Promise.withResolvers<Word[]>();
    const pending = loadWords(() => old.promise);
    invalidateWords();
    await loadWords(async () => [word("new")]);
    old.resolve([word("old")]);
    await pending;
    expect(peekWords()?.[0].id).toBe("new");
  });

  it("serves later mounts from the snapshot until it goes stale", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    const loader = vi.fn(async () => [word("a")]);
    await loadWords(loader);

    vi.setSystemTime(new Date("2026-01-01T00:00:20Z"));
    await loadWords(loader);
    expect(loader).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-01-01T00:01:00Z"));
    await loadWords(loader);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("does not cache a failed load", async () => {
    const failing = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(loadWords(failing)).rejects.toThrow("boom");

    const ok = vi.fn(async () => [word("a")]);
    await expect(loadWords(ok)).resolves.toHaveLength(1);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it("patches the snapshot in place and keeps its age", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    await loadWords(async () => [word("a"), word("b")]);

    vi.setSystemTime(new Date("2026-01-01T00:00:20Z"));
    patchWords((words) => words.filter((row) => row.id !== "a"));
    expect(peekWords()?.map((row) => row.id)).toEqual(["b"]);

    // Patching must not extend freshness: still stale 30 s after the read.
    vi.setSystemTime(new Date("2026-01-01T00:00:31Z"));
    expect(peekWords()).toBeNull();
  });

  it("invalidates on demand", async () => {
    await loadWords(async () => [word("a")]);
    expect(peekWords()).toHaveLength(1);

    invalidateWords();
    expect(peekWords()).toBeNull();
  });

  it("isolates accounts and rejects a superseded account's cache write", async () => {
    setWordsCacheOwner("alice");
    await loadWords(async () => [word("alice-word")]);
    setWordsCacheOwner("alice");
    expect(peekWords()?.[0].id).toBe("alice-word");

    invalidateWords();
    const old = Promise.withResolvers<Word[]>();
    const pending = loadWords(() => old.promise);
    setWordsCacheOwner(null);
    expect(peekWords()).toBeNull();

    setWordsCacheOwner("bob");
    await loadWords(async () => [word("bob-word")]);
    old.resolve([word("alice-word")]);
    await pending;
    expect(peekWords()?.[0].id).toBe("bob-word");
  });

  it("never caches on the server, where the module scope is shared by users", async () => {
    vi.unstubAllGlobals();
    resetWordsCacheForTests();

    const loader = vi.fn(async () => [word("a")]);
    await loadWords(loader);
    await loadWords(loader);

    expect(loader).toHaveBeenCalledTimes(2);
    expect(peekWords()).toBeNull();
  });
});
