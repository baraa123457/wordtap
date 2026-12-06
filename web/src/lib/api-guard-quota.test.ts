import { describe, expect, it } from "vitest";

import { guardApiRequest, nextUtcMidnight } from "./api-guard";

function req(ip: string, origin?: string): Request {
  const headers: Record<string, string> = { "x-forwarded-for": ip };
  if (origin) headers.origin = origin;
  return new Request("https://wordtap.vercel.app/api/translate?text=hi", { headers });
}

const SAME_ORIGIN = "https://wordtap.vercel.app";

describe("nextUtcMidnight", () => {
  it("returns the next UTC day boundary", () => {
    const now = Date.UTC(2026, 0, 14, 23, 59, 30);
    expect(nextUtcMidnight(now)).toBe(Date.UTC(2026, 0, 15, 0, 0, 0));
  });

  it("rolls to the following day when called at midnight", () => {
    const midnight = Date.UTC(2026, 0, 15, 0, 0, 0);
    expect(nextUtcMidnight(midnight)).toBe(Date.UTC(2026, 0, 16, 0, 0, 0));
  });
});

describe("daily quota", () => {
  it("allows requests under both windows", () => {
    expect(guardApiRequest(req("quota-under", SAME_ORIGIN), "test-under", 2, 5)).toBeNull();
  });

  it("blocks on the per-minute window", () => {
    expect(guardApiRequest(req("quota-minute", SAME_ORIGIN), "test-minute", 1, 100)).toBeNull();
    const again = guardApiRequest(req("quota-minute", SAME_ORIGIN), "test-minute", 1, 100);
    expect(again?.status).toBe(429);
  });

  it("blocks on the daily window with its own message", async () => {
    expect(guardApiRequest(req("quota-day", SAME_ORIGIN), "test-day", 100, 1)).toBeNull();
    const blocked = guardApiRequest(req("quota-day", SAME_ORIGIN), "test-day", 100, 1);
    expect(blocked?.status).toBe(429);
    const body = await blocked!.json();
    expect(String(body.error)).toContain("Daily limit");
  });

  it("counts each route separately", () => {
    expect(guardApiRequest(req("quota-route", SAME_ORIGIN), "test-route-a", 100, 1)).toBeNull();
    expect(guardApiRequest(req("quota-route", SAME_ORIGIN), "test-route-b", 100, 1)).toBeNull();
  });

  it("still rejects foreign origins before counting", () => {
    const blocked = guardApiRequest(req("quota-origin", "https://evil.example"), "test-origin", 100, 10);
    expect(blocked?.status).toBe(403);
  });
});
