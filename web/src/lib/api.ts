import { getSupabase } from "./supabase";
import { trackEvent } from "./analytics";
import { resolveWordLanguage } from "./word-language";
import { invalidateWords, loadWords, patchWords } from "./words-cache";
import {
  EMPTY_STATS,
  STATS_COLUMNS,
  STATS_COLUMNS_V2,
  WORD_COLUMNS,
  WORD_COLUMNS_LEGACY,
  WORD_COLUMNS_V2,
  WORD_COLUMNS_V3,
  WORD_COLUMNS_V4,
  statsSchema,
  wordsSchema,
  type Stats,
  type Word,
} from "./schemas";

export type ReviewGrade = 0 | 1 | 2 | 3;

export function tagWordByLang(text: string, lang: string): string {
  const clean = cleanWordText(text);
  const code = (lang || "en").toLowerCase().slice(0, 2);
  if (code === "en" || code === "auto" || !code) return clean;
  return `${clean}::${code}`;
}

export function cleanWordText(text: string): string {
  return (text || "")
    .replace(/::[a-z]{2,5}$/i, "")
    .replace(/[\u200B-\u200F\uFEFF\u2060]/g, "")
    .trim();
}

export function normalizeWordPair(w: {
  text: string;
  translation: string;
  src_lang?: string;
  target_lang?: string;
}): {
  text: string;
  translation: string;
  src_lang: string;
  target_lang: string;
  isInverted: boolean;
} {
  let text = cleanWordText(w.text);
  let translation = (w.translation || "").trim();
  let srcLang = (w.src_lang || "en").toLowerCase();
  let targetLang = (w.target_lang || "ar").toLowerCase();

  const isTextArabic = /[\u0600-\u06FF]/.test(text);
  const isTransArabic = /[\u0600-\u06FF]/.test(translation);
  const isTransLatin = /[a-zA-Z]/.test(translation);

  // If text is Arabic script and translation is Latin/English (e.g. text="عميل", translation="client")
  // Or src_lang was saved as "ar" while translation is Latin
  const isInverted =
    (isTextArabic && isTransLatin && !isTransArabic) ||
    (srcLang === "ar" && isTransLatin);

  if (isInverted) {
    const originalText = text;
    text = translation;
    translation = originalText;
    srcLang = srcLang === "ar" ? "en" : srcLang;
    targetLang = "ar";
    return { text, translation, src_lang: srcLang, target_lang: targetLang, isInverted: true };
  }

  // If marked "ar" but target is "ar" (native Arabic speaker studying foreign words)
  if (srcLang === "ar" && (targetLang === "ar" || !isTextArabic)) {
    srcLang = "en";
    return { text, translation, src_lang: srcLang, target_lang: "ar", isInverted: true };
  }

  return { text, translation, src_lang: srcLang, target_lang: targetLang, isInverted: false };
}

const WORDS_PAGE_SIZE = 1000; // Supabase/PostgREST default max rows per request

/** Reads the whole `words` table (newest first) page by page instead of one capped request. */
async function selectAllWords(
  supabase: ReturnType<typeof getSupabase>,
  columns: string,
): Promise<{ data: unknown[] | null; error: { message: string } | null }> {
  const all: unknown[] = [];
  for (let from = 0; ; from += WORDS_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("words")
      .select(columns)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true }) // stable tie-break so pages never skip or repeat rows
      .range(from, from + WORDS_PAGE_SIZE - 1);
    if (error) return { data: null, error };
    const page = (data ?? []) as unknown[];
    all.push(...page);
    if (page.length < WORDS_PAGE_SIZE) break;
  }
  return { data: all, error: null };
}

// Ordered from newest schema to legacy. A schema-cache miss is remembered so later
// loads start from the column set that actually works instead of re-probing (and
// re-reading the table) on every page view.
const COLUMN_SETS: readonly string[] = [
  WORD_COLUMNS_V4,
  WORD_COLUMNS_V3,
  WORD_COLUMNS_V2,
  WORD_COLUMNS,
  WORD_COLUMNS_LEGACY,
];
const SCHEMA_MISMATCH = /column|does not exist|schema cache/i;

let pinnedColumns: string | null = null;

async function selectWordsWithFallback(
  supabase: ReturnType<typeof getSupabase>,
): Promise<{ data: unknown[] | null; error: { message: string } | null }> {
  const candidates = pinnedColumns
    ? [pinnedColumns, ...COLUMN_SETS.filter((columns) => columns !== pinnedColumns)]
    : [...COLUMN_SETS];

  let lastError: { message: string } | null = null;
  for (const columns of candidates) {
    const { data, error } = await selectAllWords(supabase, columns);
    if (!error) {
      pinnedColumns = columns;
      return { data, error: null };
    }
    // Anything that is not a missing column (network, RLS, timeout) is a real failure.
    if (!SCHEMA_MISMATCH.test(error.message)) return { data: null, error };
    lastError = error;
  }
  return { data: null, error: lastError };
}

