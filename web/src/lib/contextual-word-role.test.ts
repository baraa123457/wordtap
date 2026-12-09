import { detectFragmentIssue, detectTargetUsageIssues } from "./grammar";
import { describe, expect, it } from "vitest";
import { inferContextualWordRole, localSentenceExamples } from "./contextual-word-role";

describe("contextual target word role", () => {
  it("recognizes a participial adjective in a noun phrase", () => {
    expect(inferContextualWordRole("I want to finish all my accumulated work", "accumulated", "verb")?.label).toBe("Adjective · Past participle");
  });
  it("recognizes the past simple and perfect tense separately", () => {
    expect(inferContextualWordRole("I accumulated a lot of knowledge over the years", "accumulated", "verb")?.label).toBe("Verb · Past simple");
    expect(inferContextualWordRole("I have accumulated knowledge", "accumulated", "verb")?.label).toBe("Verb · Past participle");
  });
  it("does not assume a role from the target alone", () => {
    expect(inferContextualWordRole("accumulated", "accumulated", "verb")).toBeNull();
    expect(inferContextualWordRole("I accumulated knowledge", "accumulated", "noun")).toBeNull();
  });
  it.each(["resiliency", "resilience"])("provides three valid noun examples for %s", (word) => {
    const examples = localSentenceExamples(word);
    expect(examples).toHaveLength(3);
    for (const sentence of examples) {
      expect(sentence.toLowerCase()).toContain(word);
      expect(detectFragmentIssue(sentence, word, "noun")).toBeFalsy();
      expect(detectTargetUsageIssues(sentence, word, "noun")).toEqual([]);
    }
  });
  it("provides three complete local examples for the reported word", () => {
    expect(localSentenceExamples("Accumulated")).toHaveLength(3);
  });
});
