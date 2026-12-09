import { NextResponse } from "next/server";
import { z } from "zod";
import { getCorsHeaders, guardApiRequestShared, handleCorsPreflight } from "@/lib/api-guard";
import { detectTargetUsageIssues, detectFragmentIssue } from "@/lib/grammar";
import { buildTargetWordPattern } from "@/lib/placeholder";
import { getVerbConjugation } from "@/lib/verbs";
import { localSentenceExamples } from "@/lib/contextual-word-role";
import { callAiJson } from "@/lib/ai-server";
import { getCachedWordExercise, saveWordExerciseToCache } from "@/lib/word-exercise-cache";

export async function OPTIONS(req: Request) {
  return handleCorsPreflight(req);
}

const requestSchema = z.object({
  word: z.string().trim().min(1).max(120),
  definition: z.string().trim().max(600).optional().default(""),
  partOfSpeech: z.string().trim().max(60).optional().default(""),
  exclude: z.array(z.string().max(1000)).max(30).optional().default([]),
});

const aiResponseSchema = z.object({
  examples: z.array(z.string()).min(1).max(20),
});

async function fetchDictionaryExamples(word: string): Promise<string[]> {
  const clean = word.toLowerCase().trim();
  const forms = [clean];
  const base = getVerbConjugation(clean)?.base;
  if (base && base !== clean) forms.push(base);
  if (clean.endsWith("s") && clean.length > 3) forms.push(clean.slice(0, -1));
  if (clean.endsWith("ed") && clean.length > 4) forms.push(clean.slice(0, -1), clean.slice(0, -2));
  if (clean.endsWith("ing") && clean.length > 5) forms.push(clean.slice(0, -3));

  const results: string[] = [];
  const targetPattern = buildTargetWordPattern(word);
  const variants = Array.from(new Set(forms)).slice(0, 5);
  // The free dictionary also exposes examples for base forms (including silent-e verbs).
  const dictionaryResults = await Promise.all(variants.map(async form => {
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(form)}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (!res.ok) return [];
      const data = await res.json() as Array<{ meanings?: Array<{ definitions?: Array<{ example?: string }> }> }>;
      return data.flatMap(entry => (entry.meanings || []).flatMap(meaning =>
        (meaning.definitions || []).map(def => def.example || "").filter(example => targetPattern.test(example))));
    } catch { return []; }
  }));
  results.push(...Array.from(new Set(dictionaryResults.flat())).filter(example => example.trim().split(/\s+/).length >= 3 && !detectFragmentIssue(example, word)));
  for (const form of variants) {
    if (results.length >= 3) break;
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=en&dt=ex&q=${encodeURIComponent(
        form,
      )}`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(3000),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
      });
      if (res.ok) {
        const d = (await res.json()) as unknown[];
        const exGroup = (d?.[13] as Array<Array<Array<unknown>>>)?.[0];
        if (Array.isArray(exGroup)) {
          for (const item of exGroup) {
            const raw = item?.[0];
            if (typeof raw === "string") {
              const cleaned = raw.replace(/<[^>]+>/g, "").trim();
              const capitalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
              const withPeriod = capitalized.endsWith(".") ? capitalized : `${capitalized}.`;
              if (!results.includes(withPeriod) && withPeriod.length >= 15 && targetPattern.test(withPeriod)) {
                results.push(withPeriod);
                if (results.length >= 3) break;
              }
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return results;
}

export async function POST(req: Request) {
  const blocked = await guardApiRequestShared(req, "learn-examples", 60, 1200);
  if (blocked) return blocked;
  const corsHeaders = getCorsHeaders(req);

  try {
    const raw = await req.json();
    const parsed = requestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request parameters", details: parsed.error.flatten() },
        { status: 400, headers: corsHeaders },
      );
    }

    const { word, definition, partOfSpeech, exclude } = parsed.data;
    const excluded = new Set(exclude.map(sentence => sentence.trim().toLowerCase()));
    const targetPattern = buildTargetWordPattern(word);
    // Reject old generic templates and obvious role/agreement errors in cached or generated examples.
    const legacyTemplate = /^(?:we need to examine every |this is a crucial |her report highlighted several key |it took them several hours to |you should always |she was able to |the manager provided a very clear and |she remained remarkably |finding a truly |understanding how to use |our teacher shared a wonderful practical example of |practice using )/i;
    const freshExamples = (sentences: string[]) => Array.from(new Set(sentences))
      .filter(sentence => sentence.length >= 10 && sentence.length <= 300 && !excluded.has(sentence.trim().toLowerCase()) && targetPattern.test(sentence) && !legacyTemplate.test(sentence) && sentence.trim().split(/\s+/).length >= 3 && !detectFragmentIssue(sentence, word, partOfSpeech) && detectTargetUsageIssues(sentence, word, partOfSpeech).length === 0);

    // 0. High-speed cache check (zero AI token cost, sub-25ms response)
    const local = freshExamples(localSentenceExamples(word));
    if (local.length >= 3) {
      return NextResponse.json({ word, examples: local.slice(0, 3), provider: "local" }, { headers: corsHeaders });
    }
    const cached = await getCachedWordExercise(word, "ar");
    const cachedExamples = freshExamples(cached?.examples || []);
    if (!exclude.length && cachedExamples.length >= 3) {
      return NextResponse.json(
        {
          word,
          examples: cachedExamples.slice(0, 3),
          provider: "cache",
        },
        { headers: corsHeaders },
      );
    }

    // 1. Primary: AI-generated authentic examples (Gemini / OpenAI)
    const systemPrompt = `You are an expert English language teacher creating sentence examples for an English learner.
Generate exactly 3 diverse, natural, practical example sentences using the target word.
Return ONLY valid JSON with this exact key:
{
  "examples": [
    "Sentence 1 showing everyday usage.",
    "Sentence 2 showing a workplace or study context.",
    "Sentence 3 showing another natural situation."
  ]
}
Rules:
- Each sentence must be between 8 and 20 words.
- Use clear, modern English that an intermediate learner can understand.
- The target word (or its natural grammatical inflection) must appear in each sentence.
- Preserve the grammatical role and countability of the target word. Never use a plural noun after an article like "a" or "every" or invent an unnatural sentence just to include the word.
- The 3 sentences must cover different contexts (e.g. work/study, daily conversation, life experience).`;

    const userPrompt = `Target English word: "${word}"\nPart of speech: ${partOfSpeech || "unspecified"}\nDefinition hint: ${definition || "general meaning"}
Avoid repeating these examples: ${JSON.stringify(exclude)}`;

    const aiRes = await callAiJson<unknown>(systemPrompt, userPrompt);
    let aiExamples: string[] = [];
    if (aiRes) {
      const checked = aiResponseSchema.safeParse(aiRes.data);
      if (checked.success) {
        const exs = freshExamples(checked.data.examples).slice(0, 3);
        aiExamples = exs;
        if (exs.length >= 3) {
        if (!exclude.length) void saveWordExerciseToCache({
          word,
          targetLang: "ar",
          examples: exs,
          definition,
          partOfSpeech,
        });

        return NextResponse.json(
          {
            word,
            examples: exs,
            provider: aiRes.provider,
          },
          { headers: corsHeaders },
        );
      }
    }

    }

    // 2. Secondary fallback: Authentic Google Translate dictionary example sentences
    const dictExamples = freshExamples(await fetchDictionaryExamples(word));
    if (exclude.length) {
      return NextResponse.json({ word, examples: Array.from(new Set([...local, ...aiExamples, ...dictExamples])).slice(0, 3), provider: "dictionary" }, { headers: corsHeaders });
    }
    if (dictExamples.length >= 3) {
      const exs = dictExamples.slice(0, 3);
      void saveWordExerciseToCache({
        word,
        targetLang: "ar",
        examples: exs,
        definition,
        partOfSpeech,
      });

      return NextResponse.json(
        {
          word,
          examples: exs,
          provider: "dictionary",
        },
        { headers: corsHeaders },
      );
    }

    // Return fewer authentic examples rather than fabricating grammatically unreliable templates.
    const combined = Array.from(new Set([...local, ...cachedExamples, ...aiExamples, ...dictExamples])).slice(0, 3);

    if (combined.length) void saveWordExerciseToCache({
      word,
      targetLang: "ar",
      examples: combined,
      definition,
      partOfSpeech,
    });

    return NextResponse.json(
      {
        word,
        examples: combined,
        provider: "dictionary",
      },
      { headers: corsHeaders },
    );
  } catch (err) {
    console.error("Sentence examples API error:", err);
    return NextResponse.json(
      { error: "Failed to generate sentence examples." },
      { status: 500, headers: corsHeaders },
    );
  }
}