/** Applies an edit to the cached list so the UI never needs a refetch for it. */
function applyWordPatch(id: string, fields: Partial<Word>): void {
  patchWords((words) => words.map((row) => (row.id === id ? { ...row, ...fields } : row)));
}

async function readWordsFromDatabase(): Promise<Word[]> {
  const supabase = getSupabase();
  // Supabase returns at most 1000 rows per request, so read the table in pages.
  // (Without this, users with more than 1000 words silently lose the oldest ones.)
  const { data: rows, error } = await selectWordsWithFallback(supabase);

  if (error) throw new Error(error.message);
  const words = wordsSchema.parse(rows);

  const invertedToHeal: { id: string; text: string; translation: string; src_lang: string; target_lang: string }[] = [];
  const languageToHeal: { word: Word; src_lang: string }[] = [];

  const cleaned = words.map((w) => {
    const match = (w.text || "").match(/::([a-z]{2,5})$/i);
    const inferredLang = match ? match[1].toLowerCase() : w.src_lang;
    const baseText = cleanWordText(w.text);
    const normalized = normalizeWordPair({
      text: baseText,
      translation: w.translation,
      src_lang: inferredLang || w.src_lang,
      target_lang: w.target_lang,
    });

    if (normalized.isInverted) {
      invertedToHeal.push({
        id: w.id,
        text: normalized.text,
        translation: normalized.translation,
        src_lang: normalized.src_lang,
        target_lang: normalized.target_lang,
      });
    }

    // "en" was the fallback of every older save path when language detection
    // was missing, so a German word could end up filed as English and then
    // appear in the English practice session. Trust the sentence it was saved
    // from over that fallback.
    const resolvedLang = resolveWordLanguage({
      text: normalized.text,
      sentence: w.sentence,
      source_title: w.source_title,
      src_lang: normalized.src_lang,
    });

    const next: Word = {
      ...w,
      text: normalized.text,
      translation: normalized.translation,
      src_lang: resolvedLang,
      target_lang: normalized.target_lang,
    };

    if (resolvedLang !== normalized.src_lang) {
      languageToHeal.push({ word: next, src_lang: resolvedLang });
    }

    return next;
  });

  // Automatically heal inverted records in Supabase so the database is permanently normalized
  if (invertedToHeal.length > 0) {
    Promise.resolve().then(async () => {
      for (const item of invertedToHeal) {
        try {
          await updateWordDetails(
            item.id,
            {
              text: item.text,
              translation: item.translation,
              src_lang: item.src_lang,
            }
          );
        } catch {
          // ignore background update error
        }
      }
    });
  }

  // Persist recovered languages so the wrong label cannot come back and the
  // word stays out of the wrong language's practice session for good. Capped so
  // a large mislabeled backlog is spread over loads instead of one burst.
  if (languageToHeal.length > 0) {
    Promise.resolve().then(async () => {
      for (const item of languageToHeal.slice(0, 20)) {
        try {
          await updateWordDetails(item.word.id, { src_lang: item.src_lang }, item.word);
        } catch {
          // ignore background update error
        }
      }
    });
  }

  return cleaned;
}

/**
 * The user's whole word list, read once per stale window instead of once per page.
 * Server components bypass the cache: there the module scope is shared by requests.
 */
export async function fetchWords(): Promise<Word[]> {
  return loadWords(readWordsFromDatabase);
}

export async function fetchStats(): Promise<Stats> {
  const supabase = getSupabase();
  const v2 = await supabase
    .from("user_stats")
    .select(STATS_COLUMNS_V2)
    .maybeSingle();
  if (!v2.error) {
    return v2.data === null ? EMPTY_STATS : statsSchema.parse(v2.data);
  }
  const { data, error } = await supabase
    .from("user_stats")
    .select(STATS_COLUMNS)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data === null ? EMPTY_STATS : statsSchema.parse(data);
}

export async function setDailyLearningGoals(newWords: number, reviews: number): Promise<void> {
  const { error } = await getSupabase().rpc("set_daily_learning_goals", {
    p_new_words: newWords,
    p_reviews: reviews,
  });
  if (error) {
    // Graceful fallback if migration 010 hasn't been applied on Supabase yet
    console.warn("Could not persist daily learning goals to DB:", error.message);
  }
}

