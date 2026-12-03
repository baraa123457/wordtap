/**
 * Best-effort diagnostics for unexpected sign-outs.
 *
 * The website does not sign users out on its own, so a surprise logout always means the
 * stored session was rejected or removed. Supabase only reports a generic SIGNED_OUT event,
 * so we capture the HTTP failure behind a token refresh and surface a human-readable
 * explanation on the sign-in screen. Nothing sensitive is stored: only a status code,
 * an error code (e.g. refresh_token_already_used) and a short message.
 */

export type AuthFailure = {
  at: number;
  status: number;
  code: string;
  message: string;
};

const STORAGE_KEY = "wordtap_auth_diag";
const MAX_AGE_MS = 15 * 60 * 1000;

export function recordAuthFailure(failure: {
  status: number;
  code?: string | null;
  message?: string | null;
}): void {
  if (typeof window === "undefined") return;
  try {
    const payload: AuthFailure = {
      at: Date.now(),
      status: Number(failure.status) || 0,
      code: (failure.code || "").slice(0, 80),
      message: (failure.message || "").slice(0, 240),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Diagnostics are best-effort; storage can be unavailable (private mode, quota).
  }
}

export function readRecentAuthFailure(now = Date.now()): AuthFailure | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthFailure>;
    if (typeof parsed.at !== "number" || now - parsed.at > MAX_AGE_MS) return null;
    return {
      at: parsed.at,
      status: Number(parsed.status) || 0,
      code: String(parsed.code || ""),
      message: String(parsed.message || ""),
    };
  } catch {
    return null;
  }
}

export function clearAuthFailure(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Turns a captured refresh failure into something a person can act on. */
export function describeAuthFailure(failure: AuthFailure): string {
  if (failure.code === "refresh_token_already_used") {
    return "You were signed out because this account was refreshed by another WordTap app at the same time. Signing in again fixes it.";
  }
  if (failure.code === "session_not_found" || failure.code === "session_expired") {
    return "Your session expired. Sign in again to continue.";
  }
  if (failure.status === 0) {
    return "Your session ended because WordTap could not reach the sign-in service. Sign in again to continue.";
  }
  return "You were signed out. Sign in again to continue.";
}
