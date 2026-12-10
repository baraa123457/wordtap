import { createHash } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * L2 translation cache, shared by every instance and every user.
 *
 * Uses the service role key because the table has RLS with no policies: only the
 * server may read or write it. Every call degrades to a miss if the table has not
 * been created yet or the database is slow, so the API never depends on it.
 */

const TIMEOUT_MS = 900;
const TTL_DAYS = 365;

let client: SupabaseClient | null = null;
// Set when the table itself is missing, so every request stops paying for a failed
// lookup before migration 023 has been applied.
let tableMissing = false;

function looksMissing(message: string | undefined): boolean {
  return /does not exist|schema cache|relation .* not found|not find the table/i.test(message || "");
}

// The key is a hash, so no personal text is stored at rest in this table.
function dbKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

function getClient(): SupabaseClient | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) return null;
  if (!client) {
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

/** Never let the cache add more than TIMEOUT_MS to a request. */
function withTimeout<T>(work: PromiseLike<T>): Promise<T> {
  return Promise.race([
    Promise.resolve(work),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("translation cache timeout")), TIMEOUT_MS),
    ),
  ]);
}

/** An entry is usable until its expiry; anything else is treated as absent. */
export function isFresh(expiresAt: string | null | undefined, now = Date.now()): boolean {
  if (!expiresAt) return false;
  const at = new Date(expiresAt).getTime();
  return Number.isFinite(at) && at > now;
}

export async function readCachedTranslation(key: string, allowStale = false): Promise<unknown | null> {
  const db = getClient();
  if (!db || tableMissing) return null;
  try {
    const { data, error } = await withTimeout(
      db
        .from("translation_cache")
        .select("payload,expires_at")
        .eq("cache_key", dbKey(key))
        .maybeSingle(),
    );
    if (error) {
      if (looksMissing(error.message)) tableMissing = true;
      return null;
    }
    if (!data) return null;
    if (!allowStale && !isFresh(data.expires_at as string)) return null;
    return data.payload ?? null;
  } catch {
    return null;
  }
}

export async function writeCachedTranslation(key: string, payload: unknown): Promise<void> {
  const db = getClient();
  if (!db || tableMissing) return;
  try {
    const { error } = await withTimeout<{ error: { message: string } | null }>(
      db.from("translation_cache").upsert(
        {
          cache_key: dbKey(key),
          payload,
          expires_at: new Date(Date.now() + TTL_DAYS * 24 * 60 * 60 * 1000).toISOString(),
        },
        { onConflict: "cache_key" },
      ),
    );
    if (error && looksMissing(error.message)) tableMissing = true;
  } catch (error) {
    // Caching is an optimisation: never fail a translation because of it.
    if (looksMissing(error instanceof Error ? error.message : "")) tableMissing = true;
  }
}
