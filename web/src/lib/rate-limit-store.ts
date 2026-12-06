import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Cached per instance: the client is stateless, so one is enough.
let client: SupabaseClient | null = null;
let unavailable = false;

function getClient(): SupabaseClient | null {
  if (unavailable) return null;
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    // Without the service role this store cannot be used at all; stop asking.
    unavailable = true;
    return null;
  }

  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export type SharedCount = { hits: number; resetAt: number | null };

/**
 * Counts one hit for `bucket` in Postgres, shared by every serverless instance.
 *
 * This is the fallback used when Upstash Redis is not configured. One atomic
 * upsert per call, so parallel instances still agree on the count.
 *
 * Returns null when the store is unavailable or slow: callers fail open rather
 * than turning a counter outage into a site outage.
 */
export async function bumpSharedCounter(
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<SharedCount | null> {
  const supabase = getClient();
  if (!supabase) return null;

  try {
    const pending = supabase.rpc("bump_rate_limit", {
      p_bucket: bucket,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    // Generous on purpose: the first RPC on a cold instance pays for a new TLS
    // connection to Postgres (~600 ms), and a limiter that silently skips that call
    // would undercount every cold start. Losing this race drops the write.
    const result = await Promise.race([
      pending,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (!result) return null;

    const { data, error } = result as { data: unknown; error: { message: string } | null };
    if (error) return null;

    const row = (Array.isArray(data) ? data[0] : data) as
      | { hits?: number; reset_at?: string }
      | null
      | undefined;
    if (!row || typeof row.hits !== "number") return null;

    const resetAt = row.reset_at ? Date.parse(row.reset_at) : NaN;
    return { hits: row.hits, resetAt: Number.isFinite(resetAt) ? resetAt : null };
  } catch {
    return null;
  }
}

/** Test hook: forget the cached client and the "unavailable" latch. */
export function resetRateLimitStoreForTests(): void {
  client = null;
  unavailable = false;
}
