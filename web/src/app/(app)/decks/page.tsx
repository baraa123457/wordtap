Warning: truncated output (original token count: 16212)
Total output lines: 1408

"use client";

import { useEffect, useMemo, useState } from "react";
import {
  groupWordsIntoMediaDecks,
  type MediaDeck,
} from "@/lib/media-decks";
import { deleteWord, fetchWords, updateWordDetails } from "@/lib/api";
import type { Word } from "@/lib/schemas";
import { sortWordsOldestFirst } from "@/lib/word-order";
import { canSpeak, speak } from "@/lib/speech";
import { InteractiveLearningSession } from "@/components/learn/InteractiveLearningSession";
import { ReviewSession } from "@/components/review/ReviewSession";
import { SegmentedControl } from "@/components/SegmentedControl";
import {
  AcademicIcon,
  BookOpenIcon,
  BriefcaseIcon,
  CloseIcon,
  FilmIcon,
  GlobeIcon,
  LayersIcon,
  PlayIcon,
  SearchIcon,
  SpeakerIcon,
  TrashIcon,
  TvIcon,
  YoutubeIcon,
} from "@/components/Icons";

function getDeckCategoryIcon(category: string, sourceType?: string) {
  if (sourceType === "netflix" || category === "tv_shows") {
    return <TvIcon size={14} className="shrink-0 text-amber-700 dark:text-subtitle" />;
  }
  if (sourceType === "youtube") {
    return <YoutubeIcon size={14} className="shrink-0 text-red-500" />;
  }
  if (sourceType === "pdf") {
    return <BookOpenIcon size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />;
  }
  if (sourceType === "vlc") {
    return <FilmIcon size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />;
  }
  if (sourceType === "web") {
    return <GlobeIcon size={14} className="shrink-0 text-sky-500" />;
  }
  if (category === "career_tech") {
    return <BriefcaseIcon size={14} className="shrink-0 text-blue-500" />;
  }
  if (category === "ielts_academic") {
    return <AcademicIcon size={14} className="shrink-0 text-amber-700 dark:text-subtitle" />;
  }
  return <LayersIcon size={14} className="shrink-0 text-amber-700 dark:text-subtitle" />;
}

/** Deck categories are derived from the source URL, but older saved words can
 * carry a stale/legacy label. Match both so a filter never shows a deck from a
 * different source (e.g. YouTube decks under VLC Player). */
function deckMatchesMediaCategory(deck: MediaDeck, category: string): boolean {
  if (category === "all") return true;
  if (deck.sourceType === category) return true;
  const label = (deck.categoryLabel || "").toLowerCase();
  if (category === "pdf") return label.includes("pdf") || label.includes("book");
  if (category === "vlc") return label.includes("vlc");
  if (category === "netflix") return label.includes("netflix");
  if (category === "youtube") return label.includes("youtube");
  if (category === "web") return label.includes("web");
  return false;
}

