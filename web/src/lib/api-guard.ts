import { NextResponse } from "next/server";
import { bumpSharedCounter } from "./rate-limit-store";

type Bucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();
// Daily counters live in their own map so a busy minute window cannot evict them.
const dayBuckets = new Map<string, Bucket>();
const MAX_BUCKETS = 5000;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Start of the next UTC day, in ms. Daily quotas reset on a fixed boundary. */
export function nextUtcMidnight(now: number): number {
  return Math.floor(now / DAY_MS) * DAY_MS + DAY_MS;
}

/**
 * Count one hit in a fixed window. Returns null when the request is allowed, or the
 * number of seconds the caller should wait.
 */
function bump(
  map: Map<string, Bucket>,
  key: string,
  limit: number,
  now: number,
  windowMs: number,
): { retryAfter: number } | null {
  if (limit <= 0) return null;

  let bucket = map.get(key);
  if (!bucket || now >= bucket.resetAt) {
    if (map.size >= MAX_BUCKETS) {
      for (const [k, b] of map.entries()) {
        if (now >= b.resetAt) map.delete(k);
      }
      if (map.size >= MAX_BUCKETS) {
        const oldestKey = map.keys().next().value;
        if (oldestKey) map.delete(oldestKey);
      }
    }
    bucket = { count: 0, resetAt: windowMs === DAY_MS ? nextUtcMidnight(now) : now + windowMs };
    map.set(key, bucket);
  }

  bucket.count += 1;
  if (bucket.count <= limit) return null;
  return { retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
}

function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip") || "local";
}

export function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // Same-origin navigations or server-side fetches

  let origUrl: URL;
  let reqUrl: URL;
  try {
    reqUrl = new URL(req.url);
    origUrl = new URL(origin);
  } catch {
    return false;
  }

  // 1. Browser extension protocols
  if (
    origUrl.protocol === "chrome-extension:" ||
    origUrl.protocol === "moz-extension:"
  ) {
    return true;
  }

  // 2. Strict local development hostnames (strictly "localhost" or "127.0.0.1", eliminating prefix bypasses like localhost.attacker.com)
  if (origUrl.hostname === "localhost" || origUrl.hostname === "127.0.0.1") {
    return true;
  }

  if (origUrl.host === reqUrl.host) return true;

  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL;
  if (configuredOrigin) {
    try {
      if (new URL(configuredOrigin).host === origUrl.host) return true;
    } catch {
      // ignore invalid env URL
    }
  }

  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    try {
      if (new URL(`https://${vercelUrl}`).host === origUrl.host) return true;
    } catch {
      // ignore invalid vercel URL
    }
  }

  return false;
}

export function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  if (!origin) {
    return {};
  }

  if (isAllowedOrigin(req)) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
      "Access-Control-Max-Age": "86400",
    };
  }

  return {};
}

export function handleCorsPreflight(req: Request): NextResponse {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  }

  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(req),
  });
}

export function guardApiRequest(
  req: Request,
  routeKey: string,
  maxPerMinute = 60,
  perDay = 0,
): NextResponse | null {
  const cors = getCorsHeaders(req);

  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403, headers: cors });
  }

  const now = Date.now();
  const ip = getClientIp(req);

  const minute = bump(buckets, `${routeKey}:${ip}`, maxPerMinute, now, MINUTE_MS);
  if (minute) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a moment." },
      {
        status: 429,
        headers: { "Retry-After": String(minute.retryAfter), ...cors },
      },
    );
  }

  const day = bump(dayBuckets, `${routeKey}:${ip}`, perDay, now, DAY_MS);
  if (day) {
    return NextResponse.json(
      { error: "Daily limit reached for this feature. Please try again tomorrow." },
      {
        status: 429,
        headers: { "Retry-After": String(day.retryAfter), ...cors },
      },
    );
  }

  return null;
}

/**
 * Shared (cross-instance) rate limiter.
 *
 * `guardApiRequest` keeps its counters in the memory of ONE serverless instance. On Vercel many
 * instances run in parallel (and cold starts reset them), so the real limit is far higher than
 * `maxPerMinute`. This version also counts in Upstash Redis (REST API, no extra dependency), so
 * every instance shares one counter per client IP.
 *
 * - Works with Upstash (UPSTASH_REDIS_REST_URL / _TOKEN) or Vercel KV (KV_REST_API_URL / _TOKEN).
 * - Without those env vars it falls back to Postgres (`bumpSharedCounter`), so the limit is
 *   shared either way. Only with no store at all does it degrade to per-instance.
 * - Fails OPEN: if the store is slow or down, requests are allowed instead of taking the site down.
 */
function sharedStoreConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "").trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