export async function deleteWord(id: string): Promise<void> {
  const supabase = getSupabase();
  // Try RPC first for guaranteed security definer deletion
  const { error: rpcError } = await supabase.rpc("delete_word", { p_word_id: id });
  if (rpcError) {
    const { error } = await supabase.from("words").delete().eq("id", id);
    if (error) throw new Error(error.message);
  }
  patchWords((words) => words.filter((row) => row.id !== id));
}

export async function bulkDeleteWords(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const supabase = getSupabase();
  const { error } = await supabase.from("words").delete().in("id", ids);
  if (error) {
    // Fall back to sequential RPC deletes if RLS blocks batch delete
    for (const id of ids) {
      await deleteWord(id);
    }
    return;
  }
  const removed = new Set(ids);
  patchWords((words) => words.filter((row) => !removed.has(row.id)));
}

export async function deleteWordByText(text: string, srcLang = "auto"): Promise<void> {
  const supabase = getSupabase();
  const { data: deleted, error: rpcError } = await supabase.rpc("delete_word_by_text", {
    p_text: text,
    p_src_lang: srcLang,
  });
  if (rpcError) {
    const query = supabase.from("words").delete().ilike("text", text.trim());
    if (srcLang && srcLang !== "auto") {
      query.eq("src_lang", srcLang);
    }
    const { error } = await query;
    if (error) throw new Error(error.message);
  }
  // Only drop the row when the database actually dropped it; otherwise the cached
  // list would hide a word that still exists.
  if (!rpcError && !deleted) return;
  const wanted = text.trim().toLowerCase();
  patchWords((words) =>
    words.filter((row) => {
      if (row.text.trim().toLowerCase() !== wanted) return true;
      return srcLang && srcLang !== "auto" ? row.src_lang !== srcLang : false;
    }),
  );
}

export async function reviewWord(
  wordId: string,
  correct: boolean,
  grade?: ReviewGrade,
): Promise<void> {
  const supabase = getSupabase();
  if (grade !== undefined) {
    const res = await supabase.rpc("review_word", {
      p_word_id: wordId,
      p_correct: correct,
      p_grade: grade,
    });
    if (!res.error) {
      invalidateWords();
      return;
    }
  }

  const { error } = await supabase.rpc("review_word", {
    p_word_id: wordId,
    p_correct: correct,
  });
  if (error) throw new Error(error.message);
  invalidateWords();
}

export async function recordPractice(xp: number, today: string): Promise<void> {
  const { error } = await getSupabase().rpc("record_practice", { p_xp: xp, p_today: today });
  if (error) throw new Error(error.message);
}

export async function syncUserStreak(
  streak: number,
  bestStreak: number,
  lastPracticeDate?: string | null,
): Promise<void> {
  const supabase = getSupabase();

  // 1. Prefer atomic SECURITY DEFINER RPC (migration 008)
  const { error: rpcError } = await supabase.rpc("sync_user_streak", {
    p_streak: streak,
    p_best_streak: bestStreak,
    p_last_practice_date: lastPracticeDate || null,
  });
  if (!rpcError) return;

  // 2. Fallback to direct table update with user_id targeting
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const updates: Record<string, unknown> = {
    streak,
    best_streak: bestStreak,
  };
  if (lastPracticeDate) {
    updates.last_practice_date = lastPracticeDate;
  }
  const { error } = await supabase
    .from("user_stats")
    .update(updates)
    .eq("user_id", user.id);

  if (error) {
    console.warn("Could not sync user streak:", error.message);
  }
}

export async function setDailyGoal(goal: number): Promise<void> {
  const { error } = await getSupabase().rpc("set_daily_goal", { p_goal: goal });
  if (error) throw new Error(error.message);
}

export async function setWordEasy(id: string, isEasy: boolean): Promise<void> {
  const supabase = getSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to update words.");

  const { error } = await supabase
    .from("words")
    .update({ is_easy: isEasy })
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) throw new Error(error.message);
}

export type ReviewBatchUpdate = {
  word: Word;
  review_box: number;
  next_review_at: string;
  correct_streak: number;
  last_reviewed_at: string;
  lapses: number;
  passed: boolean;
};

