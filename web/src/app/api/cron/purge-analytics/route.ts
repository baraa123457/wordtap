import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isAuthorizedCron } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";

const RETENTION_DAYS = 90;

/**
 * Weekly analytics retention job (see vercel.json).
 *
 * `purge_old_analytics` lives in Postgres and is bounded by p_days, so this call is
 * cheap and safe to repeat. pg_cron is not enabled on this project, hence Vercel Cron.
 */
export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 500 });
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.rpc("purge_old_analytics", {
    p_days: RETENTION_DAYS,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    retentionDays: RETENTION_DAYS,
    deleted: typeof data === "number" ? data : 0,
  });
}
