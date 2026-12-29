Warning: truncated output (original token count: 28844)
Total output lines: 2474

"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { speak } from "@/lib/speech";
import { addCustomWord, deleteWord } from "@/lib/api";
import { getStoredSettings, type UserSettings, type TranslationProvider } from "@/lib/settings";
import type { Word } from "@/lib/schemas";
import { SpeakerIcon, CloseIcon, TrashIcon, ImageIcon, MicIcon, BookOpenIcon, SparklesIcon, LightbulbIcon, GlobeIcon } from "@/components/Icons";
import { addHistoryItem, markHistoryItemSaved } from "@/lib/history";
import { getVerbConjugation, type VerbConjugation } from "@/lib/verbs";
import { findSavedWord, normalizeWordKey, sameTranslation } from "@/lib/word-identity";
import { computeSwapState, makeTranslationKey, type SwapPartner } from "@/lib/translator-swap";

const POPULAR_LANGS = [
  { code: "en", name: "English", native: "English" },
  { code: "ar", name: "Arabic", native: "العربية" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "fr", name: "French", native: "Français" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "tr", name: "Turkish", native: "Türkçe" },
  { code: "ru", name: "Russian", native: "Русский" },
];

const ALL_LANGS = [
  ...POPULAR_LANGS,
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "zh", name: "Chinese", native: "中文" },
  { code: "nl", name: "Dutch", native: "Nederlands" },
  { code: "pl", name: "Polish", native: "Polski" },
  { code: "sv", name: "Swedish", native: "Svenska" },
];

type Definition = {
  partOfSpeech: string;
  meanings: string[];
};

export type SourceDefinition = {
  partOfSpeech: string;
  text: string;
};

export type SpellCorrection = {
  correctedText: string;
  originalText: string;
  autoCorrected: boolean;
};

