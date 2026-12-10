"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { rememberDesktopAuth, clearDesktopAuth } from "@/lib/desktop-auth-intent";
import { useSearchParams } from "next/navigation";
import { Logo } from "@/components/Logo";
import { CheckIcon, WindowsIcon } from "@/components/Icons";
import { getAuthRedirectUrl, getSupabase, isSupabaseConfigured } from "@/lib/supabase";

function DesktopAuthContent() {
  const searchParams = useSearchParams();
  const port = parseInt(searchParams.get("port") || "54321", 10);
  const state = searchParams.get("state") || "";
  const [status, setStatus] = useState<"loading" | "redirecting" | "success" | "error">("loading");
  const [email, setEmail] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loopbackUrl, setLoopbackUrl] = useState<string | null>(null);
  const [authKey, setAuthKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  useEffect(() => {
    if (!Number.isInteger(port) || port < 54321 || port > 54325 || !/^[a-f0-9]{64}$/i.test(state)) {
      setStatus("error");
      setErrorMessage("Open Google sign-in from WordTap Player to start a fresh connection.");
      return;
    }
    if (!isSupabaseConfigured()) {
      setStatus("error");
      setErrorMessage("WordTap Supabase is not configured.");
      return;
    }

    const supabase = getSupabase();
    let active = true;
    let connectTimer: ReturnType<typeof setTimeout> | undefined;

    async function syncToDesktop() {
      try {
        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
        if (sessionErr) throw sessionErr;

        const session = sessionData.session;

        // If not signed in yet, initiate Google sign-in redirect
        if (!session) {
          rememberDesktopAuth(port, state);
          const callbackUrl = getAuthRedirectUrl("/auth/callback");
          const { error: signInErr } = await supabase.auth.signInWithOAuth({
            provider: "google",
            options: {
              redirectTo: callbackUrl,
              queryParams: {
                access_type: "offline",
                prompt: "consent",
              },
            },
          });
          if (signInErr) throw signInErr;
          return;
        }

        if (!active) return;
        clearDesktopAuth();
        setStatus("redirecting");
        setEmail(session.user.email || null);

        // Mint a one-time sign-in token for the desktop player. The player exchanges it for its
        // own Supabase session. Handing over the website refresh token made both clients rotate
        // the same token and invalidate each other, which surfaced as random website logouts.
        const handoffRes = await fetch("/api/auth/desktop-token", {
          method: "POST",
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const handoff = (await handoffRes.json().catch(() => ({}))) as {
          token_hash?: string;
          error?: string;
        };
        if (!active) return;
        if (!handoffRes.ok || !handoff.token_hash) {
          throw new Error(handoff.error || "Could not create a desktop sign-in link.");
        }
        const tokenHash = handoff.token_hash;

        const payload = {
          token_hash: tokenHash,
          type: "magiclink",
          email: session.user.email,
          user_id: session.user.id,
        };

        // Construct direct loopback navigation URL (leaves HTTPS to avoid Mixed Content block)
        const targetLoopback = `http://127.0.0.1:${port}/auth/callback#token_hash=${encodeURIComponent(tokenHash)}&type=magiclink&state=${encodeURIComponent(state)}&email=${encodeURIComponent(session.user.email || "")}&user_id=${encodeURIComponent(session.user.id || "")}`;
        setLoopbackUrl(targetLoopback);

        // Also prepare Base64 token payload for 1-click manual fallback
        try {
          const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
          setAuthKey(encoded);
        } catch {}

        // Top-level navigation works without private-network fetch permissions.
        // Browser Back returns to this page and leaves the manual fallback available.
        setStatus("success");
        const attemptKey = `wordtap-desktop-attempt:${state}`;
        let alreadyAttempted = false;
        try { alreadyAttempted = sessionStorage.getItem(attemptKey) === "1"; } catch {}
        if (!alreadyAttempted) {
          connectTimer = setTimeout(() => {
            if (!active) return;
            try { sessionStorage.setItem(attemptKey, "1"); } catch {}
            window.location.assign(targetLoopback);
          }, 1000);
        }
      } catch (err) {
        if (active) {
          setStatus("error");
          setErrorMessage(err instanceof Error ? err.message : "Could not complete Desktop Player sync.");
        }
      }
    }

    void syncToDesktop();

    return () => {
      active = false;
      if (connectTimer) clearTimeout(connectTimer);
    };
  }, [port, state]);

  const handleCopyKey = async () => {
    if (!authKey) return;
    try { await navigator.clipboard.writeText(authKey); } catch { return; }
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2500);
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-6">
      <Logo />
      <main className="grid flex-1 content-center pb-16">
        <div className="apple-card p-6 sm:p-8 shadow-sm grid gap-5">
          {status === "error" ? (
            <>
              <div className="w-12 h-12 rounded-2xl bg-bad-soft text-bad flex items-center justify-center font-bold text-xl">
                ✕
              </div>
              <div className="grid gap-1">
                <h1 className="text-xl sm:text-2xl font-bold text-ink">Authentication issue</h1>
                <p className="text-sm text-muted">
                  {errorMessage || "Could not link your Google account to WordTap Desktop Player."}
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-2">
                <Link href="/login" className="btn btn-primary w-full text-center">
                  Back to Sign In
                </Link>
                <Link href="/dashboard" className="btn btn-quiet w-full text-center">
                  Go to Web Dashboard
                </Link>
              </div>
            </>
          ) : status === "success" || status === "redirecting" ? (
            <>
              <div className="w-12 h-12 rounded-2xl bg-subtitle/15 text-subtitle flex items-center justify-center font-bold text-xl border border-subtitle/30">
                <CheckIcon size={24} />
              </div>
              <div className="grid gap-1.5">
                <h1 className="text-xl sm:text-2xl font-bold text-ink">Ready to connect WordTap Player</h1>
                <p className="text-sm text-muted leading-relaxed">
                  Successfully authenticated as <strong className="text-ink font-semibold">{email}</strong>.
                  Connect the player using the button below or copy the one-time sign-in key.
                </p>
              </div>

              <div className="rounded-xl bg-surface border border-line p-3 text-xs text-muted flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-subtitle shrink-0 animate-pulse" />
                <span>Redirecting to your player… Click the button below if player does not focus.</span>
              </div>

              <div className="flex flex-col gap-2.5 pt-2">
                {loopbackUrl ? (
                  <a
                    href={loopbackUrl}
                    target="_blank" rel="noopener noreferrer"
                    className="btn btn-primary w-full text-center font-bold flex items-center justify-center gap-2 min-h-11 shadow-sm"
                  >
                    <WindowsIcon size={16} />
                    <span>Open WordTap Desktop Player</span>
                  </a>
                ) : null}

                {authKey ? (
                  <button
                    type="button"
                    onClick={handleCopyKey}
                    className="btn btn-quiet w-full text-center text-xs font-semibold flex items-center justify-center gap-1.5 border border-line"
                  >
                    <span>{copiedKey ? "Sign-In Key Copied!" : "Copy Sign-In Key (Fallback)"}</span>
                  </button>
                ) : null}

                <Link href="/dashboard" className="btn btn-quiet w-full text-center font-medium text-xs text-muted hover:text-ink">
                  Go to Web Dashboard
                </Link>
              </div>
            </>
          ) : (
            <div className="grid gap-3 py-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-subtitle/20 text-subtitle flex items-center justify-center mx-auto animate-pulse">
                <WindowsIcon size={22} />
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-ink">Connecting to Google…</h1>
              <p className="text-xs sm:text-sm text-muted">
                Please wait while we establish your secure session with WordTap VLC Player.
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default function DesktopAuthPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 py-6">
          <Logo />
        </div>
      }
    >
      <DesktopAuthContent />
    </Suspense>
  );
}
