import { afterEach, describe, expect, it, vi } from "vitest";
import { isAuthorizedCron } from "./cron-auth";

function req(headers: Record<string, string> = {}): Request {
  return new Request("https://wordtap.tech/api/cron/purge-analytics", { headers });
}

describe("cron authorization", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts the bearer token Vercel sends", () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    vi.stubEnv("NODE_ENV", "production");
    expect(isAuthorizedCron(req({ authorization: "Bearer s3cret-value" }))).toBe(true);
  });

  it("rejects a wrong or missing token", () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    vi.stubEnv("NODE_ENV", "production");
    expect(isAuthorizedCron(req({ authorization: "Bearer nope" }))).toBe(false);
    expect(isAuthorizedCron(req())).toBe(false);
    expect(isAuthorizedCron(req({ authorization: "s3cret-value" }))).toBe(false);
  });

  it("fails closed in production when no secret is configured", () => {
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(isAuthorizedCron(req({ authorization: "Bearer anything" }))).toBe(false);
  });
});
