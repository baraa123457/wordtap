import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { recordAuthFailure } from "./auth-diagnostics";

let client: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

/**
 * Resolves the active web origin (preferring browser `window.location.origin` over env config)
 * so Supabase email confirmation and password reset links return to the current host instead of localhost.
 */
export function getSiteUrl(): string | null {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return null;
}

/** Builds a full callback URL on the active origin for Supabase auth email redirects. */
export function getAuthRedirectUrl(path = "/auth/callback"): string | undefined {
  const origin = getSiteUrl();
  if (!origin) return undefined;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${origin}${normalizedPath}`;
}

/** Guards post-auth navigation targets against external/protocol-relative open redirects. */
export function sanitizeNextPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next) return fallback;
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  if ([...trimmed].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 || char === "\\")) return fallback;
  // URL parsing strips embedded tabs/newlines. A seemingly relative path can
  // otherwise become protocol-relative when the browser navigates to it.
  try {
    const origin = "https://wordtap.invalid";
    if (new URL(trimmed, origin).origin !== origin) return fallback;
  } catch {
    return fallback;
  }
  return trimmed;
}

/**
 * Wraps fetch so a failed refresh-token request leaves behind the reason. Supabase hides it
 * by only emitting SIGNED_OUT, which is why unexpected logouts were previously unexplainable.
 */
function authAwareFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, init).then((response) => {
    try {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (
        !response.ok &&
        url.includes("/auth/v1/token") &&
        url.includes("grant_type=refresh_token")
      ) {
        const record = (body: { error_code?: string; error?: string; msg?: string; error_description?: string } | null) =>
          recordAuthFailure({
            status: response.status,
            code: body?.error_code || body?.error,
            message: body?.msg || body?.error_description,
          });
        response
          .clone()
          .json()
          .then((body) => record(body as Parameters<typeof record>[0]))
          .catch(() => record(null));
      }
    } catch {
      // Never let diagnostics break an auth request.
    }
    return response;
  });
}

/** Lazily creates the browser client so pages can still be prerendered without env vars. */
export function getSupabase(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.",
    );
  }
  client = createClient(url, key, {
    auth: {
      detectSessionInUrl: true,
      persistSession: true,
      autoRefreshToken: true,
    },
    global: { fetch: authAwareFetch },
  });
  return client;
}
