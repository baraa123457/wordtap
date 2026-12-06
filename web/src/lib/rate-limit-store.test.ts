import { afterEach, describe, expect, it, vi } from "vitest";
import { bumpSharedCounter, resetRateLimitStoreForTests } from "./rate-limit-store";

describe("shared rate-limit store", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetRateLimitStoreForTests();
  });

  it("reports unavailable instead of throwing when credentials are missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    resetRateLimitStoreForTests();

    await expect(bumpSharedCounter("rl:test:1.2.3.4", 10, 60)).resolves.toBeNull();
  });
});
