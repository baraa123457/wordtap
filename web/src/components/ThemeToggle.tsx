"use client";

import { useEffect, useState } from "react";
import { getStoredSettings, type ThemeMode } from "@/lib/settings";
import { chooseTheme } from "@/lib/settings-sync";
import { MoonIcon, SunIcon } from "./Icons";

export function ThemeToggle() {
  const [mounted, setMounted] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setMounted(true);
    const s = getStoredSettings();
    checkDark(s.theme || "system");

    function onThemeChange() {
      const updated = getStoredSettings();
      checkDark(updated.theme || "system");
    }

    window.addEventListener("wordtap_theme_changed", onThemeChange);
    window.addEventListener("wordtap_settings_changed", onThemeChange);

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onMedia = () => {
      const current = getStoredSettings();
      if (current.theme === "system") checkDark("system");
    };
    media.addEventListener("change", onMedia);

    return () => {
      window.removeEventListener("wordtap_theme_changed", onThemeChange);
      window.removeEventListener("wordtap_settings_changed", onThemeChange);
      media.removeEventListener("change", onMedia);
    };
  }, []);

  function checkDark(t: ThemeMode) {
    if (typeof window === "undefined") return;
    const dark =
      t === "dark" ||
      (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    setIsDark(dark);
  }

  function toggle() {
    const next: ThemeMode = isDark ? "light" : "dark";
    chooseTheme(next);
    setIsDark(!isDark);
  }

  if (!mounted) {
    return (
      <div className="min-h-11 min-w-11 rounded-xl" aria-hidden />
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="btn btn-quiet min-h-11 min-w-11 p-0 text-muted hover:text-ink transition-colors cursor-pointer flex items-center justify-center shrink-0"
      title={isDark ? "Switch to Light mode" : "Switch to Dark mode"}
      aria-label={isDark ? "Switch to Light mode" : "Switch to Dark mode"}
    >
      {isDark ? <SunIcon size={20} /> : <MoonIcon size={20} />}
    </button>
  );
}
