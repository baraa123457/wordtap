import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getCorsHeaders, guardApiRequestShared, handleCorsPreflight } from "@/lib/api-guard";

function supabaseEnv() {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "") || "",
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "",
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "",
  };
}

export async function OPTIONS(req: Request) {
  return handleCorsPreflight(req);
}

/**
 * Mints a one-time magic-link token for the requesting user so the desktop player can create
 * its OWN Supabase session. The player must never receive the website refresh token: two
 * clients sharing one refresh token invalidate each other on rotation and sign the web out.
 */
export async function POST(req: Request) {
  const blocked = await guardApiRequestShared(req, "desktop-token", 10);
  if (blocked) return blocked;

  const noStore = { "Cache-Control": "no-store", Pragma: "no-cache" };
  const corsHeaders = getCorsHeaders(req);
  const headers = { ...corsHeaders, ...noStore };

  const { url, anonKey, serviceKey } = supabaseEnv();
  if (!url || !anonKey || !serviceKey) {
    return NextResponse.json(
      { error: "Desktop sign-in is not configured on this server." },
      { status: 503, headers },
    );
  }

  const authHeader = req.headers.get("authorization") || "";
  const accessToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  if (!accessToken) {
    return NextResponse.json({ error: "Sign in to WordTap first." }, { status: 401, headers });
  }

  let user: { id?: string; email?: string } | null = null;
  try {
    const userRes = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (userRes.ok) user = (await userRes.json()) as { id?: string; email?: string };
  } catch {
    user = null;
  }

  if (!user?.email) {
    return NextResponse.json(
      { error: "Your session expired. Sign in to WordTap again." },
      { status: 401, headers },
    );
  }

  try {
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: user.email,
    });
    const tokenHash = data?.properties?.hashed_token;
    if (error || !tokenHash) {
      return NextResponse.json(
        { error: "Could not create a desktop sign-in link. Try again." },
        { status: 500, headers },
      );
    }
    return NextResponse.json(
      { token_hash: tokenHash, type: "magiclink", email: user.email, user_id: user.id || "" },
      { headers },
    );
  } catch {
    return NextResponse.json(
      { error: "Could not create a desktop sign-in link. Try again." },
      { status: 500, headers },
    );
  }
}
