import { describe, expect, it } from "vitest";
import { byMostMissed, isDrillWord } from "./drill";

describe("isDrillWord", () => {
  it("keeps words that were missed at least once", () => {
    expect(isDrillWord({ wrong_count: 1 })).toBe(true);
    expect(isDrillWord({ wrong_count: 3 })).toBe(true);
  });

  it("leaves clean or unmeasured words out", () => {
    expect(isDrillWord({ wrong_count: 0 })).toBe(false);
    expect(isDrillWord({ wrong_count: null })).toBe(false);
    expect(isDrillWord({})).toBe(false);
  });
});

describe("byMostMissed", () => {
  it("puts the worst words first", () => {
    const words = [{ wrong_count: 1 }, { wrong_count: null }, { wrong_count: 3 }];
    expect(words.sort(byMostMissed).map((w) => w.wrong_count)).toEqual([3, 1, null]);
  });
});
