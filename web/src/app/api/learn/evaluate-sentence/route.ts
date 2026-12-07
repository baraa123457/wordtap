import { NextResponse } from "next/server";
import { z } from "zod";
import { getCorsHeaders, guardApiRequestShared, handleCorsPreflight } from "@/lib/api-guard";
import { inferContextualWordRole } from "@/lib/contextual-word-role";
import { buildTargetWordPattern } from "@/lib/placeholder";
import { evaluateGrammarLocally, detectTargetUsageIssues } from "@/lib/grammar";

export async function OPTIONS(req: Request) {
  return handleCorsPreflight(req);
}

const requestSchema = z.object({
  word: z.string().trim().min(1).max(120),
  sentence: z.string().trim().min(1).max(600),
  definition: z.string().trim().max(600).optional().default(""),
  partOfSpeech: z.string().trim().max(60).optional().default(""),
  level: z.enum(["beginner", "intermediate", "advanced"]).optional().default("intermediate"),
});

export async function POST(req: Request) {
  const blocked = await guardApiRequestShared(req, "learn-evaluate-sentence", 40, 1200);
  if (blocked) return blocked;
  const corsHeaders = getCorsHeaders(req);

  try {
    const raw = await req.json();
    const parsed = requestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please write a sentence to evaluate." },
        { status: 400, headers: corsHeaders },
      );
    }

    const { word, sentence, partOfSpeech } = parsed.data;
    const cleanSentence = sentence.replace(/\s+/g, " ").trim();
    const wordTokens = cleanSentence.split(/\s+/).filter(Boolean);
    const containsTargetWord = buildTargetWordPattern(word).test(cleanSentence);

    // Quick guard: sentence must have at least 3 words and actually attempt to use the target word
    if (wordTokens.length < 3) {
      return NextResponse.json(
        {
          isCorrect: false,
          usageCorrect: containsTargetWord,
          grammarScore: 25,
          grammarCorrections: ["Write a complete sentence with a subject and verb (at least 3-4 words)."],
          naturalAlternative: null,
          naturalnessFeedback: "Too short to evaluate as a full sentence.",
          explanation: `Try writing a complete thought that shows what "${word}" means in a real situation.`,
          provider: "validator",
        },
        { headers: corsHeaders },
      );
    }

    if (!containsTargetWord) {
      return NextResponse.json(
        {
          isCorrect: false,
          usageCorrect: false,
          grammarScore: 40,
          grammarCorrections: [`Your sentence must include the target word "${word}" (or a valid grammatical form of it).`],
          naturalAlternative: null,
          naturalnessFeedback: `Make sure "${word}" appears naturally in your sentence.`,
          explanation: `We didn't spot "${word}" in your sentence. Include it and submit again!`,
          provider: "validator",
        },
        { headers: corsHeaders },
      );
    }

    const local = evaluateGrammarLocally({ sentence: cleanSentence, word, partOfSpeech });
    const usageIssues = detectTargetUsageIssues(cleanSentence, word, partOfSpeech);
    const passedLocalCheck = !local.hasStructuralErrors;
    return NextResponse.json({
      isCorrect: false,
      usageCorrect: false,
      verificationIncomplete: true,
      passedLocalCheck,
      targetUsageIssue: usageIssues.length > 0,
      contextualRole: passedLocalCheck ? inferContextualWordRole(cleanSentence, word, partOfSpeech) : null,
      grammarScore: Math.max(0, Math.min(passedLocalCheck ? 90 : 74, 100 - local.scorePenalty)),
      grammarCorrections: local.grammarCorrections,
      naturalAlternative: local.naturalAlternative,
      naturalnessFeedback: local.naturalnessFeedback || "No issues found by the local grammar rules.",
      explanation: local.explanation || "Your sentence passed the available grammar rules. You can continue; these rules do not assess every possible meaning or expression.",
      provider: "validator",
    }, { headers: corsHeaders });
  } catch (err) {
    console.error("Sentence evaluation API error:", err);
    return NextResponse.json(
      { error: "Could not evaluate sentence right now." },
      { status: 500, headers: corsHeaders },
    );
  }
}
