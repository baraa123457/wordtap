import { COMMON_COUNTABLE_NOUNS, UNCOUNTABLE_NOUNS } from "./grammar";
import { getVerbConjugation } from "./verbs";
import { buildTargetWordPattern } from "./placeholder";

export type ContextualWordRole = { label: string; explanation: string };

const determiners = /^(?:my|your|his|her|our|their|its|the|a|an|this|that|these|those|some|all)$/;
const subjects = /^(?:i|you|he|she|it|we|they)$/;
const commonNouns = new Set(["work", "knowledge", "experience", "data", "money", "wealth", "debt", "savings", "dust", "water", "evidence", "interest", "stress", "pressure", "snow", "leaves", "documents", "tasks"]);

export function inferContextualWordRole(sentence: string, word: string, partOfSpeech: string): ContextualWordRole | null {
  if (!/\bverb\b/i.test(partOfSpeech)) return null;
  const tokens = sentence.toLowerCase().match(/[a-z]+(?:'[a-z]+)?|[.!?,;:]/g) || [];
  const pattern = buildTargetWordPattern(word);
  for (let i = 0; i < tokens.length; i++) {
    const form = tokens[i]!;
    if (!pattern.test(form)) continue;
    const conjugation = getVerbConjugation(form);
    if (!conjugation) continue;
    const prev = tokens[i - 1] || "";
    const next = tokens[i + 1] || "";
    const noun = commonNouns.has(next) || COMMON_COUNTABLE_NOUNS.has(next) || UNCOUNTABLE_NOUNS.has(next) || (next.endsWith("s") && COMMON_COUNTABLE_NOUNS.has(next.slice(0, -1)));
    if (form === conjugation.pastParticiple && determiners.test(prev) && noun) {
      return { label: "Adjective · Past participle", explanation: `“${form}” modifies the noun “${next}”, describing its state or condition.` };
    }
    if (form === conjugation.pastParticiple && /^(have|has|had)$/.test(prev)) {
      return { label: "Verb · Past participle", explanation: `“${form}” follows “${prev}” to form a perfect tense.` };
    }
    if (form === conjugation.past && subjects.test(prev)) {
      return { label: "Verb · Past simple", explanation: `“${form}” describes a past action performed by “${prev}”.` };
    }
  }
  return null;
}

const examples: Record<string, string[]> = {
  resiliency: [
    "Her resiliency helped her overcome the challenges of university life.",
    "The team showed remarkable resiliency after losing its first match.",
    "Building resiliency can help students cope with stress and setbacks.",
  ],
  resilience: [
    "Her resilience helped her overcome the challenges of university life.",
    "The team showed remarkable resilience after losing its first match.",
    "Building resilience can help students cope with stress and setbacks.",
  ],
  accumulated: [
    "I accumulated a lot of knowledge over the years.",
    "I want to finish all my accumulated work.",
    "The company has accumulated considerable debt since last year.",
  ],
  accumulate: [
    "Dust can accumulate on the shelves over time.",
    "She accumulated valuable experience during her internship.",
    "We need to review the accumulated evidence before making a decision.",
  ],
};

export function localSentenceExamples(word: string): string[] {
  return examples[word.trim().toLowerCase()] || [];
}