/** Persists all reviewed words in a single batched Supabase upsert under user RLS. */
export async function batchUpdateReviewResults(updates: ReviewBatchUpdate[]): Promise<void> {
  if (updates.length === 0) return;
  const supabase = getSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to save review progress.");

  const rows = updates.map((u) => ({
    id: u.word.id,
    user_id: user.id,
    text: u.word.text,
    translation: u.word.translation,
    src_lang: u.word.src_lang,
    target_lang: u.word.target_lang,
    box: u.review_box,
    next_review: u.next_review_at,
    review_box: u.review_box,
    next_review_at: u.next_review_at,
    correct_streak: u.correct_streak,
    last_reviewed_at: u.last_reviewed_at,
    lapses: u.lapses,
    times_seen: (u.word.times_seen || 0) + 1,
    correct_count: (u.word.correct_count || 0) + (u.passed ? 1 : 0),
    wrong_count: (u.word.wrong_count || 0) + (u.passed ? 0 : 1),
    last_practiced: u.last_reviewed_at,
  }));

  const { error } = await supabase.from("words").upsert(rows, { onConflict: "id" });
  if (error) {
    if (/column|does not exist|schema cache/i.test(error.message)) {
      const legacyRows = updates.map((u) => ({
        id: u.word.id,
        user_id: user.id,
        text: u.word.text,
        translation: u.word.translation,
        src_lang: u.word.src_lang,
        target_lang: u.word.target_lang,
        box: u.review_box,
        next_review: u.next_review_at,
        times_seen: (u.word.times_seen || 0) + 1,
        correct_count: (u.word.correct_count || 0) + (u.passed ? 1 : 0),
        wrong_count: (u.word.wrong_count || 0) + (u.passed ? 0 : 1),
        last_practiced: u.last_reviewed_at,
      }));
      const legacyRes = await supabase.from("words").upsert(legacyRows, { onConflict: "id" });
      if (legacyRes.error) throw new Error(legacyRes.error.message);
      invalidateWords();
      return;
    }
    throw new Error(error.message);
  }
  invalidateWords();
}

export async function updateWordLanguage(id: string, srcLang: string, word?: Word): Promise<void> {
  return updateWordDetails(id, { src_lang: srcLang }, word);
}

export async function updateWordDetails(
  id: string,
  updates: { text?: string; translation?: string; src_lang?: string },
  word?: Word,
): Promise<void> {
  const supabase = getSupabase();
  const rawText =
    updates.text !== undefined
      ? cleanWordText(updates.text)
      : word
      ? cleanWordText(word.text)
      : "";
  const rawLang =
    updates.src_lang !== undefined ? updates.src_lang : word?.src_lang || "en";
  const rawTrans =
    updates.translation !== undefined ? updates.translation.trim() : word?.translation || "";

  const norm = normalizeWordPair({
    text: rawText,
    translation: rawTrans,
    src_lang: rawLang,
    target_lang: word?.target_lang || "ar",
  });

  const nextText = norm.text;
  const nextLang = norm.src_lang;
  const nextTrans = norm.translation;
  const taggedText = tagWordByLang(nextText, nextLang);

  // Mirror the write into the client cache so the background healing in fetchWords
  // does not invalidate it and trigger another full read.
  const cachePatch: Partial<Word> = {};
  if (updates.text !== undefined || norm.isInverted) cachePatch.text = nextText;
  if (updates.translation !== undefined || norm.isInverted) cachePatch.translation = nextTrans;
  if (updates.src_lang !== undefined || norm.isInverted) cachePatch.src_lang = nextLang;
  const commitCache = () => {
    if (Object.keys(cachePatch).length > 0) applyWordPatch(id, cachePatch);
  };

  // 1. Prefer atomic SECURITY DEFINER update RPC (migration 006) — preserves SRS stats
  const rpcRes = await supabase.rpc("update_word_details", {
    p_word_id: id,
    p_text: taggedText || null,
    p_translation: updates.translation !== undefined || norm.isInverted ? nextTrans : null,
    p_src_lang: updates.src_lang !== undefined || norm.isInverted ? nextLang : null,
  });
  if (!rpcRes.error && rpcRes.data) {
    commitCache();
    return;
  }

  // 2. Fallback to direct table update (when RLS update policy permits)
  const payload: { text?: string; translation?: string; src_lang?: string; target_lang?: string } = {};
  if (updates.text !== undefined || updates.src_lang !== undefined || norm.isInverted) {
    payload.text = taggedText;
  }
  if (updates.translation !== undefined || norm.isInverted) payload.translation = nextTrans;
  if (updates.src_lang !== undefined || norm.isInverted) payload.src_lang = nextLang;
  if (norm.isInverted) payload.target_lang = norm.target_lang;

  const { data, error } = await supabase.from("words").update(payload).eq("id", id).select("id");
  if (!error && data && data.length > 0) {
    commitCache();
    return;
  }

  // 3. Last resort for legacy DB schemas without update policy/RPC
  if (word) {
    invalidateWords();
    await deleteWord(id);
    const { error: rpcErr } = await supabase.rpc("save_word", {
      p_text: taggedText,
      p_translation: nextTrans,
      p_src_lang: nextLang,
      p_target_lang: norm.target_lang || word.target_lang,
      p_source_title: word.source_title || "",
      p_source_url: word.source_url || "",
      p_times: word.times_seen || 1,
    });
    if (rpcErr) throw new Error(rpcErr.message);
    const srsUpdate: Record<string, unknown> = {
      box: word.box,
      next_review: word.next_review,
    };
    if (word.last_practiced) srsUpdate.last_practiced = word.last_practiced;
    if (typeof word.correct_count === "number") srsUpdate.correct_count = word.correct_count;
    if (typeof word.wrong_count === "number") srsUpdate.wrong_count = word.wrong_count;
    await supabase
      .from("words")
      .update(srsUpdate)
      .eq("text", taggedText);
    return;
  }
  if (error) throw new Error(error.message);
}