export default function DecksPage() {
  // User's own words and auto-grouped media decks
  const [userWords, setUserWords] = useState<Word[]>([]);
  const [loadingWords, setLoadingWords] = useState(true);

  const [mediaCategory, setMediaCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Inspect modal, practice setup modal & active practice queue
  const [inspectingDeck, setInspectingDeck] = useState<MediaDeck | null>(null);
  const [configuringDeck, setConfiguringDeck] = useState<MediaDeck | null>(null);
  const [primaryMode, setPrimaryMode] = useState<"easy" | "hard">("easy");
  const [localStudiedIds, setLocalStudiedIds] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const raw = localStorage.getItem("wordtap_decks_studied_ids_v1");
      const arr = raw ? (JSON.parse(raw) as string[]) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  });
  const [overrideKeys, setOverrideKeys] = useState<Set<string>>(() => new Set());
  const [practiceQueue, setPracticeQueue] = useState<
    Array<{ mode: "easy" | "hard"; words: Word[]; allDeckWords?: Word[] }>
  >([]);
  const [activePracticeDeckId, setActivePracticeDeckId] = useState<string>("");
  const [activePracticeTitle, setActivePracticeTitle] = useState<string>("");
  const [savedPracticeSession, setSavedPracticeSession] = useState<{
    deckId?: string;
    title: string;
    queue: Array<{ mode: "easy" | "hard"; words: Word[]; allDeckWords?: Word[] }>;
  } | null>(null);
  const [practicingDeck, setPracticingDeck] = useState<MediaDeck | null>(null);
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [editWordText, setEditWordText] = useState("");
  const [editWordTranslation, setEditWordTranslation] = useState("");
  const [wordActionBusyId, setWordActionBusyId] = useState<string | null>(null);
  const [wordActionError, setWordActionError] = useState<string | null>(null);
  const [speakingWord, setSpeakingWord] = useState<string | null>(null);

  // Restore any unfinished practice queue on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem("wordtap_decks_practice_queue_v1");
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        deckId?: string;
        title?: string;
        allDeckWords?: Word[];
        queue?: Array<{ mode: "easy" | "hard"; words: Word[]; allDeckWords?: Word[] }>;
      };
      if (Array.isArray(parsed.queue) && parsed.queue.length > 0) {
        const sharedPool = parsed.allDeckWords;
        const hydratedQueue = parsed.queue.map((item) => ({
          mode: item.mode,
          words: item.words,
          allDeckWords: item.allDeckWords || sharedPool,
        }));
        setSavedPracticeSession({
          deckId: parsed.deckId,
          title: parsed.title || "Saved Deck Practice",
          queue: hydratedQueue,
        });
      }
    } catch {
      // ignore malformed saved session
    }
  }, []);

  // Persist active practice queue (compact, without duplicating allDeckWords per step)
  useEffect(() => {
    try {
      if (practiceQueue.length > 0) {
        const sharedPool = practiceQueue[0]?.allDeckWords;
        const compactQueue = practiceQueue.map(({ mode, words }) => ({ mode, words }));
        const storagePayload = {
          deckId: activePracticeDeckId,
          title: activePracticeTitle || "Deck Practice",
          allDeckWords: sharedPool,
          queue: compactQueue,
        };
        localStorage.setItem("wordtap_decks_practice_queue_v1", JSON.stringify(storagePayload));
        setSavedPracticeSession({
          deckId: activePracticeDeckId,
          title: activePracticeTitle || "Deck Practice",
          queue: practiceQueue,
        });
      }
    } catch {
      // ignore storage quota errors
    }
  }, [practiceQueue, activePracticeTitle, activePracticeDeckId]);

  // Lock background scroll when inspecting or practicing modal is open (Apple HIG Modality)
  useEffect(() => {
    if (inspectingDeck || practicingDeck || configuringDeck || practiceQueue.length > 0) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [inspectingDeck, practicingDeck, configuringDeck, practiceQueue.length]);

  // Handle Escape key to close modal (Apple HIG Keyboard Navigation)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (configuringDeck) {
          setConfiguringDeck(null);
        } else if (inspectingDeck) {
          setInspectingDeck(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [inspectingDeck, configuringDeck]);

  // Fetch user words on mount
  useEffect(() => {
    let active = true;
    setLoadingWords(true);
    fetchWords()
      .then((words) => {
        if (!active) return;
        setUserWords(words || []);
        setLoadingWords(false);
      })
      .catch(() => {
        if (active) setLoadingWords(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSpeak = (text: string, lang = "en") => {
    if (!canSpeak()) return;
    setSpeakingWord(text);
    speak(text, lang);
    setTimeout(() => {
      setSpeakingWord((curr) => (curr === text ? null : curr));
    }, 1200);
  };

  // Group user words into show/media decks
  const userMediaDecks = useMemo(() => {
    return groupWordsIntoMediaDecks(userWords);
  }, [userWords]);

  // Counts per source keep the filter pills honest and make misplaced decks
  // obvious at a glance.
  const mediaCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: userMediaDecks.length,
      netflix: 0,
      youtube: 0,
      vlc: 0,
      web: 0,
      pdf: 0,
      general: 0,
    };
    for (const deck of userMediaDecks) {
      counts[deck.sourceType] = (counts[deck.sourceType] || 0) + 1;
    }
    return counts;
  }, [userMediaDecks]);

  // Filter user media decks by platform & search
  const filteredMediaDecks = useMemo(() => {
    let list = userMediaDecks.filter((d) => deckMatchesMediaCategory(d, mediaCategory));
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          d.subtitle.toLowerCase().includes(q) ||
          d.categoryLabel.toLowerCase().includes(q) ||
          d.words.some(
            (w) =>
              w.text.toLowerCase().includes(q) ||
              (w.translation || "").toLowerCase().includes(q),
          ),
      );
    }
    return list;
  }, [userMediaDecks, mediaCategory, searchQuery]);

  function getDeckWordKey(w: Word, idx: number) {
    return "id" in w && typeof w.id === "string" ? w.id : `${w.text}-${idx}`;
  }

  function isWordAlreadyStudied(w: Word): boolean {
    if (localStudiedIds.has(w.id)) return true;
    const hasStudied =
      (w.review_box ?? 0) > 0 ||
      (w.box ?? 0) > 0 ||
      Boolean(w.initial_learning_completed) ||
      (w.correct_count ?? 0) > 0;
    if (!hasStudied) return false;
    const dueStr = w.next_review_at || w.next_review;
    if (!dueStr) return true;
    const dueMs = Date.parse(dueStr);
    return !Number.isFinite(dueMs) || dueMs > Date.now();
  }

  function openPracticeSetup(deck: MediaDeck) {
    setPrimaryMode("easy");
    setOverrideKeys(new Set());
    setConfiguringDeck(deck);
  }

  function toggleWordOverride(key: string) {
    setOverrideKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function startConfiguredPractice() {
    if (!configuringDeck) return;
    // Practice the oldest saved word first. Keep the override keys tied to the
    // original array positions so sorting never changes which words are picked.
    const keyByWord = new Map<Word, string>();
    configuringDeck.words.forEach((w, idx) => keyByWord.set(w, getDeckWordKey(w, idx)));
    const allWords: Word[] = sortWordsOldestFirst(configuringDeck.words);

    const oppositeMode: "easy" | "hard" = primaryMode === "easy" ? "hard" : "easy";
    const primaryWords: Word[] = [];
    const oppositeWords: Word[] = [];

    const hasPendingInMedia = configuringDeck.words.some(
      (w) => !isWordAlreadyStudied(w),
    );

    for (const practiceWord of allWords) {
      if (hasPendingInMedia && isWordAlreadyStudied(practiceWord)) {
        continue;
      }
      const key = keyByWord.get(practiceWord) ?? getDeckWordKey(practiceWord, 0);
      if (overrideKeys.has(key)) {
        oppositeWords.push(practiceWord);
      } else {
        primaryWords.push(practiceWord);
      }
    }

    const queue: Array<{ mode: "easy" | "hard"; words: Word[]; allDeckWords?: Word[] }> = [];
    const enqueueSegment = (mode: "easy" | "hard", segmentWords: Word[]) => {
      if (segmentWords.length === 0) return;
      if (mode === "easy") {
        // Easy mode runs in 5-word batches: Multiple Choice -> Connect Words -> Write Translation
        for (let i = 0; i < segmentWords.length; i += 5) {
          queue.push({
            mode: "easy",
            words: segmentWords.slice(i, i + 5),
            allDeckWords: allWords,
          });
        }
      } else {
        queue.push({ mode: "hard", words: segmentWords, allDeckWords: allWords });
      }
    };

    enqueueSegment(primaryMode, primaryWords);
    enqueueSegment(oppositeMode, oppositeWords);
    if (queue.length === 0) return;

    setActivePracticeDeckId(configuringDeck.id);
    setActivePracticeTitle(configuringDeck.title);
    setConfiguringDeck(null);
    setPracticeQueue(queue);
  }

  function advancePracticeQueue() {
    fetchWords().then(setUserWords).catch(() => {});
    setPracticeQueue((prev) => {
      const completed = prev[0]?.words || [];
      if (completed.length > 0) {
        setLocalStudiedIds((prevIds) => {
          const nextIds = new Set(prevIds);
          for (const w of completed) nextIds.add(w.id);
          try {
            localStorage.setItem(
              "wordtap_decks_studied_ids_v1",
              JSON.stringify(Array.from(nextIds).slice(-1000)),
            );
          } catch {}
          return nextIds;
        });
      }
      const next = prev.slice(1);
      if (next.length === 0) {
        try {
          localStorage.removeItem("wordtap_decks_practice_queue_v1");
        } catch {}
        setSavedPracticeSession(null);
      }
      return next;
    });
  }

  function handlePracticeSingleWord(w: Word) {
    if (!inspectingDeck) return;
    const singleDeck: MediaDeck = {
      ...inspectingDeck,
      words: [w],
      wordCount: 1,
      subtitle: "1 word selected",
    };
    setInspectingDeck(null);
    setPracticingDeck(singleDeck);
  }

  async function handleSaveInspectWord(w: Word) {
    const cleanText = editWordText.trim();
    const cleanTrans = editWordTranslation.trim();
    if (!cleanText || !cleanTrans) return;
    setWordActionBusyId(w.id);
    setWordActionError(null);
    try {
      await updateWordDetails(w.id, { text: cleanText, translation: cleanTrans }, w);
      setUserWords((prev) =>
        prev.map((item) =>
          item.id === w.id ? { ...item, text: cleanText, translation: cleanTrans } : item,
        ),
      );
      setInspectingDeck((prev) => {
        if (!prev || !("wordCount" in prev)) return prev;
        return {
          ...prev,
          words: prev.words.map((item) =>
            item.id === w.id ? { ...item, text: cleanText, translation: cleanTrans } : item,
          ),
        };
      });
      setConfiguringDeck((prev) => {
        if (!prev || !("wordCount" in prev)) return prev;
        return {
          ...prev,
          words: prev.words.map((item) =>
            item.id === w.id ? { ...item, text: cleanText, translation: cleanTrans } : item,
          ),
        };
      });
      setEditingWordId(null);
    } catch (e: unknown) {
      setWordActionError(e instanceof Error ? e.message : "Could not update word.");
    } finally {
      setWordActionBusyId(null);
    }
  }

  async function handleDeleteInspectWord(w: Word) {
    setWordActionBusyId(w.id);
    setWordActionError(null);
    try {
      await deleteWord(w.id);
      setUserWords((prev) => prev.filter((item) => item.id !== w.id));
      setInspectingDeck((prev) => {
        if (!prev || !("wordCount" in prev)) return prev;
        const nextWords = prev.words.filter((item) => item.id !== w.id);
        if (nextWords.length === 0) return null;
        return {
          ...prev,
          words: nextWords,
          wordCount: nextWords.length,
          subtitle: `${nextWords.length} ${nextWords.length === 1 ? "word" : "words"} collected while watching`,
        };
      });
      setConfiguringDeck((prev) => {
        if (!prev || !("wordCount" in prev)) return prev;
        const nextWords = prev.words.filter((item) => item.id !== w.id);
        if (nextWords.length === 0) return null;
        return {
          ...prev,
          words: nextWords,
          wordCount: nextWords.length,
          subtitle: `${nextWords.length} ${nextWords.length === 1 ? "word" : "words"} collected while watching`,
        };
      });
      if (editingWordId === w.id) setEditingWordId(null);
    } catch (e: unknown) {
      setWordActionError(e instanceof Error ? e.message : "Could not delete word.");
    } finally {
      setWordActionBusyId(null);
    }
  }

  // Practice words for the single-word quick session
  const wordsForPractice = useMemo(() => {
    return practicingDeck ? practicingDeck.words : [];
  }, [practicingDeck]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Hero Header */}
      <div className="flex flex-col gap-3 text-center sm:text-left">
        <div className="inline-flex items-center gap-2 self-center sm:self-start rounded-full bg-subtitle/15 border border-subtitle/30 px-3 py-1 text-xs font-bold text-amber-800 dark:text-subtitle">
          <FilmIcon size={14} className="shrink-0" />
          <span>Authentic Entertainment Vocabulary</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-ink">
          Vocabulary Decks by Show, Book &amp; Media
        </h1>
        <p className="max-w-2xl text-sm sm:text-base text-muted leading-relaxed">
          Organize and practice the words you tapped while watching shows, movies, and YouTube videos — or while reading books and PDFs.
        </p>
      </div>

      {/* Resume Unfinished Practice Banner */}
      {savedPracticeSession && practiceQueue.length === 0 ? (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink truncate">
              Unfinished practice: {savedPracticeSession.title}
            </p>
            <p className="text-xs text-muted">
              {savedPracticeSession.queue.length}{" "}
              {savedPracticeSession.queue.length === 1 ? "step" : "steps"} remaining — saved automatically.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem("wordtap_decks_practice_queue_v1");
                } catch {}
                setSavedPracticeSession(null);
              }}
              className="btn btn-quiet min-h-10 px-3 text-xs font-semibold text-muted hover:text-ink cursor-pointer"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => {
                setActivePracticeDeckId(savedPracticeSession.deckId || "");
                setActivePracticeTitle(savedPracticeSession.title);
                setPracticeQueue(savedPracticeSession.queue);
              }}
              className="btn btn-primary min-h-10 px-4 text-xs font-bold cursor-pointer"
            >
              Resume Practice →
            </button>
          </div>
        </div>
      ) : null}

      {/* Filter and Search Bar */}
      <div className="flex min-w-0 flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Media Category Pills */}
        <SegmentedControl
            ariaLabel="Filter media decks"
            value={mediaCategory}
            onChange={setMediaCategory}
            options={[
              {
                value: "all",
                label: "All Sources",
                count: userMediaDecks.length,
              },
              {
                value: "pdf",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpenIcon size={13} className="shrink-0" />
                    <span>Books / PDF</span>
                  </span>
                ),
                count: mediaCategoryCounts.pdf,
              },
              {
                value: "netflix",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <TvIcon size={13} className="shrink-0" />
                    <span>Netflix</span>
                  </span>
                ),
                count: mediaCategoryCounts.netflix,
              },
              {
                value: "youtube",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <YoutubeIcon size={13} className="shrink-0" />
                    <span>YouTube</span>
                  </span>
                ),
                count: mediaCategoryCounts.youtube,
              },
              {
                value: "vlc",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <FilmIcon size={13} className="shrink-0" />
                    <span>VLC Player</span>
                  </span>
                ),
                count: mediaCategoryCounts.vlc,
              },
              {
                value: "web",
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <GlobeIcon size={13} className="shrink-0" />
                    <span>Web</span>
                  </span>
                ),
                count: mediaCategoryCounts.web,
              },
            ]}
          />
        {/* Search Input with Clear Button */}
        <div className="relative h-11 w-full shrink-0 sm:w-72">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search decks or words…"
            className="field h-full w-full py-0 ps-9 pe-8 text-xs sm:text-sm rounded-xl border border-line bg-surface/70 focus:bg-surface transition-colors"
            aria-label="Search decks"
          />
          <span className="absolute inset-y-0 start-3 flex items-center text-muted pointer-events-none">
            <SearchIcon size={14} />
          </span>
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink p-1 rounded-full cursor-pointer transition-colors"
              aria-label="Clear search"
            >
              <CloseIcon />
            </button>
          ) : null}
        </div>
      </div>

      {/* SKELETON LOADING STATE (Eliminates Cumulative Layout Shift) */}
      {loadingWords ? (
        <div className="grid gap-5 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="apple-card p-5 sm:p-6 flex flex-col justify-between gap-4 animate-pulse border border-line/60"
            >
              <div className="flex items-center justify-between">
                <div className="h-4 w-28 bg-line/60 rounded-full" />
                <div className="h-5 w-20 bg-line/50 rounded-full" />
              </div>
              <div className="space-y-2">
                <div className="h-6 w-3/4 bg-line/70 rounded-lg" />
                <div className="h-4 w-1/2 bg-line/50 rounded-lg" />
                <div className="h-4 w-full bg-line/40 rounded-lg" />
              </div>
              <div className="flex gap-2 pt-1">
                <div className="h-6 w-20 bg-line/50 rounded-md" />
                <div className="h-6 w-24 bg-line/50 rounded-md" />
                <div className="h-6 w-16 bg-line/50 rounded-md" />
              </div>
              <div className="flex justify-between items-center pt-4 border-t border-line/40">
                <div className="h-9 w-28 bg-line/50 rounded-lg" />
                <div className="h-9 w-24 bg-line/60 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* CONTENT: MY MEDIA DECKS */
        filteredMediaDecks.length > 0 ? (
          <div key={mediaCategory} className="grid gap-5 md:grid-cols-2">
            {filteredMediaDecks.map((deck) => (
              <div
                key={deck.id}
                className="apple-card relative flex flex-col justify-between overflow-hidden p-5 sm:p-6 transition-[color,background-color,border-color,opacity,transform,scale] hover:border-subtitle/50 shadow-xs"
              >
                {/* Top decorative gradient glow */}
                <div
                  className={`absolute inset-x-0 top-0 h-24 bg-gradient-to-b ${deck.gradient} pointer-events-none opacity-40`}
                />

                <div className="relative z-10 flex flex-col gap-3">
                  {/* Header tags */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-muted">
                      {getDeckCategoryIcon("", deck.sourceType)}
                      <span>{deck.categoryLabel}</span>
                    </span>
                    <span className="rounded-full bg-subtitle/15 border border-subtitle/30 px-2.5 py-0.5 text-[length:var(--text-label)] font-bold text-amber-900 dark:text-subtitle">
                      {deck.badge}
                    </span>
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-ink">{deck.title}</h2>
                    <p className="text-xs font-semibold text-amber-700 dark:text-subtitle">{deck.subtitle}</p>
                    <p className="mt-1.5 text-xs sm:text-sm text-muted line-clamp-2 leading-relaxed">
                      {deck.description}
                    </p>
                  </div>

                  {/* Sample word preview chips with interactive pronunciation */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {deck.words.slice(0, 4).map((w, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSpeak(w.text, ("src_lang" in w ? (w.src_lang as string) : "en") || "en");
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg border border-line/80 bg-surface/90 hover:bg-surface-elevated hover:border-subtitle/50 px-2.5 py-1 text-xs font-semibold text-ink cursor-pointer transition-[color,background-color,border-color,opacity,transform,scale] active:scale-95 ${
                          speakingWord === w.text ? "ring-2 ring-subtitle/60 border-subtitle bg-subtitle/10" : ""
                        }`}
                        title={`Click to listen: "${w.text}"`}
                      >
                        <span>{w.text}</span>
                        {w.translation ? (
                          <span className="text-[length:var(--text-label)] text-muted font-normal" dir="rtl">
                            ({w.translation})
                          </span>
                        ) : null}
                      </button>
                    ))}
                    {deck.words.length > 4 ? (
                      <button
                        type="button"
                        onClick={() => setInspectingDeck(deck)}
                        className="text-xs font-bold text-amber-700 dark:text-subtitle hover:underline cursor-pointer ps-1.5 py-1 inline-flex items-center"
                      >
                        +{deck.words.length - 4} more
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 border-t border-line/60 pt-4 mt-4">
                  <button
                    type="button"
                    onClick={() => setInspectingDeck(deck)}
                    className="btn btn-quiet min-h-11 px-3.5 text-[length:var(--text-control)] font-semibold cursor-pointer"
                  >
                    Preview Words
                  </button>

                  <button
                    type="button"
                    onClick={() => openPracticeSetup(deck)}
                    className="btn btn-primary min-h-11 px-4 text-[length:var(--text-control)] font-bold cursor-pointer inline-flex items-center gap-1.5 ms-auto"
                  >
                    <PlayIcon size={11} />
                    <span>Practice</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : searchQuery.trim() ? (
          /* Empty Search Results */
          <div className="apple-card flex flex-col items-center justify-center p-10 text-center">
            <SearchIcon size={28} className="text-muted mb-2 opacity-60" />
            <h3 className="font-bold text-ink text-base">No decks matching &ldquo;{searchQuery}&rdquo;</h3>
            <p className="text-xs text-muted mt-1 mb-4">Try searching for another word or clear your search query.</p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="btn btn-quiet border border-line text-xs font-semibold px-4 py-2 cursor-pointer"
            >
              Clear search
            </button>
          </div>
        ) : mediaCategory === "pdf" ? (
          /* Empty State for Book/PDF Decks */
          <div className="apple-card flex flex-col items-center justify-center p-8 sm:p-14 text-center">
            <div className="w-14 h-14 rounded-2xl bg-subtitle/15 border border-subtitle/30 flex items-center justify-center text-amber-700 dark:text-subtitle mb-4 shadow-sm">
              <BookOpenIcon size={28} />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-ink">
              No words saved from books yet
            </h3>
            <p className="max-w-md text-xs sm:text-sm text-muted mt-2 mb-6 leading-relaxed">
              Open a PDF or book in <strong>WordTap Reader</strong>, select any word, and it will be grouped here under the book&apos;s name.
            </p>
          </div>
        ) : (
          /* Empty State for Media Decks */
          <div className="apple-card flex flex-col items-center justify-center p-8 sm:p-14 text-center">
            <div className="w-14 h-14 rounded-2xl bg-subtitle/15 border border-subtitle/30 flex items-center justify-center text-amber-700 dark:text-subtitle mb-4 shadow-sm">
              <FilmIcon size={28} />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-ink">
              No words saved from shows or books yet
            </h3>
            <p className="max-w-md text-xs sm:text-sm text-muted mt-2 mb-6 leading-relaxed">
              Watch videos in <strong>WordTap VLC Player</strong>, Netflix, or YouTube — or read a PDF in WordTap Reader — and c…212 tokens truncated…>
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-subtitle/15 text-amber-700 dark:text-subtitle">
                    {getDeckCategoryIcon("", inspectingDeck.sourceType)}
                  </span>
                  <h2 id="modal-deck-title" className="text-xl font-extrabold text-ink tracking-tight">
                    {inspectingDeck.title}
                  </h2>
                </div>
                <p id="modal-deck-subtitle" className="text-xs sm:text-sm font-semibold text-amber-700 dark:text-subtitle">
                  {inspectingDeck.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingDeck(null)}
                className="rounded-full p-2 text-muted hover:bg-black/5 dark:hover:bg-white/10 hover:text-ink cursor-pointer transition-colors"
                aria-label="Close modal"
              >
                <CloseIcon />
              </button>
            </div>

            {/* Word List Scrollable */}
            {wordActionError ? (
              <div className="mt-3 rounded-xl border border-bad/40 bg-bad-soft px-3 py-2 text-xs text-bad-ink">
                {wordActionError}
              </div>
            ) : null}
            <div className="overflow-y-auto py-4 space-y-3 divide-y divide-line/40 focus:outline-none">
              {inspectingDeck.words.map((w, idx) => {
                const isUserWord = "id" in w && typeof w.id === "string";
                const wordId = isUserWord ? (w as Word).id : `${idx}`;
                const isEditing = isUserWord && editingWordId === wordId;
                const isBusy = isUserWord && wordActionBusyId === wordId;

                return (
                  <div key={wordId} className="pt-3.5 first:pt-0 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-extrabold text-ink text-base tracking-tight truncate">{w.text}</span>
                        {canSpeak() ? (
                          <button
                            type="button"
                            onClick={() => handleSpeak(w.text, ("src_lang" in w ? (w.src_lang as string) : "en") || "en")}
                            className={`p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-muted hover:text-ink cursor-pointer transition-colors ${
                              speakingWord === w.text ? "text-amber-700 dark:text-subtitle bg-subtitle/15" : ""
                            }`}
                            title="Listen pronunciation"
                          >
                            <SpeakerIcon size={14} />
                          </button>
                        ) : null}
                        {w.part_of_speech ? (
                          <span className="text-[length:var(--text-label)] font-bold text-amber-800 dark:text-subtitle bg-subtitle/15 px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0">
                            {w.part_of_speech}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-sm font-bold text-ink shrink-0" dir="rtl">
                        {w.translation}
                      </span>
                    </div>

                    {w.definition ? (
                      <p className="text-xs text-muted leading-relaxed">{w.definition}</p>
                    ) : null}

                    {w.sentence ? (
                      <div className="text-xs italic text-ink/80 bg-black/[0.02] dark:bg-white/[0.03] p-2.5 rounded-xl border border-line/50 leading-relaxed">
                        &ldquo;{w.sentence}&rdquo;{" "}
                        {w.source_title ? (
                          <span className="text-[length:var(--text-label)] text-muted not-italic font-medium">({w.source_title})</span>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Per-Word Actions: Practice (Primary), Edit (Quiet), Remove (Destructive Quiet) */}
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handlePracticeSingleWord(w)}
                        className="btn btn-primary min-h-11 px-3.5 py-1 text-[length:var(--text-control)] font-bold rounded-lg transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                        title={`Practice "${w.text}"`}
                      >
                        <PlayIcon size={11} />
                        <span>Practice</span>
                      </button>
                      {isUserWord ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              if (isEditing) {
                                setEditingWordId(null);
                              } else {
                                setEditingWordId(wordId);
                                setEditWordText(w.text);
                                setEditWordTranslation(w.translation || "");
                              }
                            }}
                            className={`btn min-h-11 px-3.5 py-1 text-[length:var(--text-control)] font-medium rounded-lg transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 ${
                              isEditing
                                ? "bg-subtitle text-subtitle-ink font-semibold shadow-xs"
                                : "btn-quiet text-muted hover:text-ink hover:bg-black/5 dark:hover:bg-white/10"
                            }`}
                            title={`Edit “${w.text}”`}
                            aria-label={`Edit “${w.text}”`}
                          >
                            <svg className="w-3.5 h-3.5 opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M12 20h9" />
                              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
                            </svg>
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteInspectWord(w as Word)}
                            className="btn btn-quiet min-h-11 min-w-11 px-3 py-1 text-[length:var(--text-control)] font-medium text-muted hover:text-bad hover:bg-bad/10 rounded-lg transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                            title={`Remove “${w.text}”`}
                            aria-label={`Delete “${w.text}”`}
                          >
                            <TrashIcon size={14} />
                            <span>Remove</span>
                          </button>
                        </>
                      ) : null}
                    </div>

                    {/* Inline Edit Form */}
                    {isEditing ? (
                      <div className="mt-1 rounded-xl border border-subtitle/40 bg-black/[0.03] dark:bg-white/[0.04] p-3 grid gap-2.5">
                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <div>
                            <label className="block text-[length:var(--text-label)] font-semibold text-muted mb-1">
                              Word
                            </label>
                            <input
                              type="text"
                              value={editWordText}
                              onChange={(e) => setEditWordText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void handleSaveInspectWord(w as Word);
                                } else if (e.key === "Escape") {
                                  setEditingWordId(null);
                                }
                              }}
                              className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-subtitle focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[length:var(--text-label)] font-semibold text-muted mb-1">
                              Translation
                            </label>
                            <input
                              type="text"
                              dir="auto"
                              value={editWordTranslation}
                              onChange={(e) => setEditWordTranslation(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void handleSaveInspectWord(w as Word);
                                } else if (e.key === "Escape") {
                                  setEditingWordId(null);
                                }
                              }}
                              className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-subtitle focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingWordId(null)}
                            className="btn btn-quiet px-3 py-1 text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || !editWordText.trim() || !editWordTranslation.trim()}
                            onClick={() => void handleSaveInspectWord(w as Word)}
                            className="btn btn-primary px-3 py-1 text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isBusy ? "Saving..." : "Save"}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setInspectingDeck(null)}
                className="btn btn-quiet min-h-11 px-4 text-[length:var(--text-control)] font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = inspectingDeck;
                  setInspectingDeck(null);
                  openPracticeSetup(target);
                }}
                className="btn btn-primary min-h-11 px-5 text-[length:var(--text-control)] font-bold cursor-pointer inline-flex items-center gap-2"
              >
                <PlayIcon size={12} />
                <span>Start Practice ({inspectingDeck.words.length} Words)</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Practice Mode Picker Modal (Easy vs Hard + Per-Word Override Selection) */}
      {configuringDeck ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-practice-setup-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setConfiguringDeck(null)}
        >
          <div
            className="apple-card relative flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden p-5 sm:p-7 shadow-2xl border border-line/80 dark:border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div className="space-y-1">
                <h2 id="modal-practice-setup-title" className="text-xl font-extrabold text-ink tracking-tight">
                  Choose Practice Mode
                </h2>
                <p className="text-xs sm:text-sm text-muted">
                  {configuringDeck.title} · {configuringDeck.words.length}{" "}
                  {configuringDeck.words.length === 1 ? "word" : "words"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfiguringDeck(null)}
                className="rounded-full p-2 text-muted hover:bg-black/5 dark:hover:bg-white/10 hover:text-ink cursor-pointer transition-colors"
                aria-label="Close modal"
              >
                <CloseIcon />
              </button>
            </div>

            {/* Resume Banner Inside Setup Modal if This Deck Has Unfinished Progress */}
            {savedPracticeSession &&
            (savedPracticeSession.deckId === configuringDeck.id ||
              savedPracticeSession.title === configuringDeck.title) ? (
              <div className="mt-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-ink">
                    Resume where you left off ({savedPracticeSession.queue.length}{" "}
                    {savedPracticeSession.queue.length === 1 ? "step" : "steps"} left)
                  </p>
                  <p className="text-[11px] text-muted">
                    Pick up from your saved step, or start a fresh session below.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActivePracticeDeckId(savedPracticeSession.deckId || configuringDeck.id);
                    setActivePracticeTitle(savedPracticeSession.title);
                    setConfiguringDeck(null);
                    setPracticeQueue(savedPracticeSession.queue);
                  }}
                  className="btn btn-primary min-h-10 px-4 text-xs font-bold cursor-pointer shrink-0"
                >
                  Resume →
                </button>
              </div>
            ) : null}

            {/* Mode Cards: Easy vs Hard */}
            <div className="grid gap-3 sm:grid-cols-2 pt-4">
              <button
                type="button"
                onClick={() => {
                  setPrimaryMode("easy");
                  setOverrideKeys(new Set());
                }}
                className={`flex flex-col items-start gap-1.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer ${
                  primaryMode === "easy"
                    ? "border-subtitle bg-subtitle/10 ring-2 ring-subtitle shadow-xs"
                    : "border-line bg-surface hover:border-subtitle/40"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-bold text-ink text-sm">Easy (Quick Review)</span>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center text-[length:var(--text-label)] font-bold ${
                      primaryMode === "easy" ? "bg-subtitle text-subtitle-ink border-subtitle" : "border-line"
                    }`}
                  >
                    {primaryMode === "easy" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted leading-relaxed">
                  5 words per batch: Multiple Choice, Connect Words, Listen &amp; Spell, and Write Translation.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPrimaryMode("hard");
                  setOverrideKeys(new Set());
                }}
                className={`flex flex-col items-start gap-1.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer ${
                  primaryMode === "hard"
                    ? "border-subtitle bg-subtitle/10 ring-2 ring-subtitle shadow-xs"
                    : "border-line bg-surface hover:border-subtitle/40"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-bold text-ink text-sm">Hard (Deep Learning)</span>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center text-[length:var(--text-label)] font-bold ${
                      primaryMode === "hard" ? "bg-subtitle text-subtitle-ink border-subtitle" : "border-line"
                    }`}
                  >
                    {primaryMode === "hard" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted leading-relaxed">
                  Full 4-stage flow: Understanding, Video Context, Your Sentence, and Schedule.
                </p>
              </button>
            </div>

            {/* Per-word Cross-Mode Override Selector */}
            <div className="pt-4 flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-muted">
                {primaryMode === "easy"
                  ? "Select any words you want to practice in Hard mode instead:"
                  : "Select any words you want to practice in Easy mode instead:"}
              </div>
              {overrideKeys.size > 0 ? (
                <button
                  type="button"
                  onClick={() => setOverrideKeys(new Set())}
                  className="text-xs font-semibold text-amber-700 dark:text-subtitle hover:underline cursor-pointer shrink-0"
                >
                  Reset ({overrideKeys.size})
                </button>
              ) : null}
            </div>

            <div className="mt-2 overflow-y-auto flex-1 divide-y divide-line/40 rounded-2xl border border-line bg-surface/60 px-3">
              {configuringDeck.words.map((w, idx) => {
                const key = getDeckWordKey(w, idx);
                const isOverridden = overrideKeys.has(key);

                const isMediaWord = "wordCount" in configuringDeck && "id" in w;
                const wordId = isMediaWord ? (w as Word).id : "";
                const isEditing = isMediaWord && editingWordId === wordId;
                const isBusy = isMediaWord && wordActionBusyId === wordId;

                return (
                  <div key={key} className="py-2.5 grid gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isOverridden}
                          onChange={() => toggleWordOverride(key)}
                          className="h-4 w-4 rounded border-line accent-[#facc3b] cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-ink text-sm truncate">{w.text}</span>
                            {isMediaWord && isWordAlreadyStudied(w as Word) ? (
                              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                                Studied
                              </span>
                            ) : null}
                          </div>
                          {w.translation ? (
                            <div className="text-xs text-muted truncate" dir="rtl">
                              {w.translation}
                            </div>
                          ) : null}
                        </div>
                      </label>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isMediaWord ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                if (isEditing) {
                                  setEditingWordId(null);
                                } else {
                                  setEditingWordId(wordId);
                                  setEditWordText(w.text);
                                  setEditWordTranslation(w.translation || "");
                                  setWordActionError(null);
                                }
                              }}
                              className="btn btn-quiet min-h-8 px-2 text-[11px] font-semibold text-muted hover:text-ink cursor-pointer"
                            >
                              {isEditing ? "Cancel" : "Edit"}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteInspectWord(w as Word)}
                              className="btn btn-quiet min-h-8 px-2 text-[11px] font-semibold text-muted hover:text-bad hover:bg-bad/10 cursor-pointer"
                            >
                              {isBusy ? "…" : "Delete"}
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="rounded-xl border border-subtitle/40 bg-black/[0.03] dark:bg-white/[0.04] p-2.5 grid gap-2">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            value={editWordText}
                            onChange={(e) => setEditWordText(e.target.value)}
                            placeholder="Word"
                            className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-subtitle focus:outline-none"
                          />
                          <input
                            type="text"
                            dir="auto"
                            value={editWordTranslation}
                            onChange={(e) => setEditWordTranslation(e.target.value)}
                            placeholder="Translation"
                            className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-subtitle focus:outline-none"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={isBusy || !editWordText.trim() || !editWordTranslation.trim()}
                            onClick={() => void handleSaveInspectWord(w as Word)}
                            className="btn btn-primary min-h-8 px-3 text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isBusy ? "Saving…" : "Save"}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 mt-4">
              <div className="text-xs text-muted">
                {(() => {
                  const total = configuringDeck.words.length;
                  const oppCount = overrideKeys.size;
                  const primCount = total - oppCount;
                  if (oppCount === 0) {
                    return `All ${total} ${total === 1 ? "word" : "words"} in ${primaryMode === "easy" ? "Easy" : "Hard"} mode`;
                  }
                  return primaryMode === "easy"
                    ? `${primCount} Easy · ${oppCount} Hard`
                    : `${primCount} Hard · ${oppCount} Easy`;
                })()}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfiguringDeck(null)}
                  className="btn btn-quiet min-h-11 px-4 text-[length:var(--text-control)] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={startConfiguredPractice}
                  className="btn btn-primary min-h-11 px-5 text-[length:var(--text-control)] font-bold cursor-pointer inline-flex items-center gap-2"
                >
                  <PlayIcon size={12} />
                  <span>Start Practice</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Queued Easy / Hard Practice Session Modal */}
      {practiceQueue.length > 0 ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPracticeQueue([]);
          }}
        >
          <div className="relative w-full max-w-4xl max-h-[94vh] overflow-y-auto rounded-3xl border border-line bg-bg shadow-2xl">
            {practiceQueue.length > 1 ? (
              <div className="px-5 pt-4 pb-1 flex items-center justify-between gap-2 text-xs font-semibold text-amber-800 dark:text-subtitle">
                <span>
                  Step 1 of {practiceQueue.length}:{" "}
                  {practiceQueue[0].mode === "easy" ? "Easy (Quick Review)" : "Hard (Deep Learning)"} ·{" "}
                  {practiceQueue[0].words.length} {practiceQueue[0].words.length === 1 ? "word" : "words"}
                </span>
                <span className="text-muted">
                  Next: {practiceQueue[1].mode === "easy" ? "Easy" : "Hard"} ({practiceQueue[1].words.length})
                </span>
              </div>
            ) : null}
            {practiceQueue[0].mode === "easy" ? (
              <ReviewSession
                key={`easy-${practiceQueue.length}-${practiceQueue[0].words.map((w) => w.id).join(",")}`}
                words={practiceQueue[0].words}
                allDeckWords={practiceQueue[0].allDeckWords}
                sessionSize={practiceQueue[0].words.length}
                ignoreEligibility={true}
                includeDictation={true}
                promptMode="translation"
                onClose={() => setPracticeQueue([])}
                onPracticeHard={(hardWords) => {
                  setPracticeQueue((prev) => {
                    const current = prev[0];
                    if (!current) return prev;

                    const hardIds = new Set(hardWords.map((word) => word.id));
                    const remainingEasyWords = prev
                      .slice(1)
                      .filter((step) => step.mode === "easy")
                      .flatMap((step) => step.words)
                      .filter((word) => !hardIds.has(word.id));
                    const easyQueue: typeof prev = [];
                    for (let i = 0; i < remainingEasyWords.length; i += 5) {
                      easyQueue.push({
                        mode: "easy",
                        words: remainingEasyWords.slice(i, i + 5),
                        allDeckWords: current.allDeckWords,
                      });
                    }

                    const hardQueue = hardWords.length > 0
                      ? [{
                          mode: "hard" as const,
                          words: hardWords,
                          allDeckWords: current.allDeckWords,
                        }]
                      : [];
                    const remainingHardQueue = prev
                      .slice(1)
                      .filter((step) => step.mode === "hard");

                    return [...hardQueue, ...easyQueue, ...remainingHardQueue];
                  });
                }}
                onReload={advancePracticeQueue}
              />
            ) : (
              <InteractiveLearningSession
                key={`hard-${practiceQueue.length}-${practiceQueue[0].words.length}`}
                words={practiceQueue[0].words}
                practiceSelectedWords
                onReload={advancePracticeQueue}
              />
            )}
          </div>
        </div>
      ) : null}

      {/* Quick Interactive Practice Modal (Single-Word Direct) */}
      {practicingDeck ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPracticingDeck(null);
          }}
        >
          <div className="relative w-full max-w-4xl max-h-[94vh] overflow-y-auto rounded-3xl border border-line bg-bg shadow-2xl">
            <InteractiveLearningSession
              words={wordsForPractice}
              onReload={() => {
                setPracticingDeck(null);
                fetchWords().then(setUserWords).catch(() => {});
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

