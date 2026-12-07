import { describe, it, expect } from "vitest";
import {
  detectDeterminerIssues,
  detectTargetUsageIssues,
  buildNaturalAlternative,
  detectFragmentIssue,
  evaluateGrammarLocally,
  isPluralNoun,
} from "./grammar";

describe("Grammar & Determiner Checker", () => {
  it("detects missing articles for singular count nouns in 'i will study portion of lesson'", () => {
    const issues = detectDeterminerIssues("i will study portion of lesson", "portion", "Noun · اسم");
    expect(issues).toHaveLength(2);
    expect(issues[0]?.word).toBe("portion");
    expect(issues[0]?.isTarget).toBe(true);
    expect(issues[1]?.word).toBe("lesson");
    expect(issues[1]?.isTarget).toBe(false);
    expect(issues[1]?.precedingPreposition).toBe("of");

    const alt = buildNaturalAlternative("i will study portion of lesson", issues);
    expect(alt).toBe("I will study a portion of the lesson.");
  });

  it("evaluates 'i will study portion of lesson' with substantial penalty and clear corrections", () => {
    const result = evaluateGrammarLocally({
      sentence: "i will study portion of lesson",
      word: "portion",
      partOfSpeech: "Noun · اسم",
    });

    expect(result.hasStructuralErrors).toBe(true);
    expect(result.scorePenalty).toBeGreaterThanOrEqual(40);
    expect(result.grammarCorrections).toHaveLength(2);
    expect(result.grammarCorrections[0]).toContain('Add an article before "portion"');
    expect(result.grammarCorrections[1]).toContain('Add an article before "lesson"');
    expect(result.naturalAlternative).toBe("I will study a portion of the lesson.");
    expect(result.explanation).toContain("portion");
  });

  it("passes valid sentence with correct determiners: 'i will study a portion of the lesson'", () => {
    const issues = detectDeterminerIssues("i will study a portion of the lesson", "portion", "Noun · اسم");
    expect(issues).toHaveLength(0);

    const result = evaluateGrammarLocally({
      sentence: "i will study a portion of the lesson",
      word: "portion",
      partOfSpeech: "Noun · اسم",
    });
    expect(result.hasStructuralErrors).toBe(false);
    expect(result.scorePenalty).toBe(0);
    expect(result.grammarCorrections).toHaveLength(0);
  });

  it("permits informal phrasing and lowercase when determiners are correct: 'i wanna study a portion of the lesson'", () => {
    const issues = detectDeterminerIssues("i wanna study a portion of the lesson", "portion", "Noun");
    expect(issues).toHaveLength(0);

    const result = evaluateGrammarLocally({
      sentence: "i wanna study a portion of the lesson",
      word: "portion",
      partOfSpeech: "Noun",
    });
    expect(result.hasStructuralErrors).toBe(false);
    expect(result.scorePenalty).toBe(0);
  });

  it("does not flag uncountable mass nouns like cake in 'she gave me a portion of cake'", () => {
    const issues = detectDeterminerIssues("she gave me a portion of cake", "portion", "Noun");
    expect(issues).toHaveLength(0);
  });

  it("does not flag abstract uncountable nouns like redundancy in 'we need to eliminate data redundancy'", () => {
    const issues = detectDeterminerIssues(
      "we need to eliminate data redundancy across our systems",
      "redundancy",
      "Noun · اسم",
    );
    expect(issues).toHaveLength(0);
  });

  it("does not flag idiomatic prepositional phrases like 'by bus' and 'to school'", () => {
    const issues = detectDeterminerIssues("i will go to school by bus", "bus", "Noun");
    expect(issues).toHaveLength(0);
  });

  it("correctly identifies plural nouns and irregular plurals", () => {
    expect(isPluralNoun("lessons")).toBe(true);
    expect(isPluralNoun("portions")).toBe(true);
    expect(isPluralNoun("books")).toBe(true);
    expect(isPluralNoun("children")).toBe(true);
    expect(isPluralNoun("people")).toBe(true);
    expect(isPluralNoun("lesson")).toBe(false);
    expect(isPluralNoun("portion")).toBe(false);
    expect(isPluralNoun("class")).toBe(false);
    expect(isPluralNoun("business")).toBe(false);
    expect(isPluralNoun("progress")).toBe(false);
  });

  it("detects sentence fragments missing a main verb", () => {
    const fragment = detectFragmentIssue("a large portion of the lesson");
    expect(fragment).not.toBeNull();
    expect(fragment).toContain("missing a main verb");

    const withVerb = detectFragmentIssue("i studied a large portion of the lesson");
    expect(withVerb).toBeNull();
  });

  it("recognizes 'ur' as possessive determiner and correctly places article before adjective in 'ur business should be hierarchical structure'", () => {
    const issues = detectDeterminerIssues(
      "ur business should be hierarchical structure",
      "hierarchical",
      "Adjective · صفة",
    );
    // "business" has determiner "ur" -> no issue on business!
    // "structure" lacks a determiner -> issue on structure!
    expect(issues).toHaveLength(1);
    expect(issues[0]?.word).toBe("structure");
    expect(issues[0]?.insertionIndex).toBe(4); // index of "hierarchical"

    const alt = buildNaturalAlternative("ur business should be hierarchical structure", issues);
    expect(alt).toBe("Your business should be a hierarchical structure.");
  });

  it("accepts 'ur' without penalizing business: 'ur business is successful'", () => {
    const issues = detectDeterminerIssues("ur business is successful", "business", "Noun · اسم");
    expect(issues).toHaveLength(0);
  });
});


describe("Target word usage", () => {
  it("rejects treating a plural noun as a verb", () => {
    const result = evaluateGrammarLocally({sentence: "i hate my friends they shenanigans me", word: "Shenanigans", partOfSpeech: "Noun"});
    expect(result.hasStructuralErrors).toBe(true);
    expect(result.grammarCorrections.join(" ")).toContain("not an action verb");
    expect(detectTargetUsageIssues("I hate my friends' shenanigans", "shenanigans", "noun")).toEqual([]);
  });
  it("rejects singular determiner with plural noun and permits a word with a verb sense", () => {
    expect(detectTargetUsageIssues("This is a crucial shenanigans", "shenanigans", "noun")).not.toHaveLength(0);
    expect(detectTargetUsageIssues("We need to examine every shenanigans", "shenanigans", "noun")).not.toHaveLength(0);
    expect(detectTargetUsageIssues("They play it", "play", "noun, verb")).toEqual([]);
  });
});
