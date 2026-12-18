import type { Word } from "./schemas";

/**
 * Shared, client-side cache for the signed-in user's word list.
 *
 * Eight pages call fetchWords() on mount, and each call re-reads the whole table.
 * This layer collapses those into one read: concurrent callers share the in-flight
 * promise, and later mounts reuse the snapshot until it goes stale (30 s).
 *
 * Browser-only on purpose. On the server the module scope is shared by every
 * request, so caching there would hand one user's words to another.
 */

const TTL_MS = 30_000;

let snapshot: { words: Word[]; at: number } | null = null;
let inflight: Promise<Word[]> | null = null;
let owner: string | null | undefined;

function isClient(): boolean {
  return typeof window !== "undefined";
}

/** Authentication changes must invalidate both the snapshot and any in-flight read.
 * Token refresh for the same account does not invalidate the cache.
 */
export function setWordsCacheOwner(userId: string | null): void {
  if (!isClient() || owner === userId) return;
  owner = userId;
  invalidateWords();
}

/** Fresh snapshot, or null when there is none (or it has gone stale). */
export function peekWords(): Word[] | null {
  if (!isClient() || !snapshot) return null;
  if (Date.now() - snapshot.at > TTL_MS) {
    snapshot = null;
    return null;
  }
  return snapshot.words;
}

/**
 * Returns the word list, running `loader` at most once per stale window.
 * A rejected load is not cached, so the next caller retries.
 */
export function loadWords(loader: () => Promise<Word[]>): Promise<Word[]> {
  if (!isClient()) return loader();

  const cached = peekWords();
  // Hand out a copy: one page sorting its list in place must not reorder the snapshot.
  if (cached) return Promise.resolve([...cached]);
  if (inflight) return inflight;

  const request = loader()
    .then((words) => {
      if (inflight === request) snapshot = { words, at: Date.now() };
      return [...words];
    })
    .finally(() => {
      if (inflight === request) inflight = null;
    });
  inflight = request;
  return request;
}

/**
 * Applies a local edit to the cached list without a refetch. Keeps the original
 * timestamp, so patching never extends how long the snapshot stays fresh.
 */
export function patchWords(update: (words: Word[]) => Word[]): void {
  if (!isClient()) return;
  inflight = null;
  if (!snapshot) return;
  snapshot = { words: update(snapshot.words), at: snapshot.at };
}

/** Drops the snapshot so the next mount reads the table again. */
export function invalidateWords(): void {
  if (!isClient()) return;
  snapshot = null;
  inflight = null;
}

/** Test hook. */
export function resetWordsCacheForTests(): void {
  owner = undefined;
  snapshot = null;
  inflight = null;
}
