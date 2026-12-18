import { NextResponse } from "next/server";
import { desktopReleaseVersion } from "@/lib/desktop-release";

export async function GET() {
  let version: string | null = null;
  try {
    const response = await fetch("https://api.github.com/repos/baraa123457/wordtap/releases/latest", {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3500),
    });
    if (response.ok) version = desktopReleaseVersion(await response.json());
  } catch {
    // Downloads still use the latest release redirect; don't advertise an unverified version.
  }
  return NextResponse.json({ version }, {
    headers: { "Cache-Control": version ? "public, s-maxage=300, stale-while-revalidate=600" : "no-store" },
  });
}
