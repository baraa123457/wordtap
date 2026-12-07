"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  addCustomWord,
  bulkDeleteWords,
  deleteWord,
  deleteWordByText,
  setWordEasy,
  fetchWords,
  updateWordDetails,
  updateWordLanguage,
} from "@/lib/api";
import { getStoredSettings } from "@/lib/settings";
import { formatDueIn, wordStatus, type WordStatus } from "@/lib/format";
import { byMostMissed, isDrillWord } from "@/lib/drill";
import type { Word } from "@/lib/schemas";
import { canSpeak, speak } from "@/lib/speech";
import { useLoad } from "@/hooks/useLoad";
import { EmptyState, ErrorState, LoadingState } from "@/components/StateViews";
import { MasteryDots } from "@/components/MasteryDots";
import { SpeakerIcon } from "@/components/Icons";
import { POS_BADGES } from "@/components/TranslatorCard";
import { parseImportFile } from "@/lib/import";
import { SegmentedControl } from "@/components/SegmentedControl";

type Filter = "all" | WordStatus | "drill";
type SourceFilter = "all" | "subtitles" | "web" | "ocr" | "translator" | "app";

const SOURCE_FILTERS: { id: SourceFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "subtitles", label: "Subtitles" },
  { id: "app", label: "App" },
  { id: "web", label: "Web" },
  { id: "ocr", label: "OCR" },
  { id: "translator", label: "Translator" },
];

function SavedSource({ word }: { word: Word }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number; above: boolean } | null>(null);

  function cancelClose() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }

  function showPopup() {
    cancelClose();
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(360, window.innerWidth - 24);
    setPosition({
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
      top: rect.top > window.innerHeight / 2 ? rect.top - 8 : rect.bottom + 8,
      above: rect.top > window.innerHeight / 2,
    });
  }

  function scheduleClose() {
    cancelClose();
    closeTimer.current = setTimeout(() => setPosition(null), 180);
  }

  useEffect(() => {
    if (!position) return;
    function dismiss(event: Event) {
      if (event.type === "scroll" && popup.current?.contains(event.target as Node)) return;
      if (event.type === "keydown" && (event as KeyboardEvent).key !== "Escape") return;
      if (event.type === "pointerdown" && (trigger.current?.contains(event.target as Node) || popup.current?.contains(event.target as Node))) return;
      setPosition(null);
    }
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [position]);

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  let url: URL | undefined;
  try {
    const parsed = new URL(word.source_url || "");
    if (["https:", "http:"].includes(parsed.protocol)) url = parsed;
  } catch { /* Older and manually entered words can lack a web address. */ }
  const rawTitle = word.source_title || "";
  const quoted = rawTitle.match(/^"(.+)"\s*[-\u2013\u2014]\s*(.+)$/s);
  const title = quoted?.[2] || rawTitle || url?.hostname;
  const sentence = word.sentence || quoted?.[1];
  const host = url?.hostname || "";
  const youtube = /(^|\.)youtube\.com$|^youtu\.be$/.test(host);
  const netflix = /(^|\.)netflix\.com$/.test(host);
  const rawTime = youtube ? url?.searchParams.get("t") || url?.searchParams.get("start") : netflix ? url?.hash.match(/^#wordtap-time=(\d+)$/)?.[1] : null;
  const seconds = rawTime && /^\d+s?$/.test(rawTime) ? Number.parseInt(rawTime, 10) : null;
  const time = seconds === null ? "" : ` at ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const label = title ? `From ${title}` : sentence || "No source saved";
  const platform = youtube ? "YouTube" : netflix ? "Netflix" : host;
  return (
    <div className="mt-0.5 text-sm text-muted">
      <button ref={trigger} type="button" aria-expanded={Boolean(position)}
        onMouseEnter={showPopup} onMouseLeave={scheduleClose}
        onFocus={showPopup} onBlur={(event) => {
          if (!popup.current?.contains(event.relatedTarget)) scheduleClose();
        }}
        onClick={showPopup}
        className="block w-full truncate text-start underline decoration-dotted underline-offset-4">
        {label}{platform ? ` (${platform}${time})` : ""}
      </button>
      {sentence && sentence !== label && <span className="block truncate">{sentence}</span>}
      {word.times_seen > 1 && <span>Tapped {word.times_seen} times</span>}
      {position && createPortal(
        <div ref={popup} role="region" aria-label="Word source"
          onMouseEnter={cancelClose} onMouseLeave={scheduleClose}
          onFocus={cancelClose} onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) scheduleClose();
          }}
          style={{ left: position.left, top: position.top, transform: position.above ? "translateY(-100%)" : undefined }}
          className="fixed z-[100] w-[360px] max-w-[calc(100vw-24px)] max-h-[40vh] overflow-auto rounded-xl border border-line bg-surface p-4 text-sm text-ink shadow-xl">
          <p className="font-semibold break-words">{title || "Original context"}</p>
          {platform && <p className="mt-1 text-muted">{platform}{time}</p>}
          {sentence && <p className="mt-2 break-words whitespace-pre-wrap">{sentence}</p>}
          {url && <a href={url.href} target="_blank" rel="noopener noreferrer"
            className="mt-3 inline-block font-semibold underline underline-offset-4">
            {youtube || netflix ? "Open video" : "Open original page"} &rarr;
          </a>}
        </div>, document.body)}
    </div>
  );
}

function inferWordSource(w: Word): Exclude<SourceFilter, "all"> {
  const title = (w.source_title || "").toLowerCase();
  const url = (w.source_url || "").toLowerCase();

  // Desktop App / VLC Companion Player
  if (
    url === "wordtap-vlc-player" ||
    url.includes("wordtap-player") ||
    url.includes("desktop") ||
    url.startsWith("file://") ||
    title.includes("vlc") ||
    title.includes("wordtap app") ||
    title.includes("desktop player") ||
    /\.(mkv|mp4|avi|mov|m4v|ts|flv|webm)\b/i.test(title) ||
    /\.(mkv|mp4|avi|mov|m4v|ts|flv|webm)\b/i.test(url)
  ) {
    return "app";
  }

  if (title.includes("ocr") || title.includes("screen capture")) return "ocr";
  if (title === "translator") return "translator";
  if (
    url.includes("youtube.com") ||
    url.includes("netflix.com") ||
    url.includes("primevideo.com") ||
    url.includes("disneyplus.com") ||
    url.includes("udemy.com") ||
    url.includes("coursera.org") ||
    url.includes("ted.com") ||
    title.includes("youtube") ||
    title.includes("netflix") ||
    Boolean(w.sentence && w.sentence.trim())
  ) {
    return "subtitles";
  }
  return url ? "web" : "translator";
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob(["\uFEFF" + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(val: string): string {
  return `"${(val || "").replace(/"/g, '""')}"`;
}

