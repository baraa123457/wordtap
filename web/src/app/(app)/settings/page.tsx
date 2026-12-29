"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { fetchStats, fetchWords, setDailyGoal, deleteAccount } from "@/lib/api";
import { exportWordsToCsv, downloadCsvFile } from "@/lib/export";
import { exportWordsToAnki, downloadAnkiFile } from "@/lib/anki";
import { getStoredSettings, saveStoredSettings, type UserSettings, type PracticeMode } from "@/lib/settings";
import { chooseTheme, fetchCloudSettings, saveCloudSettings, type CloudUserSettings } from "@/lib/settings-sync";
import { canSpeak, detectVoiceGender, speak } from "@/lib/speech";
import { DownloadIcon, SpeakerIcon } from "@/components/Icons";
import { SegmentedControl } from "@/components/SegmentedControl";
import { SelectMenu } from "@/components/SelectMenu";

const GOALS = [10, 20, 50, 100] as const;

const TARGET_LANGS = [
  { code: "ar", label: "العربية (Arabic)" },
  { code: "en", label: "English" },
  { code: "de", label: "Deutsch (German)" },
  { code: "fr", label: "Français (French)" },
  { code: "es", label: "Español (Spanish)" },
  { code: "it", label: "Italiano (Italian)" },
  { code: "pt", label: "Português (Portuguese)" },
  { code: "tr", label: "Türkçe (Turkish)" },
  { code: "ru", label: "Русский (Russian)" },
];