function minuteLimited(req: Request, retryAfter: number): NextResponse {
  return NextResponse.json(
    { error: "Rate limit exceeded. Please wait a moment." },
    { status: 429, headers: { "Retry-After": String(retryAfter), ...getCorsHeaders(req) } },
  );
}

function dayLimited(req: Request, retryAfter: number): NextResponse {
  return NextResponse.json(
    { error: "Daily limit reached for this feature. Please try again tomorrow." },
    { status: 429, headers: { "Retry-After": String(retryAfter), ...getCorsHeaders(req) } },
  );
}

/**
 * Postgres fallback for the shared limiter, used only when no Redis is configured.
 * One atomic upsert per window instead of one per instance, so the limit holds
 * across cold starts and parallel lambdas.
 */
async function guardApiRequestPostgres(
  req: Request,
  routeKey: string,
  maxPerMinute: number,
  perDay: number,
): Promise<NextResponse | null> {
  const now = Date.now();
  const ip = getClientIp(req).replace(/[^A-Za-z0-9:._-]/g, "_").slice(0, 64);

  const minute = await bumpSharedCounter(`rl:${routeKey}:${ip}`, maxPerMinute, 60);
  if (!minute && perDay > 0 && process.env.NODE_ENV === "production") return NextResponse.json({ error: "Rate limit service temporarily unavailable." }, { status: 503, headers: getCorsHeaders(req) });
  if (minute && minute.hits > maxPerMinute) {
    const resetAt = minute.resetAt ?? now + 60_000;
    return minuteLimited(req, Math.max(1, Math.ceil((resetAt - now) / 1000)));
  }

  if (perDay > 0) {
    const dayWindow = Math.ceil((nextUtcMidnight(now) - now) / 1000);
    const day = await bumpSharedCounter(
      `rld:${routeKey}:${ip}:${Math.floor(now / DAY_MS)}`,
      perDay,
      dayWindow,
    );
    if (!day && process.env.NODE_ENV === "production") return NextResponse.json({ error: "Rate limit service temporarily unavailable." }, { status: 503, headers: getCorsHeaders(req) });
    if (day && day.hits > perDay) {
      return dayLimited(req, Math.max(1, dayWindow));
    }
  }

  return null;
}

export async function guardApiRequestShared(
  req: Request,
  routeKey: string,
  maxPerMinute = 60,
  perDay = 0,
): Promise<NextResponse | null> {
  // 1. Origin check + cheap per-instance counters (also protects when no store is configured).
  const local = guardApiRequest(req, routeKey, maxPerMinute, perDay);
  if (local) return local;

  const store = sharedStoreConfig();
  if (!store) {
    // No Redis: fall back to Postgres so the limit is still shared. Unit tests run
    // without credentials and keep exercising the in-memory path.
    if (process.env.NODE_ENV === "test") return null;
    return guardApiRequestPostgres(req, routeKey, maxPerMinute, perDay);
  }

  const now = Date.now();
  const windowId = Math.floor(now / 60_000);
  const ip = getClientIp(req).replace(/[^A-Za-z0-9:._-]/g, "_").slice(0, 64);
  const key = `rl:${routeKey}:${ip}:${windowId}`;
  const dayKey = `rld:${routeKey}:${ip}:${Math.floor(now / DAY_MS)}`;
  const daySeconds = Math.ceil(nextUtcMidnight(now) / 1000);

  try {
    const res = await fetch(`${store.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${store.token}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        ["INCR", key],
        ["EXPIRE", key, 90],
        ...(perDay > 0 ? [["INCR", dayKey], ["EXPIREAT", dayKey, daySeconds]] : []),
      ]),
      signal: AbortSignal.timeout(800),
      cache: "no-store",
    });
    if (!res.ok) return guardApiRequestPostgres(req, routeKey, maxPerMinute, perDay);
    const data = (await res.json()) as Array<{ result?: unknown }>;
    const count = Number(data?.[0]?.result);
    if (!Number.isFinite(count)) return guardApiRequestPostgres(req, routeKey, maxPerMinute, perDay);
    if (Number.isFinite(count) && count > maxPerMinute) {
      return minuteLimited(req, Math.max(1, 60 - Math.floor((now % 60_000) / 1000)));
    }

    if (perDay > 0) {
      const dayCount = Number(data?.[2]?.result);
      if (!Number.isFinite(dayCount)) return guardApiRequestPostgres(req, routeKey, maxPerMinute, perDay);
      if (Number.isFinite(dayCount) && dayCount > perDay) {
        return dayLimited(req, Math.max(1, Math.ceil((nextUtcMidnight(now) - now) / 1000)));
      }
    }
  } catch {
    return guardApiRequestPostgres(req, routeKey, maxPerMinute, perDay);
  }
  return null;
}
