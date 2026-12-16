/**
 * In-process LRU cache for translation responses.
 *
 * Every `/api/translate` call used to hit Google and, when that missed, Gemini —
 * the same word translated again for every learner. Serverless instances live for
 * minutes, so a small per-instance map removes most of the repeat cost, and the
 * `Cache-Control` header below lets the CDN answer across instances as well.
 */

export type CacheKeyParts = {
  text: string;
  src: string;
  target: string;
  provider: string;
  forceExact: boolean;
  context: string;
};

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Stable key: whitespace/case differences must not cause a second paid lookup. */
export function cacheKeyOf(parts: CacheKeyParts): string {
  // Invalidate old verb metadata only for potentially English single words.
  // Preserve unrelated cached translations and avoid a global cold-cache spike.
  const source = normalize(parts.src).split("-")[0];
  const verbMetadataVersion = (source === "en" || source === "auto") &&
    /^[a-z]{2,30}$/i.test(parts.text.trim()) ? "v4" : "v3";
  return [
    verbMetadataVersion,
    normalize(parts.provider),
    normalize(parts.src),
    normalize(parts.target),
    parts.forceExact ? "exact" : "loose",
    normalize(parts.text),
    normalize(parts.context),
  ].join("\u0001");
}

export const TRANSLATION_CACHE_HEADERS =
  "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800";

type Entry = { at: number; body: unknown };

export class TranslationCache {
  private readonly map = new Map<string, Entry>();

  constructor(
    private readonly max = 800,
    private readonly ttlMs = 24 * 60 * 60 * 1000,
  ) {}

  get(key: string, now = Date.now()): unknown | null {
    const hit = this.map.get(key);
    if (!hit) return null;
    if (hit.at + this.ttlMs <= now) {
      this.map.delete(key);
      return null;
    }
    // Re-insert so the map stays ordered by recency (Map keeps insertion order).
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.body;
  }

  set(key: string, body: unknown, now = Date.now()): void {
    if (this.map.size >= this.max && !this.map.has(key)) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    this.map.set(key, { at: now, body });
  }

  get size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }
}

export const translationCache = new TranslationCache();
