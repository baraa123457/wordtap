import { describe, expect, it } from "vitest";
import { getDonationUrl } from "./donation";

describe("donation link", () => {
  it("accepts a configured HTTPS payment page", () => {
    expect(getDonationUrl(" https://example.com/support ")).toBe("https://example.com/support");
  });
  it("does not expose missing, insecure or invalid payment destinations", () => {
    for (const value of [undefined, "", "http://example.com", "javascript:alert(1)", "https://user:pass@example.com", "not a URL"]) {
      expect(getDonationUrl(value)).toBeNull();
    }
  });
});
