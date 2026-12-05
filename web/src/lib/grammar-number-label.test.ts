import { describe, it, expect } from "vitest";
import { isNumberLabelFalsePositive } from "./grammar";

function span(sentence: string, text: string) {
  const offset = sentence.indexOf(text);
  return { offset, length: text.length };
}

describe("isNumberLabelFalsePositive (LanguageTool CD_NN)", () => {
  it("ignores the plural suggestion for 'vitamin b 12 deficiency'", () => {
    const s = "I think I have a vitamin b 12 deficiency.";
    // LanguageTool may flag just the noun or the number + noun
    for (const flagged of ["deficiency", "12 deficiency"]) {
      const { offset, length } = span(s, flagged);
      expect(isNumberLabelFalsePositive(s, offset, length, "CD_NN")).toBe(true);
    }
  });

  it("ignores product/version names like 'Windows 10 update'", () => {
    const s = "The Windows 10 update failed.";
    const { offset, length } = span(s, "10 update");
    expect(isNumberLabelFalsePositive(s, offset, length, "CD_NN")).toBe(true);
  });

  it("keeps real quantity errors ('I have 3 deficiency')", () => {
    const s = "I have 3 deficiency.";
    for (const flagged of ["deficiency", "3 deficiency"]) {
      const { offset, length } = span(s, flagged);
      expect(isNumberLabelFalsePositive(s, offset, length, "CD_NN")).toBe(false);
    }
  });

  it("keeps errors when the number starts the phrase", () => {
    const s = "5 deficiency were found.";
    const { offset, length } = span(s, "5 deficiency");
    expect(isNumberLabelFalsePositive(s, offset, length, "CD_NN")).toBe(false);
  });

  it("never touches other LanguageTool rules", () => {
    const s = "I think I have a vitamin b 12 deficiency.";
    const { offset, length } = span(s, "deficiency");
    expect(isNumberLabelFalsePositive(s, offset, length, "SOME_OTHER_RULE")).toBe(false);
  });
});
