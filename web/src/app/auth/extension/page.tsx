"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Logo } from "@/components/Logo";
import { getAuthRedirectUrl, getSupabase, isSupabaseConfigured } from "@/lib/supabase";

function isValidExtensionRedirect(uri: string | null): uri is string {
  if (!uri) return false;
  try {
    const parsed = new URL(uri);
    return parsed.protocol === "https:" && parsed.hostname.endsWith(".chromiumapp.org");
  } catch {
    return false;
  }
}

function ExtensionAuthContent() {
  const searchParams = useSearchParams();
  const redirectUri = searchParams.get("redirect_uri");
  const [status, setStatus] = useState<"loading" | "redirecting" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setStatus("error");
      setErrorMessage("WordTap Supabase is not configured.");
      return;
    }

    if (!isValidExtensionRedirect(redirectUri)) {
      setStatus("error");
      setErrorMessage("Invalid extension redirect URL.");
      return;
    }

    const targetRedirect = redirectUri;
    const supabase = getSupabase();
    let active = true;

    async function syncToExtension() {
      try {
        const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
        if (sessionErr) throw sessionErr;

        const session = sessionData.session;

        if (!session) {
          const nextUrl = `/auth/extension?redirect_uri=${encodeURIComponent(targetRedirect)}`;
          const callbackUrl = getAuthRedirectUrl(`/auth/callback?next=${encodeURIComponent(nextUrl)}`);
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
        setStatus("redirecting");

        // Mint a one-time token so the extension creates its own independent Supabase session
        // without sharing or rotating the website's refresh token.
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
          throw new Error(handoff.error || "Could not create an extension sign-in link.");
        }

        const separator = targetRedirect.includes("#") ? "&" : "#";
        const callbackWithToken =
          `${targetRedirect}${separator}token_hash=${encodeURIComponent(handoff.token_hash)}` +
          `&type=magiclink&email=${encodeURIComponent(session.user.email || "")}`;

        window.location.replace(callbackWithToken);
      } catch (err) {
        if (active) {
          setStatus("error");
          setErrorMessage(err instanceof Error ? err.message : "Could not complete extension sign-in.");
        }
      }
    }

    void syncToExtension();

    return () => {
      active = false;
    };
  }, [redirectUri]);

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-md apple-card p-8 text-center">
        <div className="flex justify-center mb-6">
          <Logo />
        </div>

        {(status === "loading" || status === "redirecting") && (
          <div className="space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
              <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
            </div>
            <h1 className="text-xl font-bold text-ink">
              {status === "redirecting" ? "Connecting to WordTap Extension…" : "Signing in with Google…"}
            </h1>
            <p className="text-sm text-muted">
              This window will close automatically once your extension is connected.
            </p>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-4">
            <h1 className="text-xl font-bold text-bad-ink">Extension sign-in failed</h1>
            <p className="text-sm text-muted">{errorMessage}</p>
            <Link href="/dashboard" className="btn btn-primary w-full justify-center py-2.5">
              Go to Dashboard
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ExtensionAuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <ExtensionAuthContent />
    </Suspense>
  );
}
