import { describe, it, expect } from "vitest";
import { POST } from "./route";

describe("POST /api/learn/evaluate-sentence", () => {
  it("rejects 'i will study portion of lesson' with low score and corrections", { timeout: 15000 }, async () => {
    const req = new Request("http://localhost:3000/api/learn/evaluate-sentence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        word: "Portion",
        sentence: "i will study portion of lesson",
        partOfSpeech: "Noun · اسم",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.isCorrect).toBe(false);
    expect(data.grammarScore).toBeLessThan(75);
    expect(data.grammarCorrections.length).toBeGreaterThanOrEqual(2);
    expect(data.grammarCorrections.some((c: string) => c.includes("portion"))).toBe(true);
    expect(data.grammarCorrections.some((c: string) => c.includes("lesson"))).toBe(true);
    expect(data.naturalAlternative).toBe("I will study a portion of the lesson.");
  });

  it("does not falsely certify 'i will study a portion of the lesson' without a full evaluator", { timeout: 15000 }, async () => {
    const req = new Request("http://localhost:3000/api/learn/evaluate-sentence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        word: "Portion",
        sentence: "i will study a portion of the lesson",
        partOfSpeech: "Noun · اسم",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.isCorrect).toBe(false);
    expect(data.verificationIncomplete).toBe(true);
    expect(data.passedLocalCheck).toBe(true);
    expect(data.grammarScore).toBeLessThan(100);
    expect(data.grammarCorrections).toHaveLength(0);
  });

  it("does not falsely certify informal 'i wanna study a portion of the lesson' without a full evaluator", { timeout: 15000 }, async () => {
    const req = new Request("http://localhost:3000/api/learn/evaluate-sentence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        word: "Portion",
        sentence: "i wanna study a portion of the lesson",
        partOfSpeech: "Noun · اسم",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.isCorrect).toBe(false);
    expect(data.verificationIncomplete).toBe(true);
    expect(data.passedLocalCheck).toBe(true);
    expect(data.grammarScore).toBeLessThan(100);
    expect(data.grammarCorrections).toHaveLength(0);
  });

  it("does not falsely certify 'I accumulated a lot of English vocabulary last Thursday' without a full evaluator", { timeout: 15000 }, async () => {
    const req = new Request("http://localhost:3000/api/learn/evaluate-sentence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        word: "accumulated",
        sentence: "I accumulated a lot of English vocabulary last Thursday",
        partOfSpeech: "Verb · فعل",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.isCorrect).toBe(false);
    expect(data.verificationIncomplete).toBe(true);
    expect(data.passedLocalCheck).toBe(true);
    expect(data.grammarScore).toBeLessThan(100);
    expect(data.grammarCorrections).toHaveLength(0);
  });
  it("rejects noun used as a verb", async () => {
    const res = await POST(new Request("http://localhost:3000/api/learn/evaluate-sentence", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({word: "Shenanigans", sentence: "i hate my friends they shenanigans me", partOfSpeech: "Noun"}),
    }));
    const data = await res.json();
    expect(data.isCorrect).toBe(false);
    expect(data.usageCorrect).toBe(false);
    expect(data.grammarCorrections.some((c: string) => c.includes("noun"))).toBe(true);
  });
  it("detects subject agreement without external services", async () => {
    const res = await POST(new Request("http://localhost/api/learn/evaluate-sentence", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word: "play", partOfSpeech: "verb", sentence: "he play football every day" }),
    }));
    const data = await res.json();
    expect(data.passedLocalCheck).toBe(false);
    expect(data.grammarCorrections.join(" ")).toContain("simple present");
  });
  it("corrects fused result clauses", async () => {
    const res = await POST(new Request("http://localhost/api/learn/evaluate-sentence", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word: "conservative", partOfSpeech: "adjective", sentence: "my friend is a conservative man that’s why i like him" }),
    }));
    const data = await res.json();
    expect(data.isCorrect).toBe(false);
    expect(data.naturalAlternative).toBe("My friend is a conservative man. That's why I like him.");
    expect(data.grammarCorrections.length).toBeGreaterThan(0);
  });
  it("returns sentence-specific roles for both accumulated examples", async () => {
    for (const [sentence, role] of [
      ["I want to finish all my accumulated work", "Adjective · Past participle"],
      ["I accumulated a lot of knowledge over the years", "Verb · Past simple"],
    ]) {
      const res = await POST(new Request("http://localhost/api/learn/evaluate-sentence", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word: "accumulated", sentence, partOfSpeech: "verb" }),
      }));
      const data = await res.json();
      expect(data.passedLocalCheck).toBe(true);
      expect(data.contextualRole.label).toBe(role);
      expect(data.verificationIncomplete).toBe(true);
    }
  });
});

it("flags cermony and supplies a corrected sentence for the red/green diff", async () => {
  const res = await POST(new Request("http://localhost/api/learn/evaluate-sentence", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ word: "inappropriate", partOfSpeech: "adjective", sentence: "the shirt and shoes are inappropriate for this cermony to be honest" }),
  }));
  const data = await res.json();
  expect(data.passedLocalCheck).toBe(false);
  expect(data.grammarCorrections).toContain('Spelling: try "ceremony" instead of "cermony".');
  expect(data.naturalAlternative).toContain("this ceremony");
});