function renderHighlightedSentence(sentence: string, targetWord: string) {
  const clean = sentence.replace(/<[^>]+>/g, "").trim();
  if (!targetWord || !targetWord.trim()) {
    return clean;
  }
  const cleanWord = targetWord.trim();
  const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(\\b${escaped}(?:s|es|ed|ing|d)?\\b)`, "gi");
  const parts = clean.split(regex);

  return parts.map((part, i) => {
    if (i % 2 === 1) {
      return (
        <span
          key={i}
          className="not-italic font-extrabold text-amber-600 dark:text-amber-300 bg-amber-500/15 dark:bg-amber-400/20 px-1.5 py-0.5 rounded-md border border-amber-500/30 dark:border-amber-400/30 shadow-2xs"
        >
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

type TranslationResult = {
  text: string;
  translation: string;
  detectedSrcLang: string;
  sourcePronunciation?: string;
  targetPronunciation?: string;
  definitions?: Definition[];
  sourceDefinitions?: SourceDefinition[];
  partsOfSpeech?: string[];
  primaryPartOfSpeech?: string | null;
  correction?: SpellCorrection | null;
  verbInfo?: VerbConjugation | null;
  examples?: Array<{ sentence: string; source?: string }>;
  provider?: string;
};

export const POS_BADGES: Record<string, { en: string; ar: string; badge: string }> = {
  noun: { en: "noun", ar: "اسم", badge: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30" },
  n: { en: "noun", ar: "اسم", badge: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30" },
  verb: { en: "verb", ar: "فعل", badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30" },
  v: { en: "verb", ar: "فعل", badge: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30" },
  adjective: { en: "adj", ar: "صفة", badge: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30" },
  adj: { en: "adj", ar: "صفة", badge: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30" },
  adverb: { en: "adv", ar: "ظرف", badge: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30" },
  adv: { en: "adv", ar: "ظرف", badge: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30" },
  pronoun: { en: "pron", ar: "ضمير", badge: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/30" },
  pron: { en: "pron", ar: "ضمير", badge: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/30" },
  preposition: { en: "prep", ar: "حرف جر", badge: "bg-pink-500/15 text-pink-600 dark:text-pink-400 border-pink-500/30" },
  prep: { en: "prep", ar: "حرف جر", badge: "bg-pink-500/15 text-pink-600 dark:text-pink-400 border-pink-500/30" },
  conjunction: { en: "conj", ar: "حرف عطف", badge: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30" },
  conj: { en: "conj", ar: "حرف عطف", badge: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30" },
  interjection: { en: "interj", ar: "تعجب", badge: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30" },
  phrase: { en: "phrase", ar: "عبارة", badge: "bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/30" },
  idiom: { en: "idiom", ar: "تعبير اصطلاحي", badge: "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border-yellow-500/30" },
  // Verb Tense Badges
  past: { en: "past (V2)", ar: "ماضي", badge: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" },
  present: { en: "present (V1)", ar: "مضارع", badge: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" },
  past_participle: { en: "past part. (V3)", ar: "تصريف ثالث", badge: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" },
  continuous: { en: "continuous (-ing)", ar: "مستمر", badge: "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40" },
};

function getInitialTopLangs(
  existingWords: Word[],
  role: "src" | "target",
  defaultPair: [string, string],
): string[] {
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(
        role === "src" ? "wordtap_top_src" : "wordtap_top_target",
      );
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.slice(0, 2);
        }
      }
    } catch {}
  }

  const counts = new Map<string, number>();
  for (const w of existingWords) {
    const l = (role === "src" ? w.src_lang : w.target_lang) || "";
    if (l && l !== "auto") {
      counts.set(l, (counts.get(l) || 0) + 1);
    }
  }

  const sorted = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([l]) => l);

  for (const d of defaultPair) {
    if (!sorted.includes(d)) sorted.push(d);
  }

  return sorted.slice(0, 2);
}

function LanguageDropdown({
  current,
  onSelect,
  align = "left",
  includeAuto = false,
  mobileLabel,
}: {
  current: string;
  onSelect: (code: string) => void;
  align?: "left" | "right";
  includeAuto?: boolean;
  mobileLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect) return;
      const menuW = Math.min(230, window.innerWidth - 24);
      const rawLeft = align === "right" ? rect.right - menuW : rect.left;
      const clampedLeft = Math.max(12, Math.min(rawLeft, window.innerWidth - menuW - 12));
      const spaceBelow = window.innerHeight - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      if (spaceBelow >= 180 || spaceBelow >= spaceAbove) {
        setMenuPos({
          top: rect.bottom + 8,
          left: clampedLeft,
          maxHeight: Math.max(160, Math.min(280, spaceBelow)),
        });
      } else {
        const h = Math.max(160, Math.min(280, spaceAbove));
        setMenuPos({
          top: Math.max(12, rect.top - h - 8),
          left: clampedLeft,
          maxHeight: h,
        });
      }
    };
    updatePosition();
    let positionFrame = 0;
    const schedulePosition = () => {
      if (positionFrame) return;
      positionFrame = requestAnimationFrame(() => {
        positionFrame = 0;
        updatePosition();
      });
    };

    function handlePointerDown(e: MouseEvent | TouchEvent) {
      const target = e.target as Node;
      if (
        ref.current &&
        !ref.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown, { passive: true });
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", schedulePosition, { capture: true, passive: true });
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", schedulePosition, true);
      cancelAnimationFrame(positionFrame);
    };
  }, [open, align]);

  const options = includeAuto
    ? [{ code: "auto", name: "Auto-detect", native: "Detect language" }, ...ALL_LANGS]
    : ALL_LANGS;

  return (
    <div className="relative inline-block max-w-full" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Change language"
        aria-label={mobileLabel ? `Change language (${mobileLabel})` : "Change language"}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`h-8 min-h-8 max-w-full px-2.5 rounded-full sm:rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold sm:font-medium transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-none ${
          open
            ? "bg-surface sm:bg-black/10 dark:sm:bg-white/15 text-ink shadow-xs sm:shadow-none"
            : "bg-surface sm:bg-transparent text-ink sm:text-muted hover:text-ink hover:bg-black/5 dark:hover:bg-white/10 shadow-xs sm:shadow-none border border-line sm:border-transparent"
        }`}
      >
        {mobileLabel ? (
          <span className="sm:hidden truncate max-w-[100px]">{mobileLabel}</span>
        ) : null}
        <span className="hidden sm:inline">More</span>
        <svg
          className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
            open ? "rotate-180" : "opacity-70"
          }`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && menuPos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              style={{ top: menuPos.top, left: menuPos.left, maxHeight: menuPos.maxHeight }}
              className="fixed z-[100] w-[min(230px,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-line bg-surface/95 p-1.5 shadow-2xl backdrop-blur-xl"
            >
              <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted border-b border-line/40 mb-1">
                Languages
              </div>
              {options.map((lang) => {
                const isSelected = current === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onSelect(lang.code);
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 min-h-9 rounded-xl text-xs sm:text-sm font-medium transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer ${
                      isSelected
                        ? "bg-subtitle/20 text-ink font-semibold"
                        : "text-muted hover:text-ink hover:bg-black/5 dark:hover:bg-white/5"
                    }`}
                  >
                    <span className="truncate">{lang.native}</span>
                    <span className={`text-xs shrink-0 ${isSelected ? "text-ink font-semibold" : "text-muted"}`}>
                      {lang.name} {isSelected && "✓"}
                    </span>
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function TranslatorCard({
  existingWords = [],
  onWordSaved,
  initialText = "",
}: {
  existingWords?: Word[];
  onWordSaved?: (newWord?: Word) => void;
  /** Pre-fills the input (e.g. a word sent from the browser extension); it is translated automatically. */
  initialText?: string;
}) {
  const [settings] = useState<UserSettings>(() => getStoredSettings());
  const [srcLang, setSrcLang] = useState<string>("auto");
  const [targetLang, setTargetLang] = useState<string>(() => settings.targetLang || "ar");
  const [topSrcLangs, setTopSrcLangs] = useState<string[]>(() =>
    getInitialTopLangs(existingWords, "src", ["en", "ar"]),
  );
  const [topTargetLangs, setTopTargetLangs] = useState<string[]>(() =>
    getInitialTopLangs(existingWords, "target", ["ar", "en"]),
  );

  function selectSrcLang(code: string) {
    immediateTranslateRef.current = true;
    setSrcLang(code);
    if (code !== "auto" && !topSrcLangs.includes(code)) {
      const next = [code, ...topSrcLangs].slice(0, 2);
      setTopSrcLangs(next);
      try {
        localStorage.setItem("wordtap_top_src", JSON.stringify(next));
      } catch {}
    }
  }

  function selectTargetLang(code: string) {
    immediateTranslateRef.current = true;
    setTargetLang(code);
    if (!topTargetLangs.includes(code)) {
      const next = [code, ...topTargetLangs].slice(0, 2);
      setTopTargetLangs(next);
      try {
        localStorage.setItem("wordtap_top_target", JSON.stringify(next));
      } catch {}
    }
  }
  const [inputText, setInputText] = useState<string>(initialText);

  // A new initialText (e.g. arriving via ?q= from the extension) replaces the input and triggers translation.
  useEffect(() => {
    if (initialText && initialText.trim()) setInputText(initialText);
  }, [initialText]);
  const [receivedResult, setResult] = useState<TranslationResult | null>(null);
  const [resultKey, setResultKey] = useState("");
  const [loading, setLoading] = useState<boolean>(false);
  const [copiedSrc, setCopiedSrc] = useState<boolean>(false);
  const [copiedTarget, setCopiedTarget] = useState<boolean>(false);
  const [savingWord, setSavingWord] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  // Translation Provider (Engine) State
  const [provider, setProvider] = useState<TranslationProvider>(
    () => settings.translationProvider || "google",
  );
  const currentTranslationKey = makeTranslationKey(inputText, srcLang, targetLang, provider);
  const result = resultKey === currentTranslationKey ? receivedResult : null;
  const translationAbort = useRef<AbortController | null>(null);
  const translationCacheRef = useRef<Map<string, TranslationResult>>(new Map());
  const swapPartnerRef = useRef<SwapPartner | null>(null);
  const immediateTranslateRef = useRef(false);
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);
  const providerMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (providerMenuRef.current && !providerMenuRef.current.contains(e.target as Node)) {
        setProviderMenuOpen(false);
      }
    }
    if (providerMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [providerMenuOpen]);

  // Photo / Image OCR State
  const [ocrLoading, setOcrLoading] = useState<boolean>(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Custom Meaning & Comment States
  const [customTranslation, setCustomTranslation] = useState<string>("");
  const [customNote, setCustomNote] = useState<string>("");
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editMeaning, setEditMeaning] = useState<string>("");
  const [editNote, setEditNote] = useState<string>("");

  const debounceTimer = useRef<NodeJS.Timeout | null>(null);
  const autoSaveTimer = useRef<NodeJS.Timeout | null>(null);
  const savedWordsInSession = useRef<Set<string>>(new Set());
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const baseTranslation = result ? customTranslation.trim() || result.translation : "";
  const effectiveTranslation = result && customNote.trim()
    ? `${baseTranslation} (${customNote.trim()})`
    : baseTranslation;

  /** The saved row for this word + language pair, whatever its translation is. */
  const existingForPair = useMemo<Word | null>(() => {
    if (!result?.text) return null;
    return findSavedWord(
      existingWords,
      result.correction?.autoCorrected ? result.correction.correctedText : result.text,
      srcLang,
      targetLang,
    );
  }, [result, existingWords, srcLang, targetLang]);

  /** Same word, same language pair, same translation: nothing left to save. */
  const existingTranslationMatches = Boolean(
    existingForPair && effectiveTranslation && sameTranslation(existingForPair.translation, effectiveTranslation),
  );

  // Removing a word from here works on the word itself, whatever its translation is.
  const matchedExistingWord = existingForPair;

  const isAlreadySaved = Boolean(
    result?.translation &&
      result?.text &&
      (() => {
        const checkText = normalizeWordKey(
          result.correction?.autoCorrected ? result.correction.correctedText : result.text,
        );
        const currentTrans = effectiveTranslation.trim().toLowerCase();
        return (
          savedWordsInSession.current.has(`${checkText}:::${currentTrans}`) ||
          // The word itself is saved: a different translation no longer makes the card
          // pretend it was never saved.
          Boolean(existingForPair)
        );
      })(),
  );

  /** The word is saved, but this translation differs from the stored one. */
  const canUpdateTranslation = Boolean(
    result?.translation && existingForPair && !existingTranslationMatches && !saveSuccess,
  );

  const activeVerbConjugation = useMemo(() => {
    if (!result || (srcLang === "auto" ? result.detectedSrcLang : srcLang).split("-")[0] !== "en") return null;
    if (result.verbInfo) return result.verbInfo;
    const clean = result.text.trim().toLowerCase();
    if (!/^[a-z]{2,30}$/.test(clean)) return null;
    const hasVerb = result.primaryPartOfSpeech === "verb" ||
      result.partsOfSpeech?.includes("verb") ||
      result.sourceDefinitions?.some(definition => definition.partOfSpeech === "verb") ||
      result.definitions?.some(definition => definition.partOfSpeech === "verb");
    return getVerbConjugation(clean) || (hasVerb ? getVerbConjugation(clean, clean) : null);
  }, [result, srcLang]);

  const [showAllDefinitions, setShowAllDefinitions] = useState(false);
  const [showAllExamples, setShowAllExamples] = useState(false);
  const [extraExamples, setExtraExamples] = useState<{ word: string; examples: Array<{ sentence: string; source?: string }> } | null>(null);
  const [exampleRequest, setExampleRequest] = useState<string | null>(null);
  const exampleAbort = useRef<AbortController | null>(null);
  const [exampleNotice, setExampleNotice] = useState("");
  const exampleWord = result?.text || "";
  const displayedExamples = [...(result?.examples || []), ...(extraExamples?.word === exampleWord ? extraExamples.examples : [])];
  const canFetchExamples = result?.detectedSrcLang === "en" && /^[a-z][a-z'-]{0,29}$/i.test(exampleWord);

  async function loadMoreExamples() {
    if (!canFetchExamples || exampleRequest) return;
    const controller = new AbortController();
    exampleAbort.current = controller;
    setExampleRequest(exampleWord);
    setExampleNotice("");
    try {
      const response = await fetch("/api/learn/sentence-examples", {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          word: exampleWord,
          partOfSpeech: result?.primaryPartOfSpeech || "",
          definition: result?.sourceDefinitions?.[0]?.text?.slice(0, 600) || "",
          exclude: displayedExamples.map(item => item.sentence.slice(0, 1000)).slice(0, 30),
        }),
      });
      if (!response.ok) throw new Error("Examples unavailable");
      const data = await response.json() as { examples?: string[]; provider?: string };
      if (controller.signal.aborted) return;
      const seen = new Set(displayedExamples.map(item => item.sentence.trim().toLowerCase()));
      const additions = (data.examples || []).filter(sentence => {
        const key = sentence.trim().toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      }).map(sentence => ({ sentence, source: data.provider === "dictionary" ? "Dictionary" : "Generated practice example" }));
      if (!additions.length) setExampleNotice("No additional examples available. Try again later.");
      setExtraExamples({ word: exampleWord, examples: [...(extraExamples?.word === exampleWord ? extraExamples.examples : []), ...additions] });
      setShowAllExamples(true);
    } catch {
      if (!controller.signal.aborted) setExampleNotice("Could not load more examples. Try again.");
    } finally {
      if (exampleAbort.current === controller) {
        exampleAbort.current = null;
        setExampleRequest(null);
      }
    }
  }
  const [showAllAlternatives, setShowAllAlternatives] = useState(false);

  // Start with definitions collapsed whenever the translated word changes.
  useEffect(() => {
    setShowAllDefinitions(false);
    exampleAbort.current?.abort();
    exampleAbort.current = null;
    setExampleRequest(null);
    setExtraExamples(null);
    setShowAllExamples(false);
    setExampleNotice("");
  }, [result?.text]);

  const effectivePartsOfSpeech = useMemo(() => {
    const list = [...(result?.partsOfSpeech || [])];
    if (activeVerbConjugation) {
      if (!list.includes("verb")) list.unshift("verb");
      for (const t of activeVerbConjugation.currentTenses) {
        if (t === "past" && !list.includes("past")) list.push("past");
        if (t === "past_participle" && !list.includes("past_participle")) list.push("past_participle");
        if (t === "present_participle" && !list.includes("continuous")) list.push("continuous");
        if (t === "base" && !list.includes("present")) list.push("present");
      }
    }
    const cleanList = list
      .map((p) => p.toLowerCase().trim())
      .filter((p) => p && p !== "def" && p !== "alternatives" && p !== "undefined");
    return Array.from(new Set(cleanList));
  }, [result?.partsOfSpeech, activeVerbConjugation]);

  // Cleanly separate Source Monolingual Definitions (Left Side) from Target Alternatives (Right Side)
  const { sourceDefinitionsList, targetAlternativesList } = useMemo(() => {
    const srcDefs: Array<{ partOfSpeech: string; text: string }> = [
      ...(result?.sourceDefinitions || []),
    ];
    const targetAlts: Array<{ partOfSpeech: string; meanings: string[] }> = [];

    if (result?.definitions) {
      for (const def of result.definitions) {
        const rawPos = def.partOfSpeech.toLowerCase();
        const normPos = rawPos === "def" ? "noun" : rawPos;
        const shortWords: string[] = [];

        for (const m of def.meanings) {
          const trimmed = m.trim();
          if (!trimmed) continue;
          // An explanatory definition sentence typically has >35 chars or >5 words
          const isExplanation = trimmed.length > 35 || trimmed.split(" ").length > 5;
          if (isExplanation) {
            if (!srcDefs.some((s) => s.text === trimmed)) {
              srcDefs.push({ partOfSpeech: normPos, text: trimmed });
            }
          } else {
            shortWords.push(trimmed);
          }
        }

        if (shortWords.length > 0) {
          targetAlts.push({
            partOfSpeech: normPos === "def" ? "alternatives" : normPos,
            meanings: shortWords,
          });
        }
      }
    }

    return { sourceDefinitionsList: srcDefs, targetAlternativesList: targetAlts };
  }, [result?.sourceDefinitions, result?.definitions]);

  const [isDeletingWord, setIsDeletingWord] = useState(false);

  const handleDeleteWordFromTranslator = async () => {
    if (!matchedExistingWord) return;
    setIsDeletingWord(true);
    try {
      await deleteWord(matchedExistingWord.id);
      const checkText = normalizeWordKey(
        result?.correction?.autoCorrected
          ? result.correction.correctedText
          : result?.text || "",
      );
      const currentTrans = effectiveTranslation.trim().toLowerCase();
      savedWordsInSession.current.delete(`${checkText}:::${currentTrans}`);
      setSaveSuccess(false);
      onWordSaved?.();
    } catch (e) {
      console.error("Failed to delete word from translator:", e);
    } finally {
      setIsDeletingWord(false);
    }
  };

  const performAutoSave = useCallback(
    async (data: TranslationResult, src: string, target: string, overrideTrans?: string) => {
      const cleanWord = (
        data.correction?.autoCorrected ? data.correction.correctedText : data.text
      )?.trim();
      const cleanTrans = (overrideTrans || data.translation)?.trim();
      if (!cleanWord || !cleanTrans || cleanWord.length < 2) return;

      setSavingWord(true);
      try {
        const finalSrcLang =
          src === "auto" ? data.detectedSrcLang || "en" : src;
        await addCustomWord(
          cleanWord,
          cleanTrans,
          finalSrcLang,
          target,
          "Translator",
        );
        savedWordsInSession.current.add(
      `${normalizeWordKey(cleanWord)}:::${cleanTrans.toLowerCase()}`,
    );
        markHistoryItemSaved(cleanWord, finalSrcLang, target);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);

        if (onWordSaved) {
          onWordSaved({
            id: `temp-${Date.now()}`,
            text: cleanWord,
            translation: cleanTrans,
            src_lang: finalSrcLang,
            target_lang: target,
            box: 1,
            times_seen: 1,
            next_review: new Date().toISOString(),
            correct_count: 0,
            wrong_count: 0,
            last_practiced: null,
            created_at: new Date().toISOString(),
            source_title: "Translator",
            source_url: "",
            sentence: "",
          });
        }
      } catch (err) {
        console.warn("Auto-save word error:", err);
      } finally {
        setSavingWord(false);
      }
    },
    [onWordSaved],
  );

  const fetchTranslation = useCallback(
    async (
      text: string,
      src: string,
      target: string,
      forceExact = false,
      overrideProvider?: TranslationProvider,
    ) => {
      translationAbort.current?.abort();
      const controller = new AbortController();
      translationAbort.current = controller;
      const q = text.trim();
      if (!q) {
        setResult(null);
        setCustomTranslation("");
        setCustomNote("");
        setIsEditing(false);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const activeProv = overrideProvider || provider;
        const url = `/api/translate?text=${encodeURIComponent(q)}&src=${encodeURIComponent(
          src,
        )}&target=${encodeURIComponent(target)}${
          forceExact ? "&forceExact=true" : ""
        }&provider=${encodeURIComponent(activeProv)}`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error("Translation failed");
        const data: TranslationResult = await res.json();
        if (controller.signal.aborted || translationAbort.current !== controller) return;
        const resolvedKey = makeTranslationKey(q, src, target, activeProv);
        const cache = translationCacheRef.current;
        if (cache.has(resolvedKey)) cache.delete(resolvedKey);
        cache.set(resolvedKey, data);
        if (cache.size > 30) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey !== undefined) cache.delete(oldestKey);
        }
        setResultKey(resolvedKey);
        setResult(data);
        setCustomTranslation("");
        setCustomNote("");
        setIsEditing(false);
        if (data?.text && data?.translation) {
          const effectiveText = data.correction?.autoCorrected
            ? data.correction.correctedText
            : data.text;
          addHistoryItem({
            text: effectiveText,
            translation: data.translation,
            src_lang: data.detectedSrcLang || src,
            target_lang: target,
            source: "translator",
          });
        }
      } catch (err) {
        if (!controller.signal.aborted) console.warn("Translation request error:", err);
      } finally {
        if (translationAbort.current === controller) setLoading(false);
      }
    },
    [provider],
  );

  function selectProvider(p: TranslationProvider) {
    setProvider(p);
    setProviderMenuOpen(false);
    try {
      const raw = localStorage.getItem("wordtap_settings");
      const current = raw ? JSON.parse(raw) : {};
      localStorage.setItem("wordtap_settings", JSON.stringify({ ...current, translationProvider: p }));
    } catch {}
    if (inputText.trim()) {
      void fetchTranslation(inputText, srcLang, targetLang, false, p);
    }
  }

  // Debounced translation as user types (instant on language swap/selection or cache hit)
  useEffect(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    translationAbort.current?.abort();

    const trimmed = inputText.trim();
    if (!trimmed) {
      immediateTrans…12844 tokens truncated…sName="text-blue-500 font-semibold text-[11px]">Note:</span>
                        <span dir="auto">{customNote}</span>
                        <button
                          type="button"
                          onClick={() => setCustomNote("")}
                          className="ms-1 text-xs text-muted hover:text-bad cursor-pointer"
                          title="Delete note"
                        >
                          ✕
                        </button>
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {/* Inline Edit Panel when isEditing is true */}
                {isEditing ? (
                  <div className="p-4 rounded-2xl bg-surface border border-line shadow-lg space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between border-b border-line/50 pb-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                        <svg className="w-3.5 h-3.5 text-subtitle" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                        <span>Customize meaning or add note</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="text-xs text-muted hover:text-ink cursor-pointer p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                        aria-label="Close"
                      >
                        ✕
                      </button>
                    </div>

                    {/* 1. Meaning input */}
                    <div>
                      <label className="block text-[11px] font-medium text-muted mb-1">
                        Preferred Meaning:
                      </label>
                      <input
                        type="text"
                        dir="auto"
                        value={editMeaning}
                        onChange={(e) => setEditMeaning(e.target.value)}
                        placeholder="Enter preferred meaning..."
                        className="w-full px-3 py-2 text-sm rounded-xl border border-line bg-surface-elevated text-ink placeholder:text-muted/50 focus:outline-none focus:border-subtitle"
                      />
                    </div>

                    {/* 2. Optional Comment/Note input */}
                    <div>
                      <label className="block text-[11px] font-medium text-muted mb-1">
                        Note / Context (Optional):
                      </label>
                      <input
                        type="text"
                        dir="auto"
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        placeholder="Add a context note (e.g. used in airports, informal)..."
                        className="w-full px-3 py-2 text-sm rounded-xl border border-line bg-surface-elevated text-ink placeholder:text-muted/50 focus:outline-none focus:border-subtitle"
                      />
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomTranslation("");
                          setCustomNote("");
                          setEditMeaning(result.translation);
                          setEditNote("");
                          setIsEditing(false);
                        }}
                        className="text-xs text-muted hover:text-bad underline cursor-pointer"
                      >
                        ↺ Restore original
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsEditing(false)}
                          className="px-3 py-1.5 text-xs font-medium rounded-xl text-muted hover:text-ink hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomTranslation(editMeaning.trim());
                            setCustomNote(editNote.trim());
                            setIsEditing(false);
                          }}
                          className="btn btn-primary min-h-8 px-4 py-1.5 text-xs rounded-xl cursor-pointer"
                        >
                          ✓ Apply changes
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Verb Conjugation Table (Past, Present, Past Participle) */}
                {activeVerbConjugation ? (
                  <div className="mt-3 pt-3 border-t border-line/50 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted flex-wrap gap-1.5">
                      <div className="flex items-center gap-1.5 text-amber-800 dark:text-subtitle font-bold flex-wrap min-w-0">
                        <span className="truncate">Verb forms ({activeVerbConjugation.base}):</span>
                        <span className="text-[10px] sm:text-[11px] font-medium px-2 py-0.5 rounded-full bg-subtitle/15 text-amber-800 dark:text-subtitle border border-subtitle/30 whitespace-nowrap shrink-0">
                          {activeVerbConjugation.tenseLabelAr}
                        </span>
                      </div>
                      <span className="text-[11px] font-normal text-muted/70 lowercase shrink-0">
                        Click any form to translate
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {/* V1 Present */}
                      <button
                        type="button"
                        onClick={() => {
                          setInputText(activeVerbConjugation.base);
                          textareaRef.current?.focus();
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer min-w-0 overflow-hidden ${
                          activeVerbConjugation.currentTenses.includes("base")
                            ? "border-subtitle bg-subtitle/15 shadow-xs ring-1 ring-subtitle"
                            : "border-line bg-black/[0.02] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                        }`}
                        title={`المصدر / المضارع البسيط (V1): ${activeVerbConjugation.base}`}
                      >
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted truncate">V1 · مضارع</span>
                          {activeVerbConjugation.currentTenses.includes("base") && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-subtitle text-black shrink-0">الحالي</span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-ink mt-0.5 truncate tracking-tight" title={activeVerbConjugation.base}>
                          {activeVerbConjugation.base}
                        </div>
                        <div className="text-[10px] text-muted truncate">المصدر / الحاضر</div>
                      </button>

                      {/* V2 Past Simple */}
                      <button
                        type="button"
                        onClick={() => {
                          setInputText(activeVerbConjugation.past);
                          textareaRef.current?.focus();
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer min-w-0 overflow-hidden ${
                          activeVerbConjugation.currentTenses.includes("past")
                            ? "border-subtitle bg-subtitle/15 shadow-xs ring-1 ring-subtitle"
                            : "border-line bg-black/[0.02] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                        }`}
                        title={`الماضي البسيط (V2): ${activeVerbConjugation.past}`}
                      >
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted truncate">V2 · ماضي</span>
                          {activeVerbConjugation.currentTenses.includes("past") && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-subtitle text-black shrink-0">الحالي</span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-ink mt-0.5 truncate tracking-tight" title={activeVerbConjugation.past}>
                          {activeVerbConjugation.past}
                        </div>
                        <div className="text-[10px] text-muted truncate">الماضي البسيط</div>
                      </button>

                      {/* V3 Past Participle */}
                      <button
                        type="button"
                        onClick={() => {
                          setInputText(activeVerbConjugation.pastParticiple);
                          textareaRef.current?.focus();
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer min-w-0 overflow-hidden ${
                          activeVerbConjugation.currentTenses.includes("past_participle")
                            ? "border-subtitle bg-subtitle/15 shadow-xs ring-1 ring-subtitle"
                            : "border-line bg-black/[0.02] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                        }`}
                        title={`التصريف الثالث (V3 - Past Participle): ${activeVerbConjugation.pastParticiple}`}
                      >
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted truncate">V3 · تصريف 3</span>
                          {activeVerbConjugation.currentTenses.includes("past_participle") && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-subtitle text-black shrink-0">الحالي</span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-ink mt-0.5 truncate tracking-tight" title={activeVerbConjugation.pastParticiple}>
                          {activeVerbConjugation.pastParticiple}
                        </div>
                        <div className="text-[10px] text-muted truncate">التصريف الثالث</div>
                      </button>

                      {/* V4 Continuous (-ing) */}
                      <button
                        type="button"
                        onClick={() => {
                          setInputText(activeVerbConjugation.presentParticiple);
                          textareaRef.current?.focus();
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer min-w-0 overflow-hidden ${
                          activeVerbConjugation.currentTenses.includes("present_participle")
                            ? "border-subtitle bg-subtitle/15 shadow-xs ring-1 ring-subtitle"
                            : "border-line bg-black/[0.02] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                        }`}
                        title={`المضارع المستمر / اسم الفاعل (-ing): ${activeVerbConjugation.presentParticiple}`}
                      >
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted truncate">V4 · مستمر</span>
                          {activeVerbConjugation.currentTenses.includes("present_participle") && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-subtitle text-black shrink-0">الحالي</span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-ink mt-0.5 truncate tracking-tight" title={activeVerbConjugation.presentParticiple}>
                          {activeVerbConjugation.presentParticiple}
                        </div>
                        <div className="text-[10px] text-muted truncate">اسم الفاعل (-ing)</div>
                      </button>

                      {/* V5 3rd Person Singular */}
                      <button
                        type="button"
                        onClick={() => {
                          setInputText(activeVerbConjugation.thirdPerson);
                          textareaRef.current?.focus();
                        }}
                        className={`p-2.5 rounded-xl border text-left transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer min-w-0 overflow-hidden col-span-2 xl:col-span-1 ${
                          activeVerbConjugation.currentTenses.includes("third_person")
                            ? "border-subtitle bg-subtitle/15 shadow-xs ring-1 ring-subtitle"
                            : "border-line bg-black/[0.02] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                        }`}
                        title={`المضارع للمفرد الغائب (-s): ${activeVerbConjugation.thirdPerson}`}
                      >
                        <div className="flex items-center justify-between gap-1 min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted truncate">V5 · مفرد</span>
                          {activeVerbConjugation.currentTenses.includes("third_person") && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-subtitle text-black shrink-0">الحالي</span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-ink mt-0.5 truncate tracking-tight" title={activeVerbConjugation.thirdPerson}>
                          {activeVerbConjugation.thirdPerson}
                        </div>
                        <div className="text-[10px] text-muted truncate">المضارع الغائب (-s)</div>
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Alternative Translations in the Target Language (Right Side) */}
                {targetAlternativesList && targetAlternativesList.length > 0 ? (
                  <div className="mt-3 pt-3 border-t border-line/50 space-y-2">
                    <div className="text-xs font-semibold text-muted flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-ink font-bold">
                        <span>معاني بديلة / Alternatives</span>
                        <span className="text-[11px] font-normal text-muted/70">(اضغط لتغيير المعنى)</span>
                      </span>
                      {(() => {
                        const totalChips = targetAlternativesList.reduce(
                          (acc, curr) => acc + curr.meanings.length,
                          0,
                        );
                        return totalChips > 4 ? (
                          <button
                            type="button"
                            onClick={() => setShowAllAlternatives((prev) => !prev)}
                            className="text-[11px] font-semibold text-subtitle hover:underline cursor-pointer flex items-center gap-0.5"
                          >
                            {showAllAlternatives ? "Show less (أقل) ↑" : "More (المزيد) ↓"}
                          </button>
                        ) : null;
                      })()}
                    </div>
                    <div className="space-y-2">
                      {targetAlternativesList.map((def, idx) => {
                        const p = def.partOfSpeech.toLowerCase();
                        const meta = POS_BADGES[p] || {
                          en: p,
                          ar: p,
                          badge: "bg-black/5 dark:bg-white/10 text-muted border-line",
                        };
                        const displayedMeanings = showAllAlternatives
                          ? def.meanings
                          : def.meanings.slice(0, 4);

                        return (
                          <div
                            key={`alt-${idx}`}
                            className="flex flex-wrap items-baseline gap-2 text-xs sm:text-sm"
                          >
                            {p !== "alternatives" ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${meta.badge}`}
                              >
                                <span>{meta.en}</span>
                                {meta.ar ? (
                                  <span className="opacity-75 font-normal text-[10px]">
                                    ({meta.ar})
                                  </span>
                                ) : null}
                              </span>
                            ) : null}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {displayedMeanings.map((m, mIdx) => {
                                const isCurrent = baseTranslation.trim() === m.trim();
                                return (
                                  <button
                                    key={`m-${idx}-${mIdx}`}
                                    type="button"
                                    onClick={() => {
                                      setCustomTranslation(m.trim());
                                      setEditMeaning(m.trim());
                                    }}
                                    title="اضغط لتغيير المعنى إلى هذا اللفظ"
                                    className={`max-w-full text-right leading-relaxed break-words px-3 py-1 rounded-full text-xs font-medium transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer ${
                                      isCurrent
                                        ? "bg-subtitle text-black font-semibold shadow-xs"
                                        : "bg-black/[0.04] dark:bg-white/[0.08] text-ink hover:bg-black/[0.08] dark:hover:bg-white/[0.12]"
                                    }`}
                                  >
                                    {m}
                                    {isCurrent && <span className="ms-1 text-[10px]">✓</span>}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Authentic Example Sentences (from U-Dictionary) */}
                {displayedExamples.length > 0 || canFetchExamples ? (
                  <div className="mt-3 pt-3 border-t border-line/50 space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-ink font-semibold">
                        <BookOpenIcon size={14} className="text-subtitle" />
                        <span>Examples / أمثلة القاموس:</span>
                      </span>
                      <span className="flex items-center gap-2 flex-wrap justify-end">
                        {Boolean(result?.examples?.length) && <span className="text-[10px] text-muted font-mono">U-Dictionary</span>}
                        {displayedExamples.length > 1 && (
                          <button type="button" aria-expanded={showAllExamples}
                            onClick={() => setShowAllExamples(prev => !prev)}
                            className="text-[11px] font-semibold text-amber-700 dark:text-subtitle normal-case hover:underline cursor-pointer">
                            {showAllExamples ? "Show less" : `+${displayedExamples.length - 1} more`}
                          </button>
                        )}
                      </span>
                    </span>
                    <div className="space-y-2">
                      {displayedExamples.slice(0, showAllExamples ? undefined : 1).map((ex, exIdx) => (
                        <div
                          key={`ex-${exIdx}`}
                          className="p-2.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.04] border border-line text-xs sm:text-sm text-ink leading-relaxed space-y-1"
                        >
                          <p className="font-serif italic text-ink/90 break-words">
                            {renderHighlightedSentence(ex.sentence, inputText)}
                          </p>
                          {ex.source ? (
                            <span className="text-[10px] text-muted block text-end font-mono">
                              — {ex.source}
                            </span>
                          ) : null}
                        </div>
                      ))}
                      {canFetchExamples && displayedExamples.length < 30 && (showAllExamples || displayedExamples.length <= 1) && (
                        <button type="button" onClick={() => void loadMoreExamples()} disabled={Boolean(exampleRequest)}
                          className="text-xs font-semibold text-amber-700 dark:text-subtitle hover:underline disabled:opacity-50">
                          {exampleRequest ? "Loading examples..." : "Show more examples"}
                        </button>
                      )}
                      {exampleNotice && <p role="status" className="text-xs text-muted">{exampleNotice}</p>}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="text-lg sm:text-2xl font-medium text-muted/40 py-2">
                Translation
              </div>
            )}
          </div>

          {/* Bottom Toolbar for Target */}
          <div className="flex items-center justify-between pt-4 mt-4 border-t border-line/40 gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => handleSpeak(baseTranslation, targetLang)}
                disabled={!result?.translation}
                title="Listen translation"
                aria-label="Listen to translation"
                className="p-2 min-h-10 min-w-10 rounded-xl text-muted hover:text-ink hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-[color,background-color,border-color,opacity,transform,scale] inline-flex items-center justify-center"
              >
                <SpeakerIcon size={19} />
              </button>
              <button
                type="button"
                onClick={() => handleCopy(effectiveTranslation, "target")}
                disabled={!result?.translation}
                title={copiedTarget ? "Copied!" : "Copy translation"}
                aria-label="Copy translation"
                className="p-2 min-h-10 min-w-10 rounded-xl text-muted hover:text-ink hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-[color,background-color,border-color,opacity,transform,scale] relative inline-flex items-center justify-center"
              >
                {copiedTarget ? (
                  <span className="text-xs font-bold text-subtitle">✓</span>
                ) : (
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                  </svg>
                )}
              </button>

              {result?.provider && (
                <span className="text-[10px] text-muted/70 font-mono ms-1 px-2 py-0.5 rounded-md bg-black/[0.03] dark:bg-white/[0.05]">
                  via {result.provider === "udictionary" ? "U-Dictionary" : "Google"}
                </span>
              )}
            </div>

            {/* Save to My Words Button or Auto-Save Status */}
            {result?.translation ? (
              <div className="flex items-center gap-2">
                {(settings.translateSaveMode || "manual") === "auto" ? (
                  <div
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-[color,background-color,border-color,opacity,transform,scale] ${
                      savingWord
                        ? "bg-subtitle/15 text-ink border-subtitle/30"
                        : "bg-subtitle/15 text-amber-800 dark:text-subtitle border-subtitle/30"
                    }`}
                  >
                    {savingWord ? (
                      <>
                        <span className="h-3 w-3 rounded-full border-2 border-subtitle border-t-transparent animate-spin" />
                        <span>Auto-saving...</span>
                      </>
                    ) : (
                      <>
                        <span>✓ Auto-saved to words</span>
                      </>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSaveWord()}
                    disabled={isAlreadySaved || savingWord}
                    title={isAlreadySaved ? "Already saved in your words" : "Save to My Words"}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-[color,background-color,border-color,opacity,transform,scale] ${
                      isAlreadySaved || saveSuccess
                        ? "bg-subtitle/15 text-amber-800 dark:text-subtitle border border-subtitle/30 cursor-default"
                        : "btn btn-primary min-h-9 px-4 py-1.5 text-xs sm:text-sm"
                    }`}
                  >
                    {savingWord ? (
                      <>
                        <span className="h-3.5 w-3.5 rounded-full border-2 border-black border-t-transparent animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : isAlreadySaved || saveSuccess ? (
                      <>
                        <svg className="w-4 h-4 text-amber-700 dark:text-subtitle" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        <span>In your words</span>
                      </>
                    ) : (
                      <>
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                        </svg>
                        <span>Save to My Words</span>
                      </>
                    )}
                  </button>
                )}

                {/* Saved already, but with another translation: replace it in place. */}
                {canUpdateTranslation && !savingWord ? (
                  <button
                    type="button"
                    onClick={() => handleSaveWord(true)}
                    title={`Replace the stored translation "${existingForPair?.translation ?? ""}"`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-muted hover:text-ink hover:bg-white/10 border border-line transition-colors cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 12a9 9 0 1 1-3-6.7" />
                      <polyline points="21 3 21 9 15 9" />
                    </svg>
                    <span>Use this translation</span>
                  </button>
                ) : null}

                {/* If word was saved by accident, provide quick Delete button */}
                {matchedExistingWord ? (
                  <button
                    type="button"
                    onClick={handleDeleteWordFromTranslator}
                    disabled={isDeletingWord}
                    title="Delete this word from My Words (saved by accident)"
                    aria-label="Delete word from My Words"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-muted hover:text-bad hover:bg-bad/10 border border-line transition-colors cursor-pointer"
                  >
                    <TrashIcon size={14} />
                    <span>{isDeletingWord ? "Deleting..." : "Delete"}</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