export default function SettingsPage() {
  const router = useRouter();
  const { state: authState, signOut } = useAuth();
  const [settings, setSettings] = useState<UserSettings>(() => getStoredSettings());
  const [dailyGoalVal, setDailyGoalVal] = useState<number>(20);
  const [goalSaving, setGoalSaving] = useState(false);
  const [goalMessage, setGoalMessage] = useState<string | null>(null);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);

  // Password change state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Delete account state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Data export state
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  // Synced Desktop Player Subtitle Appearance state
  const [subSize, setSubSize] = useState<number>(28);
  const [subFont, setSubFont] = useState<string>('Arial, "Trebuchet MS", sans-serif');
  const [subColor, setSubColor] = useState<string>("#FFFFFF");
  const [subBg, setSubBg] = useState<"none" | "translucent" | "solid">("none");
  const [subWeight, setSubWeight] = useState<"400" | "700">("700");
  const [subSyncMessage, setSubSyncMessage] = useState<string | null>(null);

  async function handleExportCsv() {
    setExportBusy(true);
    setExportMessage(null);
    try {
      const words = await fetchWords();
      if (!words || words.length === 0) {
        setExportMessage("You don't have any saved words to export yet.");
        return;
      }
      const csv = exportWordsToCsv(words);
      downloadCsvFile(csv, `wordtap-vocabulary-${new Date().toISOString().slice(0, 10)}.csv`);
      setExportMessage(`Successfully exported ${words.length} saved word${words.length === 1 ? "" : "s"} as CSV!`);
    } catch (e: unknown) {
      setExportMessage(e instanceof Error ? e.message : "Failed to export words.");
    } finally {
      setExportBusy(false);
      setTimeout(() => setExportMessage(null), 5000);
    }
  }

  async function handleExportAnki() {
    setExportBusy(true);
    setExportMessage(null);
    try {
      const words = await fetchWords();
      if (!words || words.length === 0) {
        setExportMessage("You don't have any saved words to export yet.");
        return;
      }
      const ankiText = exportWordsToAnki(words);
      downloadAnkiFile(ankiText, `wordtap-anki-${new Date().toISOString().slice(0, 10)}.txt`);
      setExportMessage(`Exported ${words.length} words formatted for Anki! Import via Anki -> File -> Import.`);
    } catch (e: unknown) {
      setExportMessage(e instanceof Error ? e.message : "Failed to export for Anki.");
    } finally {
      setExportBusy(false);
      setTimeout(() => setExportMessage(null), 5000);
    }
  }

  async function handleDeleteAccount() {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteAccount();
      router.push("/");
    } catch (e: unknown) {
      setDeleteError(e instanceof Error ? e.message : "Failed to delete account");
      setDeleteBusy(false);
    }
  }

  useEffect(() => {
    fetchStats()
      .then((s) => setDailyGoalVal(s.daily_goal))
      .catch(() => {});

    let cleanupVoices: (() => void) | undefined;
    if (canSpeak() && typeof window !== "undefined" && "speechSynthesis" in window) {
      const loadVoices = () => {
        const v = window.speechSynthesis.getVoices();
        if (v && v.length > 0) setAvailableVoices(v);
      };
      loadVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
      cleanupVoices = () => {
        window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
      };
    }

    const syncSettings = () => setSettings(getStoredSettings());
    window.addEventListener("wordtap_theme_changed", syncSettings);
    window.addEventListener("wordtap_settings_changed", syncSettings);

    return () => {
      cleanupVoices?.();
      window.removeEventListener("wordtap_theme_changed", syncSettings);
      window.removeEventListener("wordtap_settings_changed", syncSettings);
    };
  }, []);

  useEffect(() => {
    if (!showDeleteModal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !deleteBusy) {
        setShowDeleteModal(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showDeleteModal, deleteBusy]);

  useEffect(() => {
    if (authState.status !== "signed-in") return;
    fetchCloudSettings().then((cloud) => {
      if (!cloud) return;
      const localCurrent = getStoredSettings();
      const localPatch: Partial<UserSettings> = {};
      if (cloud.theme && localCurrent.theme === "system" && !localStorage.getItem("wordtap_theme")) localPatch.theme = cloud.theme;
      if (cloud.targetLang) localPatch.targetLang = cloud.targetLang;
      if (cloud.translateSaveMode) localPatch.translateSaveMode = cloud.translateSaveMode;
      if (cloud.translationProvider) localPatch.translationProvider = cloud.translationProvider;
      if (Object.keys(localPatch).length > 0) {
        const updated = saveStoredSettings(localPatch);
        setSettings(updated);
      }
      if (typeof cloud.subCustomSize === "number" && cloud.subCustomSize >= 14 && cloud.subCustomSize <= 72) {
        setSubSize(cloud.subCustomSize);
      }
      if (cloud.subFontFamily) setSubFont(cloud.subFontFamily);
      if (cloud.subTextColor) setSubColor(cloud.subTextColor);
      if (cloud.subBgStyle) setSubBg(cloud.subBgStyle);
      if (cloud.subFontWeight) setSubWeight(cloud.subFontWeight);
    });
  }, [authState.status]);

  function update(partial: Partial<UserSettings>) {
    const updated = saveStoredSettings(partial);
    setSettings(updated);
    const cloudPatch: CloudUserSettings = {};
    
    if (partial.targetLang !== undefined) cloudPatch.targetLang = partial.targetLang;
    if (partial.translateSaveMode !== undefined) cloudPatch.translateSaveMode = partial.translateSaveMode;
    if (partial.translationProvider !== undefined) cloudPatch.translationProvider = partial.translationProvider;
    if (Object.keys(cloudPatch).length > 0) {
      void saveCloudSettings(cloudPatch);
    }
  }

  function updateSubtitlePref(patch: CloudUserSettings) {
    if (typeof patch.subCustomSize === "number") setSubSize(patch.subCustomSize);
    if (patch.subFontFamily !== undefined) setSubFont(patch.subFontFamily);
    if (patch.subTextColor !== undefined) setSubColor(patch.subTextColor);
    if (patch.subBgStyle !== undefined) setSubBg(patch.subBgStyle);
    if (patch.subFontWeight !== undefined) setSubWeight(patch.subFontWeight);
    void saveCloudSettings(patch).then((ok) => {
      if (ok) {
        setSubSyncMessage("Saved to your account across all devices.");
        setTimeout(() => setSubSyncMessage(null), 2500);
      }
    });
  }

  async function handleGoalChange(g: number) {
    setDailyGoalVal(g);
    setGoalSaving(true);
    setGoalMessage(null);
    try {
      await setDailyGoal(g);
      setGoalMessage("Daily goal saved!");
      setTimeout(() => setGoalMessage(null), 3000);
    } catch (e) {
      setGoalMessage(e instanceof Error ? e.message : "Could not save goal.");
    } finally {
      setGoalSaving(false);
    }
  }

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPwMessage(null);
    if (!newPassword) return;
    if (newPassword !== confirmPassword) {
      setPwMessage({ type: "error", text: "Passwords do not match." });
      return;
    }
    if (newPassword.length < 6) {
      setPwMessage({ type: "error", text: "Password must be at least 6 characters." });
      return;
    }
    setPwBusy(true);
    try {
      const { getSupabase } = await import("@/lib/supabase");
      const supabase = getSupabase();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setPwMessage({ type: "success", text: "Password changed successfully!" });
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: unknown) {
      setPwMessage({ type: "error", text: err instanceof Error ? err.message : "Could not change password." });
    } finally {
      setPwBusy(false);
    }
  }

  const userEmail = authState.status === "signed-in" ? authState.user.email : "";

  const isDictationMode = settings.practiceMode === "dictation";
  const isChoiceActive = !isDictationMode && (settings.enableChoice ?? (settings.practiceMode !== "typing"));
  const isTypingActive = !isDictationMode && (settings.enableTyping ?? (settings.practiceMode !== "choice"));

  function toggleQuestionType(type: "choice" | "typing" | "dictation") {
    if (type === "dictation") {
      update({
        practiceMode: "dictation",
        enableChoice: false,
        enableTyping: false,
      });
      return;
    }

    let nextChoice = isChoiceActive;
    let nextTyping = isTypingActive;

    if (type === "choice") {
      nextChoice = !isChoiceActive;
    } else {
      nextTyping = !isTypingActive;
    }

    if (!nextChoice && !nextTyping) {
      return;
    }

    let nextMode: PracticeMode = "mixed";
    if (nextChoice && !nextTyping) nextMode = "choice";
    if (!nextChoice && nextTyping) nextMode = "typing";

    update({
      enableChoice: nextChoice,
      enableTyping: nextTyping,
      practiceMode: nextMode,
    });
  }

  const lockedVoice = availableVoices.find((v) => v.voiceURI === settings.voiceURI);
  const lockedVoiceGender = lockedVoice ? detectVoiceGender(lockedVoice) : "unknown";

  return (
    <div className="mx-auto max-w-4xl grid gap-8 pb-16">
      {/* Title */}
      <div className="border-b border-line/60 pb-4">
        <h1 className="text-3xl font-extrabold tracking-tight text-ink flex items-center gap-2.5">
          <span>Settings</span>
          <span className="w-2.5 h-2.5 rounded-full bg-subtitle" />
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-muted">
          Customize your appearance, practice flow, audio speech, and account security.
        </p>
      </div>

      {/* Appearance / Theme */}
      <section className="apple-card p-6 grid gap-6">
        <div>
          <h2 className="text-lg font-bold text-ink">Appearance & Theme</h2>
          <p className="text-xs sm:text-sm text-muted">Choose your preferred visual mode for cinema study.</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {[
            {
              id: "light",
              label: "Light",
              desc: "Crisp daylight cinema",
              icon: (
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="5" />
                  <line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" />
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                  <line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" />
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                </svg>
              ),
            },
            {
              id: "dark",
              label: "Dark Theater",
              desc: "Deep midnight cinema",
              icon: (
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              ),
            },
            {
              id: "system",
              label: "System",
              desc: "Follow OS preference",
              icon: (
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                  <line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" />
                </svg>
              ),
            },
          ].map((t) => {
            const isSelected = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSettings(chooseTheme(t.id as UserSettings["theme"]))}
                className={`flex flex-col items-start gap-2 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer ${
                  isSelected
                    ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                    : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className={isSelected ? "text-subtitle" : "text-muted"}>{t.icon}</span>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center text-[length:var(--text-label)] font-bold ${
                      isSelected ? "bg-subtitle text-subtitle-ink border-subtitle" : "border-line"
                    }`}
                  >
                    {isSelected ? "✓" : ""}
                  </span>
                </div>
                <div>
                  <div className="font-bold text-ink text-sm">{t.label}</div>
                  <div className="text-xs text-muted mt-0.5">{t.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Synced Desktop Player Subtitle Appearance */}
      <section className="apple-card p-6 grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-ink">Desktop Player Subtitle Style</h2>
            <p className="text-xs sm:text-sm text-muted">
              Synced to your WordTap account — changes apply across your Windows and Mac players.
            </p>
          </div>
          {subSyncMessage && (
            <span className="text-xs font-semibold text-ok">{subSyncMessage}</span>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <label htmlFor="sync-sub-size" className="text-sm font-semibold text-ink">
                Font Size
              </label>
              <span className="text-xs font-mono font-bold text-subtitle">{subSize} px</span>
            </div>
            <div className="flex items-center gap-3">
              <input
                id="sync-sub-size"
                type="range"
                min={14}
                max={72}
                value={subSize}
                onChange={(e) => {
                  const val = Math.max(14, Math.min(72, Number(e.target.value) || 28));
                  updateSubtitlePref({ subCustomSize: val });
                }}
                className="flex-1 accent-[#facc3b] cursor-pointer"
              />
              <input
                type="number"
                min={14}
                max={72}
                value={subSize}
                aria-label="Subtitle font size in pixels"
                onChange={(e) => {
                  const val = Math.max(14, Math.min(72, Number(e.target.value) || 28));
                  updateSubtitlePref({ subCustomSize: val });
                }}
                className="w-16 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-xs font-mono text-ink text-center"
              />
            </div>
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-semibold text-ink">
              Font Family
            </span>
            <SelectMenu
              ariaLabel="Subtitle Font Family"
              value={subFont}
              onChange={(val) => updateSubtitlePref({ subFontFamily: val })}
              options={[
                { value: 'Arial, "Trebuchet MS", sans-serif', label: "Arial (Classic Cinema)" },
                { value: '"Readex Pro", -apple-system, BlinkMacSystemFont, sans-serif', label: "Readex Pro (Modern)" },
                { value: 'Verdana, Geneva, sans-serif', label: "Verdana (Wide & Clear)" },
                { value: 'Georgia, "Times New Roman", serif', label: "Georgia (Editorial Serif)" },
                { value: '"SF Mono", Consolas, monospace', label: "Monospace" },
              ]}
            />
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-semibold text-ink">Text Color</span>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { color: "#FFFFFF", label: "White" },
                { color: "#FACC3B", label: "Subtitle Yellow" },
                { color: "#7DD3FC", label: "Sky Blue" },
                { color: "#86EFAC", label: "Mint Green" },
              ].map((c) => (
                <button
                  key={c.color}
                  type="button"
                  title={c.label}
                  onClick={() => updateSubtitlePref({ subTextColor: c.color })}
                  className={`w-8 h-8 rounded-full border-2 cursor-pointer transition-transform ${
                    subColor.toLowerCase() === c.color.toLowerCase()
                      ? "border-subtitle scale-110 ring-2 ring-subtitle/40"
                      : "border-line hover:scale-105"
                  }`}
                  style={{ backgroundColor: c.color }}
                />
              ))}
            </div>
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-semibold text-ink">Background &amp; Weight</span>
            <div className="flex flex-wrap gap-2">
              {(["none", "translucent", "solid"] as const).map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => updateSubtitlePref({ subBgStyle: bg })}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold capitalize cursor-pointer transition-colors ${
                    subBg === bg
                      ? "border-subtitle bg-subtitle/15 text-ink"
                      : "border-line bg-surface text-muted hover:text-ink"
                  }`}
                >
                  {bg}
                </button>
              ))}
              <button
                type="button"
                onClick={() => updateSubtitlePref({ subFontWeight: subWeight === "700" ? "400" : "700" })}
                className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                  subWeight === "700"
                    ? "border-subtitle bg-subtitle/15 text-ink"
                    : "border-line bg-surface text-muted hover:text-ink"
                }`}
              >
                {subWeight === "700" ? "Bold (700)" : "Normal (400)"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 1. Practice & Learning */}
      <section className="apple-card p-6 grid gap-6">
        <div>
          <h2 className="text-lg font-bold text-ink">Practice & Review</h2>
          <p className="text-xs sm:text-sm text-muted">Configure question styles, session lengths, and review speed.</p>
        </div>

        {/* Auto-Advance Switch */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="font-semibold text-ink">Auto-advance on correct answers</div>
            <div className="text-xs sm:text-sm text-muted">
              Automatically advance to the next word when you answer correctly.
            </div>
          </div>
          <label className="relative inline-flex cursor-pointer items-center shrink-0">
            <input
              type="checkbox"
              aria-label="Auto-advance on correct answers"
              checked={settings.autoAdvance}
              onChange={(e) => update({ autoAdvance: e.target.checked })}
              className="peer sr-only"
            />
            <div className="peer h-6 w-11 rounded-full bg-line after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-[color,background-color,border-color,opacity,transform,scale] after:content-[''] peer-checked:bg-subtitle peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus-visible:ring-2 peer-focus-visible:ring-subtitle peer-focus-visible:ring-offset-2 shadow-2xs" />
          </label>
        </div>

        {/* Question Types */}
        <div className="border-t border-line/50 pt-4 grid gap-3">
          <div>
            <div className="font-semibold text-ink">Question types / Practice style</div>
            <div className="text-xs sm:text-sm text-muted">
              Choose Multiple Choice, Typing, both (Mixed), or Dictation (listen &amp; type).
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 pt-1">
            {/* Card 1: Multiple Choice */}
            <button
              type="button"
              onClick={() => toggleQuestionType("choice")}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                isChoiceActive
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-subtitle">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">Multiple Choice</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      isChoiceActive
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {isChoiceActive ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Choose the correct translation or word from 4 quick options.
                </p>
              </div>
            </button>

            {/* Card 2: Write the words */}
            <button
              type="button"
              onClick={() => toggleQuestionType("typing")}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                isTypingActive
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-subtitle">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">Write the words</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      isTypingActive
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {isTypingActive ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  See the translation and type the target word for strong active recall.
                </p>
              </div>
            </button>

            {/* Card 3: Dictation (Listen & Type) */}
            <button
              type="button"
              onClick={() => toggleQuestionType("dictation")}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                isDictationMode
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-subtitle">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink">Dictation</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      isDictationMode
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {isDictationMode ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Hear the word spoken aloud and spell it cleanly without seeing hints.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Session Size */}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center border-t border-line/50 pt-4">
          <div>
            <div className="font-semibold text-ink">Words per practice session</div>
            <div className="text-xs sm:text-sm text-muted">Number of words to review in each study round.</div>
          </div>
          <SelectMenu
            ariaLabel="Words per practice session"
            value={String(settings.sessionSize)}
            onChange={(val) => update({ sessionSize: Number(val) })}
            className="w-full sm:w-52"
            options={[
              { value: "5", label: "5 words (Quick)" },
              { value: "8", label: "8 words (Default)" },
              { value: "10", label: "10 words" },
              { value: "15", label: "15 words" },
              { value: "20", label: "20 words (Deep focus)" },
            ]}
          />
        </div>

        {/* Daily XP Goal */}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center border-t border-line/50 pt-4 max-w-full min-w-0">
          <div>
            <div className="font-semibold text-ink">Daily XP goal</div>
            <div className="text-xs sm:text-sm text-muted">Target XP to complete each day to maintain your streak.</div>
            {goalSaving ? (
              <div className="text-xs font-semibold text-muted mt-1">Saving…</div>
            ) : goalMessage ? (
              <div className="text-xs font-semibold text-ok mt-1">{goalMessage}</div>
            ) : null}
          </div>
          <div className="py-0.5 max-w-full min-w-0">
            <SegmentedControl
              ariaLabel="Daily XP goal"
              value={String(dailyGoalVal)}
              onChange={(val) => void handleGoalChange(Number(val))}
              options={GOALS.map((g) => ({
                value: String(g),
                label: `${g} XP`,
              }))}
            />
          </div>
        </div>
      </section>

      {/* 2. Languages & Translation */}
      <section className="apple-card p-6 grid gap-6">
        <div>
          <h2 className="text-lg font-bold text-ink">Translation & Languages</h2>
          <p className="text-xs sm:text-sm text-muted">Configure saving mode, dictionary provider, and default target language.</p>
        </div>

        {/* Translation Provider (Engine) */}
        <div className="grid gap-3">
          <div>
            <div className="font-semibold text-ink">Translation Provider (Engine)</div>
            <div className="text-xs sm:text-sm text-muted">
              Choose WordTap’s managed translation, Google Translate, or U-Dictionary. Your choice syncs to the extension and desktop player.
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 pt-1">
            {/* WordTap Managed Translation */}
            <button
              type="button"
              onClick={() => update({ translationProvider: "wordtap" })}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                settings.translationProvider === "wordtap"
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-amber-700 dark:text-subtitle">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="9"/></svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink text-sm">WordTap</span>
                  <span className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${settings.translationProvider === "wordtap" ? "bg-subtitle text-subtitle-ink border-subtitle" : "border-line bg-surface"}`}>
                    {settings.translationProvider === "wordtap" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Native English ↔ Arabic sentence translation, with Google or U-Dictionary fallback for isolated words and unsupported languages.
                </p>
              </div>
            </button>

            {/* Google Translate */}
            <button
              type="button"
              onClick={() => update({ translationProvider: "google" })}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                (settings.translationProvider || "google") === "google"
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-amber-700 dark:text-subtitle">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink text-sm">Google Translate</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      (settings.translationProvider || "google") === "google"
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {(settings.translationProvider || "google") === "google" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Fast, accurate general translation & automatic language detection across 100+ languages.
                </p>
              </div>
            </button>

            {/* U-Dictionary / Youdao */}
            <button
              type="button"
              onClick={() => update({ translationProvider: "udictionary" })}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                settings.translationProvider === "udictionary"
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-amber-700 dark:text-subtitle">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink text-sm">U-Dictionary</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      settings.translationProvider === "udictionary"
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {settings.translationProvider === "udictionary" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Deep Oxford & Collins dictionary queries with IPA phonetics, grammatical forms, and authentic examples.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Word Saving Mode */}
        <div className="grid gap-3">
          <div>
            <div className="font-semibold text-ink">Word saving in translator</div>
            <div className="text-xs sm:text-sm text-muted">
              Choose whether words translated on the dashboard are saved automatically or manually.
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 pt-1">
            {/* Manual Save Card */}
            <button
              type="button"
              onClick={() => update({ translateSaveMode: "manual" })}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                (settings.translateSaveMode || "manual") === "manual"
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-subtitle">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                  <polyline points="17 21 17 13 7 13 7 21" />
                  <polyline points="7 3 7 8 15 8" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink text-sm">Manual save</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      (settings.translateSaveMode || "manual") === "manual"
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {(settings.translateSaveMode || "manual") === "manual" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Words are saved only when you click the <strong>&quot;Save&quot;</strong> button.
                </p>
              </div>
            </button>

            {/* Subtitles Only Auto-Save Card */}
            <button
              type="button"
              onClick={() => update({ translateSaveMode: "subtitles_only" })}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                settings.translateSaveMode === "subtitles_only"
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-subtitle">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="3" />
                  <line x1="6" y1="12" x2="18" y2="12" />
                  <line x1="8" y1="15" x2="16" y2="15" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink text-sm">Subtitles only</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      settings.translateSaveMode === "subtitles_only"
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {settings.translateSaveMode === "subtitles_only" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Auto-save when clicking words in <strong>video subtitles</strong> only. Web text stays manual.
                </p>
              </div>
            </button>

            {/* Auto Save All Card */}
            <button
              type="button"
              onClick={() => update({ translateSaveMode: "auto" })}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                settings.translateSaveMode === "auto"
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-subtitle">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink text-sm">Auto-save all</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      settings.translateSaveMode === "auto"
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {settings.translateSaveMode === "auto" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Every translated word everywhere is automatically added to your practice list.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Optional Custom AI API Key (BYOK) */}
        <div className="grid gap-3 border-t border-line/50 pt-4">
          <div>
            <div className="font-semibold text-ink flex items-center gap-2">
              <span>Personal AI Translation Key</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-line text-muted uppercase">Optional</span>
            </div>
            <div className="text-xs sm:text-sm text-muted">
              WordTap includes free built-in translation. For context-aware AI definitions or zero rate-limits, you can provide your own free Google Gemini API key (from <a href="https://aistudio.google.com" target="_blank" rel="noopener noreferrer" className="text-subtitle hover:underline">aistudio.google.com</a>).
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 max-w-lg">
            <input
              type="password"
              placeholder="Paste your Gemini API key (AIzaSy...)"
              value={settings.customApiKey || ""}
              onChange={(e) => update({ customApiKey: e.target.value.trim() })}
              className="flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs sm:text-sm text-ink placeholder:text-muted/60 focus:border-subtitle focus:outline-none"
            />
            {settings.customApiKey ? (
              <button
                type="button"
                onClick={() => update({ customApiKey: "" })}
                className="btn btn-quiet min-h-11 text-[length:var(--text-control)] text-danger hover:underline px-3 py-2"
              >
                Clear key
              </button>
            ) : null}
          </div>
        </div>

        {/* Chrome & Edge Extension Download Card */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-subtitle/10 border border-subtitle/30">
          <div className="space-y-1">
            <div className="font-bold text-ink text-sm flex items-center gap-2">
              <DownloadIcon size={16} className="text-subtitle" />
              <span>WordTap Chrome &amp; Edge Extension</span>
            </div>
            <p className="text-xs text-muted">
              Click-to-translate video subtitles on YouTube and Netflix, and highlight text on any webpage.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/wordtap-extension.zip"
              download
              className="btn btn-primary min-h-11 px-3.5 py-1 text-[length:var(--text-control)] font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <DownloadIcon size={13} />
              <span>Download ZIP</span>
            </a>
            <Link
              href="/extension"
              className="btn btn-quiet min-h-11 px-3 py-1 text-[length:var(--text-control)] font-semibold text-subtitle hover:underline"
            >
              Setup guide →
            </Link>
          </div>
        </div>

        {/* Text Selection Translation Mode (Extension) */}
        <div className="grid gap-3 border-t border-line/50 pt-4">
          <div>
            <div className="font-semibold text-ink">Text selection translation</div>
            <div className="text-xs sm:text-sm text-muted">
              Choose how translations appear when you highlight words on web pages (Claude, ChatGPT, articles, Wikipedia, etc.).
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Pop-up Card */}
            <button
              type="button"
              onClick={() => update({ selectionMode: "immediate" })}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                (settings.selectionMode || "immediate") === "immediate"
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-subtitle">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink text-sm">Pop-up card</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      (settings.selectionMode || "immediate") === "immediate"
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {(settings.selectionMode || "immediate") === "immediate" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Immediately shows the translation card when you select text anywhere.
                </p>
              </div>
            </button>

            {/* Floating Icon */}
            <button
              type="button"
              onClick={() => update({ selectionMode: "icon" })}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                settings.selectionMode === "icon"
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-subtitle">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 8v8" />
                  <path d="M8 12h8" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink text-sm">Floating icon</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      settings.selectionMode === "icon"
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {settings.selectionMode === "icon" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Shows a small floating WordTap icon. Click it whenever you want to open the card.
                </p>
              </div>
            </button>

            {/* Hold Alt + Select */}
            <button
              type="button"
              onClick={() => update({ selectionMode: "alt" })}
              className={`flex items-start gap-3.5 p-4 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer select-text ${
                settings.selectionMode === "alt"
                  ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                  : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0 text-subtitle">
                <span className="text-xs font-extrabold tracking-tight">Alt</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink text-sm">Hold Alt + Select</span>
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-xs font-bold transition-colors ${
                      settings.selectionMode === "alt"
                        ? "bg-subtitle text-subtitle-ink border-subtitle"
                        : "border-line bg-surface"
                    }`}
                  >
                    {settings.selectionMode === "alt" ? "✓" : ""}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Only translate selected text when you hold the Alt (Option) key.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Default Translation Language */}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center border-t border-line/50 pt-4">
          <div>
            <div className="font-semibold text-ink">Default translation language</div>
            <div className="text-xs sm:text-sm text-muted">The language you want words translated into.</div>
          </div>
          <SelectMenu
            ariaLabel="Default translation language"
            value={settings.targetLang}
            onChange={(val) => update({ targetLang: val })}
            className="w-full sm:w-56"
            options={TARGET_LANGS.map((l) => ({ value: l.code, label: l.label }))}
          />
        </div>
      </section>

      {/* 3. Audio & Voice Settings */}
      <section className="apple-card p-6 grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line/50 pb-3">
          <div>
            <h2 className="text-lg font-bold text-ink">Audio & Voice Pronunciation</h2>
            <p className="text-xs sm:text-sm text-muted">Choose your voice gender, tone, and pronunciation pace.</p>
          </div>
          {canSpeak() ? (
            <button
              type="button"
              onClick={() =>
                speak(
                  "Hello, welcome to WordTap! This is how your vocabulary sounds.",
                  "en-US"
                )
              }
              className="btn btn-primary min-h-11 px-4 py-1.5 text-[length:var(--text-control)] font-semibold"
              title="Test current voice"
            >
              <SpeakerIcon size={16} /> Test Voice
            </button>
          ) : null}
        </div>

        {/* Voice Gender */}
        <div className="grid gap-2">
          <div className="font-semibold text-ink">Voice gender (Man or Woman)</div>
          <div className="text-xs sm:text-sm text-muted">Choose whether you prefer a female or male speaker.</div>
          <div className="grid gap-3 sm:grid-cols-3 mt-1">
            {[
              { id: "female", label: "Woman (Female)", desc: "Clear, warm tone" },
              { id: "male", label: "Man (Male)", desc: "Deeper resonant tone" },
              { id: "auto", label: "Auto / Default", desc: "System voice" },
            ].map((g) => {
              const isSelected = (settings.voiceGender || "male") === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                const genderId = g.id as UserSettings["voiceGender"];
                const lockConflicts =
                  genderId !== "auto" &&
                  Boolean(settings.voiceURI) &&
                  lockedVoiceGender !== "unknown" &&
                  lockedVoiceGender !== genderId;
                if (lockConflicts) update({ voiceGender: genderId, voiceURI: "" });
                else update({ voiceGender: genderId });
                speak("Testing " + g.label, "en-US", { gender: genderId });
              }}
                  className={`flex flex-col items-start gap-1 p-3.5 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer ${
                    isSelected
                      ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                      : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
                  }`}
                >
                  <span className="font-bold text-ink text-sm">{g.label}</span>
                  <span className="text-xs text-muted">{g.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Voice Tone */}
        <div className="grid gap-2 border-t border-line/50 pt-4">
          <div className="font-semibold text-ink">Voice tone & softness</div>
          <div className="text-xs sm:text-sm text-muted">Adjust how soft, calm, or deep the pronunciation sounds.</div>
          <div className="grid gap-3 sm:grid-cols-4 mt-1">
            {[
              { id: "soft", label: "Soft & Calm", desc: "Gentle cadence" },
              { id: "natural", label: "Natural", desc: "Balanced standard" },
              { id: "deep", label: "Deep & Rich", desc: "Lower resonance" },
              { id: "energetic", label: "Clear & Crisp", desc: "High clarity" },
            ].map((t) => {
              const isSelected = (settings.voiceTone || "soft") === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    update({ voiceTone: t.id as UserSettings["voiceTone"] });
                    speak("This is the " + t.label + " tone", "en-US", { tone: t.id as UserSettings["voiceTone"] });
                  }}
                  className={`flex flex-col items-start gap-1 p-3 rounded-2xl border text-start transition-[color,background-color,border-color,opacity,transform,scale] cursor-pointer ${
                    isSelected
                      ? "border-subtitle bg-subtitle/10 text-ink ring-2 ring-subtitle shadow-xs"
                      : "border-line bg-surface text-muted hover:text-ink hover:border-subtitle/40"
                  }`}
                >
                  <span className="font-bold text-ink text-sm">{t.label}</span>
                  <span className="text-xs text-muted">{t.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pronunciation Speed */}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center border-t border-line/50 pt-4">
          <div>
            <div className="font-semibold text-ink">Pronunciation speed</div>
            <div className="text-xs sm:text-sm text-muted">Adjust the playback rate for spoken words.</div>
          </div>
          <SelectMenu
            ariaLabel="Pronunciation speed"
            value={String(settings.speechRate)}
            onChange={(val) => {
              const r = Number(val);
              update({ speechRate: r });
              speak("Pronunciation speed updated", "en-US", { rate: r });
            }}
            className="w-full sm:w-52"
            options={[
              { value: "0.8", label: "0.8x (Slow)" },
              { value: "0.92", label: "0.92x (Soft & Natural)" },
              { value: "1", label: "1.0x (Normal)" },
              { value: "1.15", label: "1.15x (Fast)" },
            ]}
          />
        </div>

        {/* Specific Voice Lock (Optional Override) */}
        {availableVoices.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center border-t border-line/50 pt-4">
            <div>
              <div className="font-semibold text-ink">Lock specific browser voice</div>
              <div className="text-xs sm:text-sm text-muted">
                Pin your preferred system voice so it never changes automatically.
              </div>
            </div>
            <SelectMenu
              ariaLabel="Lock specific browser voice"
              value={settings.voiceURI || ""}
              onChange={(uri) => {
                const voice = availableVoices.find((v) => v.voiceURI === uri);
                const detected = voice ? detectVoiceGender(voice) : "unknown";
                if (uri && detected !== "unknown") {
                  update({ voiceURI: uri, voiceGender: detected });
                } else {
                  update({ voiceURI: uri });
                }
                if (uri) {
                  speak("Voice locked to this speaker", "en-US", { voiceURI: uri });
                }
              }}
              className="w-full sm:w-72 max-w-full"
              options={[
                { value: "", label: "Consistent Best Match (Recommended)" },
                ...availableVoices
                  .slice()
                  .sort((a, b) => (a.lang || "").localeCompare(b.lang || "") || a.name.localeCompare(b.name))
                  .map((v) => ({ value: v.voiceURI, label: `${v.name} (${v.lang})` })),
              ]}
            />
          <p className="text-xs text-muted">
            {settings.voiceURI
              ? lockedVoice
                ? settings.voiceGender !== "auto" &&
                  lockedVoiceGender !== "unknown" &&
                  lockedVoiceGender !== settings.voiceGender
                  ? `Detected: ${lockedVoiceGender} voice — conflicts with your gender setting, so your gender choice is used instead.`
                  : `Detected: ${lockedVoiceGender} voice. This voice is always used for this language.`
                : "This voice is not installed in this browser; your gender setting is used instead."
              : "Picks one consistent, best-matching voice per language."}
          </p>
          </div>
        ) : null}
      </section>

      {/* 4. Account & Security */}
      <section className="apple-card p-6 grid gap-6">
        <div>
          <h2 className="text-lg font-bold text-ink">Account & Security</h2>
          <p className="text-xs sm:text-sm text-muted">Manage your login details and account session.</p>
        </div>

        <div>
          <div className="text-xs font-semibold text-muted">Logged in as</div>
          <div className="text-base font-bold text-ink mt-0.5">{userEmail || "Signed in"}</div>
        </div>

        <form id="password" onSubmit={handlePasswordChange} className="grid gap-3 border-t border-line/50 pt-4">
          <div className="font-semibold text-ink">Change password</div>

          {pwMessage ? (
            <div
              className={`rounded-xl px-4 py-2 text-xs font-semibold ${
                pwMessage.type === "success" ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"
              }`}
            >
              {pwMessage.text}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="password"
              aria-label="New password"
              autoComplete="new-password"
              placeholder="New password (min. 6 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="field"
              required
            />
            <input
              type="password"
              aria-label="Confirm new password"
              autoComplete="new-password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="field"
              required
            />
          </div>

          <div className="flex justify-end pt-1">
            <button type="submit" disabled={pwBusy || !newPassword} className="btn btn-primary min-h-11 min-w-36 text-[length:var(--text-control)] font-semibold">
              {pwBusy ? "Updating…" : "Update Password"}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/50 pt-4">
          <div className="min-w-0">
            <div className="font-semibold text-ink">Sign out</div>
            <div className="text-xs sm:text-sm text-muted">Sign out of your WordTap session on this device.</div>
          </div>
          <button type="button" onClick={() => void signOut()} className="btn btn-quiet min-h-11 min-w-28 text-[length:var(--text-control)] font-medium shrink-0">
            Sign out
          </button>
        </div>

        {/* Bandwidth & Data Saver Mode */}
        <div className="border-t border-line/50 pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="font-semibold text-ink flex items-center gap-2">
                <span>Data Saver Mode (Audio-First)</span>
                <span className="rounded-full bg-subtitle/20 px-2 py-0.5 text-[length:var(--text-label)] font-bold text-amber-900 dark:text-subtitle">
                  Save 95% Data
                </span>
              </div>
              <div className="text-xs sm:text-sm text-muted">
                Prioritize lightweight audio clips and minimal posters in Stage 2 practice instead of heavy video streams. Ideal for slow or metered mobile connections.
              </div>
            </div>
            <button
              type="button"
              onClick={() => update({ dataSaverMode: !settings.dataSaverMode })}
              className={`apple-switch shrink-0 ${settings.dataSaverMode ? "apple-switch-on" : ""}`}
              aria-label="Toggle Data Saver Mode"
            >
              <span className="apple-switch-thumb" />
            </button>
          </div>
        </div>

        {/* Daily Practice Reminders (WhatsApp & Streak) */}
        <div className="border-t border-line/50 pt-4 space-y-3">
          <div>
            <div className="font-semibold text-ink flex items-center gap-1.5">
              <span>Daily Micro-Learning Reminders</span>
            </div>
            <div className="text-xs sm:text-sm text-muted">
              Never lose your streak. Get 1 vocabulary quiz from your shows delivered at your preferred hour.
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">
                WhatsApp Number (with country code)
              </label>
              <input
                type="tel"
                value={settings.whatsappReminderPhone || ""}
                onChange={(e) => update({ whatsappReminderPhone: e.target.value })}
                placeholder="+966 50 123 4567 or +20 10 1234 5678"
                className="field w-full text-xs sm:text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-ink block mb-1">
                Preferred Reminder Time
              </label>
              <input
                type="time"
                value={settings.reminderTime || "20:00"}
                onChange={(e) => update({ reminderTime: e.target.value })}
                className="field w-full text-xs sm:text-sm"
              />
            </div>
          </div>
        </div>

        {/* Your Data: Export */}
        <div className="border-t border-line/50 pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="font-semibold text-ink">Your data (Export CSV &amp; Anki)</div>
              <div className="text-xs sm:text-sm text-muted">
                Download your saved vocabulary with full subtitle sentences for offline use or Anki flashcards.
              </div>
              {exportMessage ? (
                <div className="text-xs font-semibold text-amber-700 dark:text-subtitle mt-1">{exportMessage}</div>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={exportBusy}
                onClick={() => void handleExportCsv()}
                className="btn min-h-11 px-3 text-[length:var(--text-control)] font-semibold flex items-center justify-center gap-2"
              >
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                disabled={exportBusy}
                onClick={() => void handleExportAnki()}
                className="btn min-h-11 px-3 text-[length:var(--text-control)] font-semibold flex items-center justify-center gap-2"
              >
                <span>Export Anki Deck</span>
              </button>
            </div>
          </div>
        </div>

        {/* Delete Account (Danger Zone) */}
        <div className="border-t border-bad/30 pt-4 bg-bad-soft/30 -mx-6 -mb-6 p-6 rounded-b-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="font-bold text-bad">Delete account</div>
              <div className="text-xs sm:text-sm text-muted">
                Permanently delete your account, all saved vocabulary words, and learning progress.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowDeleteModal(true)}
              className="btn btn-bad min-h-11 min-w-36 shrink-0 text-[length:var(--text-control)] font-semibold"
            >
              Delete account
            </button>
          </div>
        </div>
      </section>

      {/* Confirmation Modal */}
      {showDeleteModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => {
            if (!deleteBusy) setShowDeleteModal(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border-2 border-bad bg-surface p-6 shadow-2xl grid gap-4 animate-in fade-in zoom-in-95 duration-150"
          >
            <h2 id="delete-account-title" className="flex items-center gap-3 text-bad font-bold text-xl">
              <span>Delete Account?</span>
            </h2>
            <p className="text-sm text-ink leading-relaxed">
              Are you sure you want to permanently delete your account? This action <strong>cannot be undone</strong>. All your saved vocabulary, Leitner boxes, XP, and streak will be permanently erased.
            </p>

            {deleteError ? (
              <div className="rounded-xl bg-bad-soft p-3 text-xs font-semibold text-bad">
                {deleteError}
              </div>
            ) : null}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setShowDeleteModal(false)}
                className="btn btn-quiet"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => void handleDeleteAccount()}
                className="btn btn-bad"
              >
                {deleteBusy ? "Deleting..." : "Yes, delete account"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

