import { describe, expect, it } from "vitest";
import { resolveEnglishVerbConjugation } from "./verb-lookup";

describe("resolveEnglishVerbConjugation", () => {
  it("resolves a common participle without external lookups, even with adjective-only evidence", async () => {
    const checked: string[] = [];
    const result = await resolveEnglishVerbConjugation("convinced", {
      hasVerbEvidence: false, hasParticipialEvidence: true,
    }, async base => { checked.push(base); return false; });
    expect(result?.base).toBe("convince");
    expect(checked).toEqual([]);
  });

  it("checks candidate lemmas for an uncommon word", async () => {
    const checked: string[] = [];
    const result = await resolveEnglishVerbConjugation("recontextualized", {
      hasVerbEvidence: true,
    }, async base => { checked.push(base); return base === "recontextualize"; });
    expect(result).toMatchObject({
      base: "recontextualize", past: "recontextualized", presentParticiple: "recontextualizing",
      thirdPerson: "recontextualizes",
    });
    expect(checked.length).toBeLessThanOrEqual(4);
  });

  it("leaves uncertain words without a conjugation instead of showing made-up stems", async () => {
    expect(await resolveEnglishVerbConjugation("recontextualized", { hasVerbEvidence: true },
      async () => false)).toBeNull();
    expect(await resolveEnglishVerbConjugation("headphones", { hasVerbEvidence: false },
      async () => true)).toBeNull();
    expect(await resolveEnglishVerbConjugation("recontextualized", { hasVerbEvidence: true },
      async () => true)).toBeNull();
  });
});
