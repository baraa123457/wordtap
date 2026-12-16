import { describe, expect, it } from "vitest";
import { getVerbConjugation } from "./verbs";

describe("getVerbConjugation", () => {
  it("detects 'left' as past and past participle of 'leave'", () => {
    const res = getVerbConjugation("left");
    expect(res).not.toBeNull();
    expect(res?.base).toBe("leave");
    expect(res?.past).toBe("left");
    expect(res?.pastParticiple).toBe("left");
    expect(res?.presentParticiple).toBe("leaving");
    expect(res?.thirdPerson).toBe("leaves");
    expect(res?.currentTenses).toContain("past");
    expect(res?.currentTenses).toContain("past_participle");
    expect(res?.isIrregular).toBe(true);
  });

  it("detects 'went' as past tense of 'go'", () => {
    const res = getVerbConjugation("went");
    expect(res).not.toBeNull();
    expect(res?.base).toBe("go");
    expect(res?.past).toBe("went");
    expect(res?.pastParticiple).toBe("gone");
    expect(res?.currentTenses).toEqual(["past"]);
  });

  it("detects 'broken' as past participle of 'break'", () => {
    const res = getVerbConjugation("broken");
    expect(res).not.toBeNull();
    expect(res?.base).toBe("break");
    expect(res?.past).toBe("broke");
    expect(res?.pastParticiple).toBe("broken");
    expect(res?.currentTenses).toContain("past_participle");
  });

  it("detects base form 'leave'", () => {
    const res = getVerbConjugation("leave");
    expect(res).not.toBeNull();
    expect(res?.base).toBe("leave");
    expect(res?.past).toBe("left");
    expect(res?.currentTenses).toContain("base");
  });

  it("conjugates a dictionary-confirmed regular base verb", () => {
    expect(getVerbConjugation("migrate", "migrate")).toMatchObject({
      base: "migrate", past: "migrated", pastParticiple: "migrated",
      presentParticiple: "migrating", thirdPerson: "migrates", currentTenses: ["base"],
    });
    expect(getVerbConjugation("study", "study")?.past).toBe("studied");
    expect(getVerbConjugation("process", "process")?.thirdPerson).toBe("processes");
    expect(getVerbConjugation("computer")).toBeNull();
  });

  it("detects regular verb past tense like 'played'", () => {
    const res = getVerbConjugation("played");
    expect(res).not.toBeNull();
    expect(res?.base).toBe("play");
    expect(res?.past).toBe("played");
    expect(res?.currentTenses).toContain("past");
  });

  it("detects continuous participle like 'leaving'", () => {
    const res = getVerbConjugation("leaving");
    expect(res).not.toBeNull();
    expect(res?.base).toBe("leave");
    expect(res?.currentTenses).toContain("present_participle");
  });
});

describe("verified regular verb forms", () => {
  it.each(["convince", "convinced", "convincing", "convinces"])(
    "finds the real lemma and all forms of %s",
    (word) => {
      expect(getVerbConjugation(word)).toMatchObject({
        base: "convince", past: "convinced", pastParticiple: "convinced",
        presentParticiple: "convincing", thirdPerson: "convinces",
      });
    },
  );

  it("repairs stale or invalid provider headword hints", () => {
    expect(getVerbConjugation("convinced", "convinc")?.base).toBe("convince");
    expect(getVerbConjugation("convinced", "convinced")?.currentTenses).toEqual(["past", "past_participle"]);
    expect(getVerbConjugation("computer", "walk")).toBeNull();
  });

  it.each([
    ["accumulated", "accumulate", "accumulated", "accumulating", "accumulates"],
    ["smiling", "smile", "smiled", "smiling", "smiles"],
    ["opened", "open", "opened", "opening", "opens"],
    ["visiting", "visit", "visited", "visiting", "visits"],
    ["stopped", "stop", "stopped", "stopping", "stops"],
    ["admitted", "admit", "admitted", "admitting", "admits"],
    ["panicked", "panic", "panicked", "panicking", "panics"],
    ["quizzes", "quiz", "quizzed", "quizzing", "quizzes"],
    ["studied", "study", "studied", "studying", "studies"],
    ["convinces", "convince", "convinced", "convincing", "convinces"],
    ["believed", "believe", "believed", "believing", "believes"],
    ["negotiating", "negotiate", "negotiated", "negotiating", "negotiates"],
  ])("correctly conjugates %s", (word, base, past, presentParticiple, thirdPerson) => {
    expect(getVerbConjugation(word)).toMatchObject({ base, past, pastParticiple: past, presentParticiple, thirdPerson });
  });

  it("does not fabricate verb stems from unrelated nouns or unknown words", () => {
    for (const word of ["headphones", "computer", "beautiful", "recontextualized", "hi there"]) {
      expect(getVerbConjugation(word)).toBeNull();
    }
  });

  it("allows a dictionary-confirmed unknown lemma only when it matches the input", () => {
    expect(getVerbConjugation("recontextualized", "recontextualize")?.base).toBe("recontextualize");
    expect(getVerbConjugation("recontextualized", "walk")).toBeNull();
  });
});