function exportWordsCsv(list: Word[]) {
  const header = "Word,Translation,SourceLang,TargetLang,Box,Sentence,SourceTitle,SourceURL";
  const rows = list.map((w) =>
    [
      w.text,
      w.translation,
      w.src_lang,
      w.target_lang,
      String(w.box),
      w.sentence || "",
      w.source_title || "",
      w.source_url || "",
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  downloadTextFile(
    `wordtap-words-${new Date().toISOString().slice(0, 10)}.csv`,
    [header, ...rows].join("\n"),
    "text/csv;charset=utf-8",
  );
}

function exportWordsAnkiTsv(list: Word[]) {
  const rows = list.map((w) => {
    const clean = (s: string) => (s || "").replace(/[\t\r\n]+/g, " ").trim();
    const note = clean(w.sentence || w.source_title || "");
    return `${clean(w.text)}\t${clean(w.translation)}\t${note}`;
  });
  downloadTextFile(
    `wordtap-anki-${new Date().toISOString().slice(0, 10)}.tsv`,
    rows.join("\n"),
    "text/tab-separated-values;charset=utf-8",
  );
}

const FILTERS: { id: Filter; label: string; shortLabel: string }[] = [
  { id: "all", label: "All", shortLabel: "All" },
  { id: "due", label: "Ready to review", shortLabel: "Due" },
  { id: "learning", label: "Learning", shortLabel: "Learning" },
  { id: "mastered", label: "Mastered", shortLabel: "Mastered" },
  // Not a learning status: the words that keep coming back wrong.
  { id: "drill", label: "Drill words", shortLabel: "Drill" },
];

const LANG_LABELS: Record<string, string> = {
  en: "English",
  de: "German",
  fr: "French",
  es: "Spanish",
  it: "Italian",
  pt: "Portuguese",
  tr: "Turkish",
  ru: "Russian",
  ar: "Arabic",
  fa: "Persian",
  ja: "Japanese",
  ko: "Korean",
  zh: "Chinese",
  nl: "Dutch",
  pl: "Polish",
  sv: "Swedish",
  hi: "Hindi",
  id: "Indonesian",
  auto: "Other",
};

export default function WordsPage() {
  const { state, reload, setData } = useLoad(fetchWords);
  const [query, setQuery] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q) setQuery(q);
    // Deep links from the dashboard: /words?filter=drill lists the missed words.
    const selected = params.get("filter");
    if (FILTERS.some((f) => f.id === selected)) setFilter(selected as Filter);
  }, []);
  const [filter, setFilter] = useState<Filter>("all");
  const [langFilter, setLangFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(50);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editTranslation, setEditTranslation] = useState("");

  const [showAddForm, setShowAddForm] = useState(false);
  const [newText, setNewText] = useState("");
  const [newTranslation, setNewTranslation] = useState("");
  const manualTranslationRef = useRef(false);
  const [newLang, setNewLang] = useState("en");
  const [detectedPos, setDetectedPos] = useState<string | null>(null);
  const [addBusy, setAddBusy] = useState(false);

  // Export & Import menu state
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showImportMenu, setShowImportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const importMenuRef = useRef<HTMLDivElement>(null);

  // Import state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
      if (importMenuRef.current && !importMenuRef.current.contains(event.target as Node)) {
        setShowImportMenu(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setShowExportMenu(false);
        setShowImportMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportBusy(true);
    setImportStatus("Reading file…");
    try {
      const text = await file.text();
      const rows = parseImportFile(text);
      if (rows.length === 0) {
        setImportStatus("No valid words found in file. Format as CSV, TSV (Anki), or 'Word - Translation'.");
        return;
      }

      setImportStatus(`Importing ${rows.length} word${rows.length === 1 ? "" : "s"}…`);
      let successCount = 0;

      for (const row of rows) {
        try {
          const isTextArabic = /[\u0600-\u06FF]/.test(row.text);
          const isTransArabic = /[\u0600-\u06FF]/.test(row.translation);

          let text = row.text;
          let translation = row.translation;
          let src_lang = row.src_lang || "en";
          let target_lang = row.target_lang || "ar";

          // If imported with Arabic as the word and English as translation, swap so English is learned
          if (isTextArabic && !isTransArabic) {
            text = row.translation;
            translation = row.text;
            src_lang = "en";
            target_lang = "ar";
          }

          await addCustomWord(
            text,
            translation,
            src_lang,
            target_lang,
            row.source_title || "Imported deck",
            "",
            row.sentence || ""
          );
          successCount++;
        } catch {
          // continue with next word
        }
      }

      setImportStatus(`Successfully imported ${successCount} word${successCount === 1 ? "" : "s"}!`);
      await reload();
      setTimeout(() => setImportStatus(null), 5000);
    } catch (err: unknown) {
      setImportStatus(err instanceof Error ? err.message : "Failed to parse import file.");
    } finally {
      setImportBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  // Auto-detect translation and part-of-speech when typing in Add Word form
  useEffect(() => {
    if (!showAddForm || !newText.trim() || newText.trim().length < 2) {
      setDetectedPos(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const target = getStoredSettings().targetLang || "ar";
        const res = await fetch(
          `/api/translate?text=${encodeURIComponent(newText.trim())}&src=${newLang}&target=${encodeURIComponent(target)}`,
        );
        if (res.ok && !cancelled) {
          const data = await res.json();
          if (data.primaryPartOfSpeech) {
            setDetectedPos(data.primaryPartOfSpeech);
          }
          if (data.translation && !manualTranslationRef.current) {
            setNewTranslation(data.translation);
          }
        }
      } catch {
        // ignore auto-detect error
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [newText, newLang, showAddForm]);

  const words = state.status === "ready" ? state.data : null;

  // Broadcast all saved words to active extension scripts & local cache
  useEffect(() => {
    if (words && Array.isArray(words)) {
      const payload = words.map((w) => ({
        text: w.text,
        translation: w.translation,
        src: w.src_lang,
        target: w.target_lang,
      }));
      try {
        localStorage.setItem("wordtap_cached_words", JSON.stringify(payload));
      } catch {}
      if (typeof window !== "undefined") {
        window.postMessage({ type: "wordtap:words-synced", words: payload }, "*");
        window.dispatchEvent(new CustomEvent("wordtap_words_synced", { detail: { words: payload } }));
      }
    }
  }, [words]);

  const languageTabs = useMemo(() => {
    if (!words) return [];
    const counts = new Map<string, number>();
    for (const w of words) {
      const code = (w.src_lang || "auto").toLowerCase();
      // When native language is Arabic, Arabic is never a foreign language being studied
      if (code === "ar") continue;
      counts.set(code, (counts.get(code) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([code, count]) => ({
      id: code,
      label: LANG_LABELS[code] || code.toUpperCase(),
      shortLabel: code.toUpperCase(),
      count,
    }));
  }, [words]);

  const sourceCounts = useMemo(() => {
    const counts = new Map<SourceFilter, number>();
    if (!words) return counts;
    for (const w of words) {
      const s = inferWordSource(w);
      counts.set(s, (counts.get(s) || 0) + 1);
    }
    return counts;
  }, [words]);

  const drillCount = useMemo(
    () => (words ? words.filter(isDrillWord).length : 0),
    [words],
  );

  const visible = useMemo(() => {
    if (!words) return [];
    const q = query.trim().toLowerCase();
    const now = new Date();
    const matches = words.filter((w) => {
      if (langFilter !== "all" && (w.src_lang || "auto").toLowerCase() !== langFilter) return false;
      if (sourceFilter !== "all" && inferWordSource(w) !== sourceFilter) return false;
      if (filter === "drill") {
        // Words that keep coming back wrong, regardless of learning box.
        if (!isDrillWord(w)) return false;
      } else if (filter !== "all" && wordStatus(w.box, w.next_review, now) !== filter) {
        return false;
      }
      return (
        q === "" ||
        w.text.toLowerCase().includes(q) ||
        w.translation.toLowerCase().includes(q) ||
        (w.sentence && w.sentence.toLowerCase().includes(q))
      );
    });
    // A drill list is only useful worst first.
    return filter === "drill" ? matches.sort(byMostMissed) : matches;
  }, [words, query, filter, langFilter, sourceFilter]);

  const visibleSlice = useMemo(() => visible.slice(0, visibleLimit), [visible, visibleLimit]);

  if (state.status === "loading") return <LoadingState label="Loading your words…" />;
  if (state.status === "error") return <ErrorState message={state.message} onRetry={reload} />;

  const all = state.data;

  async function remove(word: Word) {
    setBusyId(word.id);
    setActionError(null);
    try {
      await deleteWord(word.id);
      await deleteWordByText(word.text, word.src_lang).catch(() => {});
      setData(all.filter((w) => w.id !== word.id));
      setConfirmId(null);

      // Record tombstone in localStorage so the extension immediately purges it
      try {
        const raw = localStorage.getItem("wordtap_deleted_words");
        const list = raw ? JSON.parse(raw) : [];
        if (Array.isArray(list)) {
          list.push({ text: word.text, srcLang: word.src_lang });
          if (list.length > 200) list.shift();
          localStorage.setItem("wordtap_deleted_words", JSON.stringify(list));
        }
      } catch {}

      // Broadcast to any active extension scripts
      if (typeof window !== "undefined") {
        window.postMessage(
          {
            type: "wordtap:word-deleted",
            text: word.text,
            srcLang: word.src_lang,
          },
          "*",
        );
        window.dispatchEvent(
          new CustomEvent("wordtap_word_deleted", {
            detail: { text: word.text, srcLang: word.src_lang },
          }),
        );
      }
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not delete the word.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleLanguageChange(word: Word, newLang: string) {
    if (!words) return;
    setBusyId(word.id);
    setActionError(null);
    const prevWords = all;
    setData(all.map((item) => (item.id === word.id ? { ...item, src_lang: newLang } : item)));
    try {
      await updateWordLanguage(word.id, newLang, word);
      await reload();
    } catch (e) {
      setData(prevWords);
      setActionError(e instanceof Error ? e.message : "Could not update word language.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveWordDetails(word: Word) {
    let cleanT = editText.trim();
    let cleanTr = editTranslation.trim();
    if (!cleanT || !cleanTr) return;

    const isTextArabic = /[\u0600-\u06FF]/.test(cleanT);
    const isTransArabic = /[\u0600-\u06FF]/.test(cleanTr);
    const isTransLatin = /[a-zA-Z]/.test(cleanTr);
    if (isTextArabic && isTransLatin && !isTransArabic) {
      const temp = cleanT;
      cleanT = cleanTr;
      cleanTr = temp;
    }

    if (cleanT === word.text && cleanTr === word.translation) {
      setEditingId(null);
      return;
    }
    setBusyId(word.id);
    setActionError(null);
    const prevWords = all;
    setData(
      all.map((item) =>
        item.id === word.id ? { ...item, text: cleanT, translation: cleanTr } : item
      )
    );
    try {
      await updateWordDetails(word.id, { text: cleanT, translation: cleanTr }, word);
      setEditingId(null);
    } catch (e) {
      setData(prevWords);
      setActionError(e instanceof Error ? e.message : "Could not update word.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddWord(e: React.FormEvent) {
    e.preventDefault();
    if (!newText.trim() || !newTranslation.trim()) return;
    setAddBusy(true);
    setActionError(null);
    try {
      const isInputArabic = /[\u0600-\u06FF]/.test(newText.trim());
      const isTransArabic = /[\u0600-\u06FF]/.test(newTranslation.trim());

      let wordToSave = newText.trim();
      let transToSave = newTranslation.trim();
      let srcLangToSave = newLang;

      // If user typed Arabic in the word box and English in translation box, auto-swap them
      if (isInputArabic && !isTransArabic) {
        wordToSave = newTranslation.trim();
        transToSave = newText.trim();
        srcLangToSave = "en";
      }

      const target = getStoredSettings().targetLang || "ar";
      await addCustomWord(wordToSave, transToSave, srcLangToSave, target);
      setNewText("");
      setNewTranslation("");
      manualTranslationRef.current = false;
      setShowAddForm(false);
      await reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not add word.");
    } finally {
      setAddBusy(false);
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    setActionError(null);
    const removing = all.filter((w) => selectedIds.has(w.id));
    try {
      await bulkDeleteWords(ids);
      setData(all.filter((w) => !selectedIds.has(w.id)));
      setSelectedIds(new Set());
      setSelectMode(false);
      try {
        const raw = localStorage.getItem("wordtap_deleted_words");
        const list = raw ? JSON.parse(raw) : [];
        if (Array.isArray(list)) {
          for (const w of removing) {
            list.push({ text: w.text, srcLang: w.src_lang });
          }
          localStorage.setItem("wordtap_deleted_words", JSON.stringify(list.slice(-200)));
        }
      } catch {}
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not delete selected words.");
    } finally {
      setBulkBusy(false);
    }
  }

  const now = new Date();
  const exportSource = visible.length > 0 ? visible : all;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
          My words ({visible.length}
          {langFilter !== "all" ? ` · ${LANG_LABELS[langFilter] || langFilter}` : ""})
        </h1>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Unified Export Menu */}
          {all.length > 0 ? (
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setShowExportMenu((v) => !v);
                  setShowImportMenu(false);
                }}
                className="btn min-h-11 px-3.5 py-2 text-[length:var(--text-control)] font-semibold flex items-center gap-1.5"
                title="Export your vocabulary"
                aria-haspopup="menu"
                aria-expanded={showExportMenu}
              >
                <span>Export</span>
                <svg
                  className={`w-3 h-3 text-muted transition-transform duration-150 ${showExportMenu ? "rotate-180" : ""}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {showExportMenu && (
                <div
                  role="menu"
                  className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-44 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-1 shadow-xl z-30 animate-in fade-in zoom-in-95"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      exportWordsCsv(exportSource);
                      setShowExportMenu(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-[length:var(--text-control)] font-medium text-ink hover:bg-subtitle/15 rounded-lg transition-colors text-left min-h-11"
                  >
                    <span className="font-semibold">.csv</span>
                    <span className="text-[length:var(--text-label)] text-muted">Spreadsheet</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      exportWordsAnkiTsv(exportSource);
                      setShowExportMenu(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-[length:var(--text-control)] font-medium text-ink hover:bg-subtitle/15 rounded-lg transition-colors text-left min-h-11"
                  >
                    <span className="font-semibold">.tsv</span>
                    <span className="text-[length:var(--text-label)] text-muted">Anki Deck</span>
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {/* Unified Import Menu */}
          <div className="relative" ref={importMenuRef}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={importBusy}
              onClick={() => {
                setShowImportMenu((v) => !v);
                setShowExportMenu(false);
              }}
              className="btn min-h-11 px-3.5 py-2 text-[length:var(--text-control)] font-semibold flex items-center gap-1.5"
              title="Import vocabulary from file"
              aria-haspopup="menu"
              aria-expanded={showImportMenu}
            >
              <span>{importBusy ? "Importing…" : "Import"}</span>
              <svg
                className={`w-3 h-3 text-muted transition-transform duration-150 ${showImportMenu ? "rotate-180" : ""}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {showImportMenu && (
              <div
                role="menu"
                className="absolute right-0 sm:left-auto sm:right-0 mt-1.5 w-44 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-1 shadow-xl z-30 animate-in fade-in zoom-in-95"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (fileInputRef.current) {
                      fileInputRef.current.accept = ".csv";
                      fileInputRef.current.click();
                    }
                    setShowImportMenu(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 text-[length:var(--text-control)] font-medium text-ink hover:bg-subtitle/15 rounded-lg transition-colors text-left min-h-11"
                >
                  <span className="font-semibold">.csv</span>
                  <span className="text-[length:var(--text-label)] text-muted">Spreadsheet</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (fileInputRef.current) {
                      fileInputRef.current.accept = ".tsv,.txt";
                      fileInputRef.current.click();
                    }
                    setShowImportMenu(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 text-[length:var(--text-control)] font-medium text-ink hover:bg-subtitle/15 rounded-lg transition-colors text-left min-h-11"
                >
                  <span className="font-semibold">.tsv</span>
                  <span className="text-[length:var(--text-label)] text-muted">Anki (.tsv)</span>
                </button>
              </div>
            )}
          </div>
          {all.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSelectMode((v) => !v);
                setSelectedIds(new Set());
              }}
              className={`btn min-h-11 px-3.5 py-2 text-[length:var(--text-control)] font-semibold ${selectMode ? "bg-subtitle/15 border-subtitle text-ink" : ""}`}
            >
              {selectMode ? "Done selecting" : "Select"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setShowAddForm((prev) => !prev);
              manualTranslationRef.current = false;
            }}
            className="btn min-h-11 px-3.5 py-2 text-[length:var(--text-control)] font-semibold"
          >
            {showAddForm ? "Cancel" : "+ Add word"}
          </button>
          {all.length > 0 ? (
            <Link
              href={langFilter !== "all" ? `/practice?lang=${langFilter}` : "/practice"}
              className="btn btn-primary min-h-11 px-4 py-2 text-[length:var(--text-control)] font-bold shadow-xs"
            >
              {langFilter !== "all" ? `Practice ${LANG_LABELS[langFilter] || langFilter}` : "Start practice"}
            </Link>
          ) : null}
        </div>
      </div>

      {importStatus ? (
        <div className="rounded-xl border border-subtitle/40 bg-subtitle/15 px-4 py-2.5 text-xs font-semibold text-ink flex items-center justify-between animate-in fade-in">
          <span>{importStatus}</span>
          <button
            type="button"
            onClick={() => setImportStatus(null)}
            className="text-muted hover:text-ink text-[length:var(--text-control)] min-h-11 inline-flex items-center underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {selectMode ? (
        <div className="apple-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-subtitle/10 border-subtitle/30">
          <div className="flex items-center gap-3 text-xs sm:text-sm font-semibold text-ink">
            <span>{selectedIds.size} selected</span>
            <button
              type="button"
              className="text-[length:var(--text-control)] underline underline-offset-2 text-muted hover:text-ink cursor-pointer min-h-11 inline-flex items-center"
              onClick={() =>
                setSelectedIds(
                  selectedIds.size === visible.length
                    ? new Set()
                    : new Set(visible.map((w) => w.id)),
                )
              }
            >
              {selectedIds.size === visible.length && visible.length > 0 ? "Clear selection" : `Select all (${visible.length})`}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.size > 0 ? (
              <>
                <Link
                  href={`/practice?ids=${encodeURIComponent(Array.from(selectedIds).join(","))}`}
                  className="btn btn-primary min-h-11 px-4 py-2 text-[length:var(--text-control)] font-semibold"
                >
                  Practice selected ({selectedIds.size})
                </Link>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkDelete()}
                  className="btn btn-bad min-h-11 px-4 py-2 text-[length:var(--text-control)] font-semibold"
                >
                  {bulkBusy ? "Deleting…" : `Delete selected (${selectedIds.size})`}
                </button>
              </>
            ) : (
              <span className="text-xs text-muted">Tap words below to select them.</span>
            )}
          </div>
        </div>
      ) : null}

      {showAddForm ? (
        <form onSubmit={handleAddWord} className="grid gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm animate-in fade-in">
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]">
            <input
              className="field"
              type="text"
              aria-label="New word"
              placeholder="Word (e.g. breadth or inherit)"
              value={newText}
              onChange={(e) => {
                setNewText(e.target.value);
                if (!e.target.value.trim()) {
                  manualTranslationRef.current = false;
                }
              }}
              required
            />
            <input
              className="field"
              type="text"
              aria-label="Translation"
              placeholder="Translation (e.g. اتساع or يرث)"
              value={newTranslation}
              onChange={(e) => {
                manualTranslationRef.current = e.target.value.trim().length > 0;
                setNewTranslation(e.target.value);
              }}
              required
            />
            <select
              className="field"
              aria-label="Source language"
              value={newLang}
              onChange={(e) => setNewLang(e.target.value)}
            >
              <option value="en">English (EN)</option>
              <option value="de">German (DE)</option>
              <option value="fr">French (FR)</option>
              <option value="es">Spanish (ES)</option>
              <option value="it">Italian (IT)</option>
              <option value="tr">Turkish (TR)</option>
              <option value="ru">Russian (RU)</option>
              <option value="ar">Arabic (AR)</option>
            </select>
            <button type="submit" className="btn btn-primary" disabled={addBusy}>
              {addBusy ? "Adding…" : "Save word"}
            </button>
          </div>
          {detectedPos ? (
            <div className="flex items-center gap-2 text-xs text-muted pt-1 border-t border-line/40">
              <span className="font-medium">Detected Word Type / نوع الكلمة:</span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                  POS_BADGES[detectedPos.toLowerCase()]?.badge ||
                  "bg-subtitle/15 text-subtitle-edge dark:text-subtitle border-subtitle/30"
                }`}
              >
                <span>{POS_BADGES[detectedPos.toLowerCase()]?.en || detectedPos}</span>
                <span className="opacity-75 font-normal text-[length:var(--text-label)]">
                  · {POS_BADGES[detectedPos.toLowerCase()]?.ar || detectedPos}
                </span>
              </span>
            </div>
          ) : null}
        </form>
      ) : null}

      {languageTabs.length > 1 || sourceCounts.size > 1 ? (
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-4 max-w-full min-w-0">
          {languageTabs.length > 1 ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 max-w-full min-w-0">
              <span className="text-[length:var(--text-label)] font-semibold text-muted shrink-0">Language:</span>
              <SegmentedControl
                ariaLabel="Filter words by language"
                value={langFilter}
                onChange={setLangFilter}
                options={[
                  { value: "all", label: `All (${words?.length || 0})` },
                  ...languageTabs.map((l) => ({
                    value: l.id,
                    label: `${l.label} (${l.count})`,
                  })),
                ]}
              />
            </div>
          ) : null}

          {all.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 max-w-full min-w-0">
              <span className="text-[length:var(--text-label)] font-semibold text-muted shrink-0">Source:</span>
              <SegmentedControl
                ariaLabel="Filter words by source"
                value={sourceFilter}
                onChange={(val) => setSourceFilter(val as SourceFilter)}
                options={SOURCE_FILTERS.map((sf) => ({
                  value: sf.id,
                  label: sf.label,
                }))}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {all.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="relative">
            <svg
              aria-hidden="true"
              className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              className="field pl-10"
              type="search"
              placeholder="Search words or translations..."
              aria-label="Search words"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="py-1 max-w-full min-w-0">
            <SegmentedControl
              ariaLabel="Filter words by learning status"
              value={filter}
              onChange={(v) => setFilter(v as typeof filter)}
              options={FILTERS.map((f) => ({
                value: f.id,
                label: (
                  <>
                    <span className="hidden md:inline">{f.label}</span>
                    <span className="md:hidden">{f.shortLabel}</span>
                  </>
                ),
                count: f.id === "drill" ? drillCount : undefined,
              }))}
            />
          </div>
        </div>
      ) : null}

      {actionError ? (
        <p role="alert" className="rounded-xl bg-bad-soft px-4 py-3 text-bad">
          {actionError}
        </p>
      ) : null}

      {all.length === 0 ? (
        <EmptyState
          title="No words yet"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="btn btn-primary"
              >
                + Add your first word
              </button>
              <Link href="/extension" className="btn">
                Set up the extension
              </Link>
            </div>
          }
        >
          Words you tap in subtitles appear here automatically — or add and import words anytime above.
        </EmptyState>
      ) : visible.length === 0 ? (
        filter === "drill" ? (
          <EmptyState title="No drill words">
            Words you miss during practice land here, so you can review just those.
          </EmptyState>
        ) : (
          <EmptyState title="No matches">Try a different search or filter.</EmptyState>
        )
      ) : (
        <>
          <ul className="apple-card divide-y divide-line/50 overflow-hidden">
            {visibleSlice.map((w) => {
              const status = wordStatus(w.box, w.next_review, now);
              const isChecked = selectedIds.has(w.id);
              return (
                <li
                  key={w.id}
                  className={`grid gap-3 px-4 py-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)_auto] lg:items-center lg:gap-5 hover:bg-black/[0.015] dark:hover:bg-white/[0.015] transition-colors ${
                    isChecked ? "bg-subtitle/10" : ""
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {selectMode ? (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelected(w.id)}
                        aria-label={`Select ${w.text}`}
                        className="h-4 w-4 rounded border-line accent-subtitle cursor-pointer shrink-0"
                      />
                    ) : null}
                    <div className="relative shrink-0">
                    <select
                      value={(w.src_lang || "auto").toLowerCase()}
                      title="Click to change language"
                      aria-label={`Language for ${w.text}`}
                      onChange={(e) => void handleLanguageChange(w, e.target.value)}
                      disabled={busyId === w.id}
                      className="cursor-pointer appearance-none rounded-md border border-line bg-surface px-2.5 py-1 pr-5 text-[length:var(--text-control)] min-h-11 font-bold uppercase tracking-wider text-muted transition-colors hover:border-muted hover:text-ink focus:outline-none focus:ring-1 focus:ring-focus disabled:opacity-50"
                      style={{
                        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 24 24' fill='none' stroke='%235a6082' stroke-width='3'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
                        backgroundRepeat: "no-repeat",
                        backgroundPosition: "right 3px center",
                      }}
                    >
                      {w.src_lang && !["de", "en", "fr", "es", "it", "pt", "tr", "ru", "ja", "ko", "zh", "auto"].includes(w.src_lang.toLowerCase()) && (
                        <option value={w.src_lang.toLowerCase()}>{w.src_lang.toUpperCase()}</option>
                      )}
                      <option value="de">DE</option>
                      <option value="en">EN</option>
                      <option value="fr">FR</option>
                      <option value="es">ES</option>
                      <option value="it">IT</option>
                      <option value="pt">PT</option>
                      <option value="tr">TR</option>
                      <option value="ru">RU</option>
                      <option value="ja">JA</option>
                      <option value="ko">KO</option>
                      <option value="zh">ZH</option>
                      <option value="auto">AUTO</option>
                    </select>
                  </div>
                  <bdi className="min-w-0 break-words text-lg font-semibold">{w.text}</bdi>
                  {canSpeak() && w.src_lang !== "auto" ? (
                    <button
                      type="button"
                      className="btn btn-quiet min-h-8 shrink-0 px-2 py-0.5"
                      aria-label={`Hear “${w.text}”`}
                      onClick={() => speak(w.text, w.src_lang)}
                    >
                      <SpeakerIcon />
                    </button>
                  ) : null}
                </div>
                <div className="min-w-0 overflow-hidden">
                  <p className="break-words text-lg">
                    <bdi>{w.translation}</bdi>
                  </p>
                  <SavedSource word={w} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2.5 lg:flex-col lg:items-end lg:gap-2 min-w-0">
                  <span className="grid justify-items-start gap-1 text-sm text-muted lg:justify-items-end">
                    <MasteryDots box={w.box} />
                    <span>
                      {status === "due"
                        ? "Ready to review"
                        : status === "mastered"
                          ? "Mastered"
                          : `Review ${formatDueIn(w.next_review, now)}`}
                    </span>
                  </span>
                  {confirmId === w.id ? (
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn btn-bad min-h-9 px-3 py-1 text-sm font-semibold cursor-pointer"
                        disabled={busyId === w.id}
                        onClick={() => void remove(w)}
                      >
                        {busyId === w.id ? "Deleting…" : "Delete"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-quiet min-h-9 px-3 py-1 text-sm cursor-pointer"
                        onClick={() => setConfirmId(null)}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Link
                        href={`/practice?wordId=${encodeURIComponent(w.id)}`}
                        className="btn btn-primary min-h-11 px-3.5 py-1 text-[length:var(--text-control)] font-bold rounded-lg transition-all cursor-pointer"
                        title={`Learn "${w.text}" (4-Stage Interactive Flow)`}
                      >
                        Learn
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          const nextEasy = !w.is_easy;
                          if (words) {
                            setData(
                              words.map((item) =>
                                item.id === w.id ? { ...item, is_easy: nextEasy } : item,
                              ),
                            );
                          }
                          void setWordEasy(w.id, nextEasy).catch((err) => {
                            if (words) {
                              setData(words);
                            }
                            setActionError(
                              err instanceof Error ? err.message : "Could not update easy status.",
                            );
                          });
                        }}
                        title={
                          w.is_easy
                            ? "Unmark Easy (return to normal practice)"
                            : "Mark as Easy (study via Quick Review)"
                        }
                        className={`btn min-h-11 px-3 py-1 text-[length:var(--text-control)] font-semibold rounded-lg transition-all cursor-pointer ${
                          w.is_easy
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/35 hover:bg-emerald-500/25"
                            : "btn-quiet text-muted hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-500/10"
                        }`}
                      >
                        {w.is_easy ? "✓ Easy" : "Easy"}
                      </button>
                      <button
                        type="button"
                        className={`btn min-h-11 px-3.5 py-1 text-[length:var(--text-control)] font-medium rounded-lg transition-all cursor-pointer ${
                          editingId === w.id
                            ? "bg-subtitle text-subtitle-ink font-semibold shadow-xs"
                            : "btn-quiet text-muted hover:text-ink hover:bg-black/5 dark:hover:bg-white/10"
                        }`}
                        title={`Edit “${w.text}”`}
                        aria-label={`Edit “${w.text}”`}
                        onClick={() => {
                          if (editingId === w.id) {
                            setEditingId(null);
                          } else {
                            setEditingId(w.id);
                            setEditText(w.text);
                            setEditTranslation(w.translation);
                          }
                        }}
                      >
                        <svg className="w-3.5 h-3.5 opacity-80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-quiet min-h-11 px-3.5 py-1 text-[length:var(--text-control)] font-medium text-muted hover:text-bad hover:bg-bad/10 rounded-lg cursor-pointer"
                        aria-label={`Delete “${w.text}”`}
                        onClick={() => setConfirmId(w.id)}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                {/* Inline Edit Panel when user clicks Edit */}
                {editingId === w.id ? (
                  <div className="col-span-full mt-2 p-3.5 rounded-2xl bg-surface-elevated/90 border border-subtitle/40 shadow-md space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold text-amber-700 dark:text-subtitle border-b border-line/30 pb-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span>Edit Word &amp; Translation</span>
                        <span className="text-muted font-normal">(تعديل الكلمة والترجمة أو الملاحظات)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Close edit panel"
                        className="text-muted hover:text-ink p-1.5 cursor-pointer shrink-0"
                        title="Close"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`edit-word-${w.id}`} className="block text-[length:var(--text-label)] font-semibold text-muted mb-1">
                          Word (الكلمة الأصلية):
                        </label>
                        <input
                          id={`edit-word-${w.id}`}
                          type="text"
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="field py-1.5 px-3 text-base sm:text-sm w-full font-medium"
                          placeholder="e.g. Humble"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleSaveWordDetails(w);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                        />
                      </div>
                      <div>
                        <label htmlFor={`edit-trans-${w.id}`} className="block text-[length:var(--text-label)] font-semibold text-muted mb-1">
                          Translation &amp; Notes (الترجمة والملاحظات):
                        </label>
                        <input
                          id={`edit-trans-${w.id}`}
                          type="text"
                          dir="auto"
                          value={editTranslation}
                          onChange={(e) => setEditTranslation(e.target.value)}
                          className="field py-1.5 px-3 text-base sm:text-sm w-full font-medium"
                          placeholder="e.g. متواضع (ملاحظة...)"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleSaveWordDetails(w);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        className="btn btn-quiet min-h-11 px-3.5 py-1 text-[length:var(--text-control)] cursor-pointer"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary min-h-11 px-4 py-1 text-[length:var(--text-control)] font-bold cursor-pointer"
                        disabled={busyId === w.id || !editText.trim() || !editTranslation.trim()}
                        onClick={() => void handleSaveWordDetails(w)}
                      >
                        {busyId === w.id ? "Saving…" : "Save Changes"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
          </ul>
          {visible.length > visibleLimit ? (
            <div className="flex items-center justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((n) => n + 50)}
                className="btn min-h-10 px-6 text-sm font-semibold"
              >
                Show 50 more ({visible.length - visibleLimit} remaining)
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
