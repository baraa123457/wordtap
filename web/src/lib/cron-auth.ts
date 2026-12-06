import crypto from "crypto";

/**
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Anything else is refused,
 * including a missing secret in production, so a stranger cannot trigger the job.
 */
export function isAuthorizedCron(req: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    if (process.env.NODE_ENV === "production") return false;
    return true;
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;

  const expectedToken = `Bearer ${cronSecret}`;
  // Constant-time comparison over fixed-size hashes.
  const hashActual = crypto.createHash("sha256").update(authHeader).digest();
  const hashExpected = crypto.createHash("sha256").update(expectedToken).digest();
  return crypto.timingSafeEqual(hashActual, hashExpected);
}