async function addCustomWordUncached(
  text: string,
  translation: string,
  srcLang: string,
  targetLang = "ar",
  sourceTitle = "",
  sourceUrl = "",
  sentence = "",
): Promise<string> {
  const norm = normalizeWordPair({
    text,
    translation,
    src_lang: srcLang,
    target_lang: targetLang,
  });

  const finalSrc = norm.src_lang;
  const finalTarget = norm.target_lang;
  const tagged = tagWordByLang(norm.text, finalSrc);
  const supabase = getSupabase();

  // 1. Try full save_word signature including p_sentence (migration 006)
  const res0 = await supabase.rpc("save_word", {
    p_text: tagged,
    p_translation: norm.translation,
    p_src_lang: finalSrc,
    p_target_lang: finalTarget,
    p_source_title: sourceTitle,
    p_source_url: sourceUrl,
    p_times: 1,
    p_sentence: sentence || "",
  });
  if (!res0.error && res0.data) {
    void trackEvent("first_word_saved", { text: norm.text, src: finalSrc });
    return res0.data as string;
  }

  // 2. Try save_word with p_src_lang (migration 001/002)
  const res1 = await supabase.rpc("save_word", {
    p_text: tagged,
    p_translation: norm.translation,
    p_src_lang: finalSrc,
    p_target_lang: finalTarget,
    p_source_title: sourceTitle,
    p_source_url: sourceUrl,
  });
  if (!res1.error && res1.data) {
    void trackEvent("first_word_saved", { text: norm.text, src: finalSrc });
    return res1.data as string;
  }

  // 3. Try save_word without p_src_lang (legacy database schema)
  const res2 = await supabase.rpc("save_word", {
    p_text: tagged,
    p_translation: norm.translation,
    p_target_lang: finalTarget,
  });
  if (!res2.error && res2.data) {
    void trackEvent("first_word_saved", { text: norm.text, src: finalSrc });
    return res2.data as string;
  }

  // 4. Try direct table insert
  const res3 = await supabase
    .from("words")
    .insert({
      text: tagged,
      translation: norm.translation,
      src_lang: finalSrc,
      target_lang: finalTarget,
      source_title: sourceTitle,
      source_url: sourceUrl,
    })
    .select("id")
    .maybeSingle<{ id: string }>();
  if (!res3.error && res3.data) {
    void trackEvent("first_word_saved", { text: norm.text, src: finalSrc });
    return res3.data.id;
  }

  throw new Error(res0.error?.message || res1.error?.message || res2.error?.message || res3.error?.message || "Failed to save word");
}

export async function addCustomWord(
  text: string,
  translation: string,
  srcLang: string,
  targetLang = "ar",
  sourceTitle = "",
  sourceUrl = "",
  sentence = "",
): Promise<string> {
  const id = await addCustomWordUncached(
    text,
    translation,
    srcLang,
    targetLang,
    sourceTitle,
    sourceUrl,
    sentence,
  );
  invalidateWords();
  return id;
}

export async function deleteAccount(): Promise<void> {
  invalidateWords();
  const supabase = getSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  await supabase.rpc("delete_user_account");

  if (user) {
    await supabase.from("words").delete().eq("user_id", user.id);
    await supabase.from("user_stats").delete().eq("user_id", user.id);
  }

  if (typeof window !== "undefined") {
    localStorage.removeItem("wordtap_settings");
    localStorage.removeItem("wordtap_theme");
    localStorage.removeItem("wordtap_history");
    localStorage.removeItem("wordtap_cached_words");
  }

  await supabase.auth.signOut();
}
