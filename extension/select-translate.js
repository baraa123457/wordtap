/**
 * WordTap – Instant Selection Translator
 * Automatically shows a clean translation pop-up or floating icon when text
 * is selected on any webpage, with dynamic English speech pronunciation.
 */
(() => {
  if (window.__wordtapSelectTranslate) return;
  window.__wordtapSelectTranslate = true;

  function selectionSourceUrl() {
    const url = new URL(location.href);
    const video = document.querySelector("video");
    if (!video || !Number.isFinite(video.currentTime)) return url.href;
    const seconds = Math.floor(video.currentTime);
    if (/(^|\.)youtube\.com$/.test(url.hostname) && url.pathname === "/watch") {
      url.searchParams.set("t", seconds + "s");
    } else if (/(^|\.)netflix\.com$/.test(url.hostname) && /\/watch\/\d+/.test(url.pathname)) {
      url.hash = "wordtap-time=" + seconds;
    }
    return url.href;
  }

  function isTrustedWordTapSite() {
    if (typeof window === "undefined" || !window.location) return false;
    const hn = window.location.hostname.toLowerCase();
    return (
      hn === "localhost" ||
      hn === "127.0.0.1" ||
      hn === "wordtap.tech" ||
      hn.endsWith(".wordtap.tech") ||
      hn === "wordtap.vercel.app" ||
      hn.endsWith(".wordtap.vercel.app")
    );
  }

  const IS_WORDTAP_WEB = isTrustedWordTapSite();

  if (IS_WORDTAP_WEB) {
    function syncSettingsFromWeb() {
      try {
        const raw = localStorage.getItem("wordtap_settings");
        if (raw && isContextValid() && chrome.storage && chrome.storage.sync) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            const updates = {};
            if (parsed.translateSaveMode) {
              updates.translateSaveMode = parsed.translateSaveMode;
              updates.saveWords = parsed.translateSaveMode !== "manual";
            }
            if (parsed.selectionMode) {
              updates.selectionMode = parsed.selectionMode;
            }
            if (["wordtap", "google", "udictionary"].includes(parsed.translationProvider)) {
              updates.translationProvider = parsed.translationProvider;
            }
            if (parsed.targetLang) {
              updates.targetLang = parsed.targetLang;
            }
        if (typeof parsed.speechRate === "number") {
          updates.speechRate = parsed.speechRate;
        }
        if (parsed.voiceGender) {
          updates.voiceGender = parsed.voiceGender;
        }
        if (parsed.voiceTone) {
          updates.voiceTone = parsed.voiceTone;
        }
        if (typeof parsed.voiceURI === "string") {
          updates.voiceURI = parsed.voiceURI;
        }
            if (Object.keys(updates).length > 0) {
              chrome.storage.sync.set(updates);
            }
          }
        }
      } catch (_) {}
    }
    syncSettingsFromWeb();

    function syncHistoryToWeb() {
      try {
        safeSendMessage({ type: "history:get" }, (res) => {
          if (!res || !Array.isArray(res.history) || res.history.length === 0) return;
          const existingRaw = localStorage.getItem("wordtap_history");
          let existing;
          try { existing = existingRaw ? JSON.parse(existingRaw) : []; } catch (_) { existing = null; }
          if (!Array.isArray(existing)) return;
          const seen = new Set(
            existing.map((h) => `${(h.text || "").toLowerCase()}|${h.target_lang || ""}`),
          );
          let changed = false;
          const merged = [...existing];
          for (const item of res.history) {
            if (!item || !item.text) continue;
            const key = `${item.text.toLowerCase()}|${item.lang || "ar"}`;
            if (seen.has(key)) continue;
            seen.add(key);
            merged.push({
              id: item.id || "ext-" + Date.now(),
              text: item.text,
              translation: item.translation || "",
              src_lang: item.src || "auto",
              target_lang: item.lang || "ar",
              source: item.source === "subtitle" ? "subtitle" : "selection",
              timestamp: item.timestamp || new Date().toISOString(),
              saved: Boolean(item.saved),
            });
            changed = true;
          }
          if (changed) {
            merged.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
            localStorage.setItem("wordtap_history", JSON.stringify(merged.slice(0, 300)));
            window.dispatchEvent(new CustomEvent("wordtap_history_updated"));
          }
        });
      } catch (_) {}
    }
    syncHistoryToWeb();

    function syncDeletedWordsFromWeb() {
      try {
        const raw = localStorage.getItem("wordtap_deleted_words");
        if (raw && isContextValid() && chrome.storage) {
          const list = JSON.parse(raw);
          if (Array.isArray(list) && list.length > 0) {
            for (const item of list) {
              const text = typeof item === "string" ? item : item.text;
              const srcLang = typeof item === "object" ? item.srcLang : "auto";
              safeSendMessage({ type: "word:delete", text, srcLang });
            }
          }
        }
      } catch (_) {}
    }
    syncDeletedWordsFromWeb();
    window.addEventListener("wordtap_settings_changed", syncSettingsFromWeb);
    window.addEventListener("storage", (e) => {
      if (e.key === "wordtap_settings") syncSettingsFromWeb();
      if (e.key === "wordtap_deleted_words") syncDeletedWordsFromWeb();
    });
    window.addEventListener("message", (e) => {
      if (e.data && e.data.type === "wordtap:sync-settings") {
        syncSettingsFromWeb();
      }
      if (e.data && e.data.type === "wordtap:word-deleted") {
        safeSendMessage({
          type: "word:delete",
          text: e.data.text,
          srcLang: e.data.srcLang || "auto",
        });
      }
      if (e.data && e.data.type === "wordtap:history-deleted") {
        safeSendMessage({
          type: "history:delete",
          id: e.data.id,
          text: e.data.text,
          lang: e.data.targetLang,
        });
      }
      if (e.data && e.data.type === "wordtap:history-cleared") {
        safeSendMessage({ type: "history:clear" });
      }
    });
  }

  const RTL_LANGS = ["ar", "fa", "ur", "he"];
  const SUBTITLE_SELECTOR = [
    // YouTube
    ".ytp-caption-window-container",
    ".caption-window",
    '[class*="caption-window"]',
    '[class*="ytp-caption"]',
    // Netflix
    ".player-timedtext",
    '[class*="player-timedtext"]',
    // Amazon Prime Video
    ".atvwebplayersdk-captions-text",
    ".atvwebplayersdk-captions-overlay",
    '[class*="atvwebplayersdk-captions"]',
    // Disney+
    ".dss-subtitle-renderer-wrapper",
    ".dss-subtitle-renderer-cue",
    '[class*="dss-subtitle"]',
    // Udemy
    '[data-purpose="captions-cue-text"]',
    ".captions-display--captions-container--P9o-a",
    '[class*="captions-display--captions-container"]',
    // Coursera
    ".c-video-captions-container",
    '[class*="c-video-captions"]',
    // TED
    ".Transcript__cue",
    '[class*="Transcript__cue"]',
    // Generic video players: Video.js, JWPlayer, Shaka Player, Bitmovin, HTML5
    ".vjs-text-track-display",
    '[class*="vjs-text-track"]',
    '[class*="jw-text-track"]',
    '[class*="shaka-text-container"]',
    '[class*="bmpui-ui-subtitle-overlay"]',
    // BBC Video Player & SMP Subtitles
    ".smp-subtitles",
    ".smp-subtitles-container",
    '[class*="subtitles-container"]',
    '[class*="subtitles-cue"]',
    '[class*="smp-subtitles"]',
    '[class*="gel-video-subtitles"]',
    '[data-bbc-container="subtitles"]',
    "smp-toucan-player",
    // Semantic ARIA cue containers
    '[aria-label*="captions" i]',
    '[aria-label*="subtitles" i]',
  ].join(",");

  const SAVE_NOTES = {
    synced:       { text: "✓ Saved to your WordTap account", warn: false },
    queued:       { text: "✓ Saved · will sync when online", warn: true },
    "signed-out": { text: "Failed to save · Please sign in to WordTap", warn: true },
    local:        { text: "Failed to save · Please sign in to WordTap", warn: true }
  };

  // ── Context Validity Helper (prevents "Extension context invalidated") ────
  function isContextValid() {
    try {
      return typeof chrome !== "undefined" && !!chrome.runtime && !!chrome.runtime.id;
    } catch (_) {
      return false;
    }
  }

  function safeSendMessage(msg, callback) {
    if (!isContextValid()) return;
    try {
      chrome.runtime.sendMessage(msg, (response) => {
        if (!isContextValid() || (chrome.runtime && chrome.runtime.lastError)) {
          if (callback) callback(null);
          return;
        }
        if (callback) callback(response);
      });
    } catch (_) {
      // Extension context was invalidated by reload
    }
  }

  // ── Settings ─────────────────────────────────────────────────────────────
  const settings = {
    enabled: true,
    saveWords: false,
    translateSaveMode: "manual",
    targetLang: "ar",
    selectionMode: "immediate", // "immediate" | "icon" | "alt" | "off"
    speechRate: 0.92,
    voiceGender: "male",
    voiceTone: "soft",
    voiceURI: "",
  };

  let savedWordsSet = new Set();

  function normWord(w) {
    if (!w) return "";
    return w.trim().toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  }

  function updateSavedWordsFromStorage() {
    if (!isContextValid() || !chrome.storage || !chrome.storage.local) return;
    try {
      chrome.storage.local.get({ words: {}, deleted: [] }, (data) => {
        if (!data) return;
        const deleted = Array.isArray(data.deleted) ? data.deleted.map((d) => normWord(d)) : [];
        const set = new Set();
        if (data.words && typeof data.words === "object") {
          for (const [key, item] of Object.entries(data.words)) {
            if (item && item.text) {
              const n = normWord(item.text);
              if (n && !deleted.includes(n)) set.add(n);
            }
            const parts = key.split("|");
            if (parts.length >= 3) {
              const kw = parts.slice(2).join("|");
              const n = normWord(kw);
              if (n && !deleted.includes(n)) set.add(n);
            }
          }
        }
        savedWordsSet = set;
      });
    } catch (_) {}
  }

  function isWordSaved(raw) {
    if (!raw) return false;
    const n = normWord(raw);
    return savedWordsSet.has(n) || savedWordsSet.has(raw.trim().toLowerCase());
  }

  updateSavedWordsFromStorage();

  function syncFromWebsiteStorage() {
    // SECURITY: Strictly restrict reading session tokens and cached words to trusted WordTap origins
    if (!IS_WORDTAP_WEB) return;

    try {
      const cached = localStorage.getItem("wordtap_cached_words");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          for (const item of parsed) {
            if (item && item.text) {
              const n = normWord(item.text);
              if (n) savedWordsSet.add(n);
              savedWordsSet.add(item.text.trim().toLowerCase());
            }
          }
          safeSendMessage({ type: "words:save-batch", words: parsed });
        }
      }
      // Session tokens are intentionally NOT copied from the website. The extension
      // keeps its own Supabase session: sharing a refresh_token makes the two clients
      // rotate/invalidate each other and signs both out.
    } catch (_) {}
  }

  syncFromWebsiteStorage();

  window.addEventListener("message", (e) => {
    // SECURITY: Strictly restrict cross-window messages to trusted WordTap origins
    if (!IS_WORDTAP_WEB || !e.origin || e.origin !== window.location.origin) return;
    if (!e.data || typeof e.data !== "object") return;
    if (e.data.type === "wordtap:words-synced" && Array.isArray(e.data.words)) {
      for (const item of e.data.words) {
        if (item && item.text) {
          const n = normWord(item.text);
          if (n) savedWordsSet.add(n);
          savedWordsSet.add(item.text.trim().toLowerCase());
        }
      }
      safeSendMessage({ type: "words:save-batch", words: e.data.words });
      if (lastEntry && !lastEntry.ocr && isWordSaved(lastEntry.text)) {
        setSaveBtnState(true);
      }
    } else if (e.data.type === "wordtap:word-deleted" && e.data.text) {
      const n = normWord(e.data.text);
      savedWordsSet.delete(n);
      savedWordsSet.delete(e.data.text.trim().toLowerCase());
      if (lastEntry && normWord(lastEntry.text) === n) {
        setSaveBtnState(false);
      }
    }
  });

  window.addEventListener("wordtap_words_synced", (e) => {
    if (!IS_WORDTAP_WEB) return;
    if (e.detail && Array.isArray(e.detail.words)) {
      for (const item of e.detail.words) {
        if (item && item.text) {
          const n = normWord(item.text);
          if (n) savedWordsSet.add(n);
          savedWordsSet.add(item.text.trim().toLowerCase());
        }
      }
      safeSendMessage({ type: "words:save-batch", words: e.detail.words });
      if (lastEntry && !lastEntry.ocr && isWordSaved(lastEntry.text)) {
        setSaveBtnState(true);
      }
    }
  });

  window.addEventListener("wordtap:word-deleted", (e) => {
    if (!IS_WORDTAP_WEB) return;
    if (e.detail && e.detail.text) {
      const n = normWord(e.detail.text);
      savedWordsSet.delete(n);
      savedWordsSet.delete(e.detail.text.trim().toLowerCase());
      if (lastEntry && normWord(lastEntry.text) === n) {
        setSaveBtnState(false);
      }
    }
  });

  if (isContextValid() && chrome.storage && chrome.storage.sync) {
    try {
      chrome.storage.sync.get(settings, (v) => {
        if (v) Object.assign(settings, v);
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "sync") {
          let webChanged = false;
          for (const k in changes) {
            settings[k] = changes[k].newValue;
            if (k === "selectionMode" || k === "targetLang" || k === "translateSaveMode") {
              webChanged = true;
            }
          }
          if (!settings.enabled || settings.selectionMode === "off") {
            hideAll();
          }
          if (IS_WORDTAP_WEB && webChanged) {
            try {
              const raw = localStorage.getItem("wordtap_settings");
              const curr = raw ? JSON.parse(raw) : {};
              let dirty = false;
              for (const k of ["selectionMode", "targetLang", "translateSaveMode"]) {
                if (changes[k] && curr[k] !== changes[k].newValue) {
                  curr[k] = changes[k].newValue;
                  dirty = true;
                }
              }
              if (dirty) {
                localStorage.setItem("wordtap_settings", JSON.stringify(curr));
                window.dispatchEvent(new CustomEvent("wordtap_settings_synced_from_ext"));
              }
            } catch (_) {}
          }
        } else if (area === "local") {
          if (changes.words || changes.deleted) updateSavedWordsFromStorage();
          if (IS_WORDTAP_WEB && changes.history && typeof syncHistoryToWeb === "function") {
            syncHistoryToWeb();
          }
        }
      });
    } catch (_) {}
  }

  // ── Shadow DOM Host for Style Isolation ─────────────────────────────────
  const host = document.createElement("div");
  host.setAttribute("id", "wordtap-select-host");
  // NOTE: `all:initial` does NOT reset `direction` / `unicode-bidi`, so an RTL host
  // page would flip the whole card. Force LTR chrome explicitly.
  host.style.cssText = "all:initial;direction:ltr;unicode-bidi:isolate;position:fixed;z-index:2147483647;top:0;left:0;pointer-events:none;";
  const shadow = host.attachShadow({ mode: "open" });

  shadow.innerHTML = `
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    /* Non-intrusive floating icon: discreet 28px bubble that never blocks text */
    .icon-btn {
      position: fixed;
      display: none;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: #141731;
      border: 1.5px solid #facc3b;
      cursor: pointer;
      pointer-events: auto;
      box-shadow: 0 4px 16px rgba(0,0,0,0.5);
      transition: transform 0.12s ease, box-shadow 0.12s ease;
      user-select: none;
      z-index: 2147483647;
    }
    .icon-btn:hover {
      transform: scale(1.15);
      box-shadow: 0 6px 20px rgba(0,0,0,0.65);
      background: #1a1e3f;
    }
    .icon-btn svg { display: block; }

    /* ── Translation card ──────────────────────────────────────────────
       Three stacked regions: [header] [scrollable body] [footer].
       The header wraps and the body scrolls, so a long selected sentence
       can never push buttons/badges on top of each other. */
    .card {
      position: fixed;
      display: none;
      flex-direction: column;
      gap: 10px;
      width: 320px;
      max-width: calc(100vw - 16px);
      max-height: calc(100vh - 24px);   /* never taller than the screen; body scrolls */
      transition: width 0.12s ease;
      padding: 12px 14px 12px;
      direction: ltr;
      background: rgba(16, 18, 38, 0.97);
      backdrop-filter: blur(20px);
      -webkit-backdrop-filter: blur(20px);
      color: #ffffff;
      border-radius: 16px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 16px 40px rgba(0,0,0,0.6), 0 2px 6px rgba(0,0,0,0.3);
      pointer-events: auto;
      font: 13px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Readex Pro", system-ui, sans-serif;
      animation: fadeIn 0.12s ease-out;
      user-select: text;
      z-index: 2147483647;
    }

    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    /* ── Header: word · edit · badges · speaker ………… close ── */
    .card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      cursor: grab;
      user-select: none;
    }
    .orig-wrap {
      display: flex;
      flex-direction: column;
      gap: 0;
      flex: 1;
      min-width: 0;
    }
    .word-line {
      display: flex;
      align-items: center;
      flex-wrap: wrap;            /* badges only drop to a 2nd line for very long words */
      gap: 6px 6px;
      min-width: 0;
    }

    .orig {
      flex: 0 1 auto;
      min-width: 0;
      max-width: 100%;
      font-size: 15px;
      font-weight: 700;
      line-height: 1.35;
      color: #ffffff;
      cursor: pointer;
      overflow: hidden;
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 1;
      line-clamp: 1;
      border-bottom: 1px dashed transparent;
      transition: border-color 0.15s;
    }
    .card .orig.ocr-result { display: block; max-height: 9em; overflow-y: auto; }
    .orig:hover { border-bottom-color: rgba(250, 204, 59, 0.6); }

    /* Long selection (sentence / paragraph): the text gets the full first
       line(s) and everything else wraps below it. */
    .card.is-long .orig {
      flex: 1 1 100%;
      font-size: 13px;
      font-weight: 600;
      line-height: 1.5;
      color: #c9cdea;
      -webkit-line-clamp: 4;
      line-clamp: 4;
    }
    .card.is-long .pos-badge,
    .card.is-long .vform-badge { display: none !important; }

    .edit-btn {
      background: none;
      border: none;
      color: #959cc2;
      cursor: pointer;
      padding: 3px;
      border-radius: 5px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      opacity: 0.7;
      transition: all 0.15s ease;
      flex: none;
    }
    .edit-btn:hover {
      opacity: 1;
      color: #facc3b;
      background: rgba(250, 204, 59, 0.15);
    }

    .orig-input,
    .tr-input {
      flex: 1 1 140px;
      min-width: 0;
      width: 100%;
      min-height: 28px;
      max-height: 110px;
      resize: none;
      overflow-y: auto;
      field-sizing: content;       /* grows with the text (Chrome 123+) */
      user-select: text;           /* the header disables selection; the editor must not */
      -webkit-user-select: text;
      cursor: text;
      background: rgba(14, 16, 34, 0.95);
      border: 1px solid #facc3b;
      border-radius: 8px;
      color: #ffffff;
      font-family: inherit;
      font-weight: 700;
      line-height: 1.4;
      padding: 4px 8px;
      outline: none;
      box-shadow: 0 0 0 2px rgba(250, 204, 59, 0.2);
    }
    .orig-input { font-size: 13px; }
    .tr-input { font-size: 15px; font-family: "Readex Pro", system-ui, sans-serif; }

    .save-edit-btn {
      background: #facc3b;
      color: #12152e;
      border: none;
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 12px;
      font-weight: 800;
      cursor: pointer;
      transition: background 0.12s, transform 0.1s;
      flex: none;
    }
    .save-edit-btn:hover { background: #ffe270; transform: scale(1.05); }

    .speak-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: none;
      border: none;
      color: #facc3b;
      cursor: pointer;
      padding: 3px;
      border-radius: 6px;
      flex: none;
      transition: color 0.15s, background-color 0.15s;
    }
    .speak-btn:hover {
      color: #ffe270;
      background: rgba(250, 204, 59, 0.16);
    }
    .speak-btn.speaking { color: #facc3b; background: rgba(250, 204, 59, 0.18); }
    .speak-btn.speaking .wave-1 { animation: soundwave 0.5s infinite alternate ease-in-out; }
    .speak-btn.speaking .wave-2 { animation: soundwave 0.5s infinite alternate ease-in-out 0.2s; }
    @keyframes soundwave {
      0% { opacity: 0.2; transform: scale(0.85); }
      100% { opacity: 1; transform: scale(1.15); }
    }

    .pos-badge {
      display: none;
      align-items: center;
      gap: 3px;
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(250, 204, 59, 0.14);
      color: #ffd23f;
      border: 1px solid rgba(250, 204, 59, 0.4);
      letter-spacing: 0.2px;
      white-space: nowrap;
      text-transform: lowercase;
      flex: none;
      unicode-bidi: isolate;
    }
    .vform-badge {
      display: none;
      align-items: center;
      gap: 2px;
      font-size: 10.5px;
      font-weight: 800;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(96, 165, 250, 0.16);
      color: #93c5fd;
      border: 1px solid rgba(96, 165, 250, 0.38);
      letter-spacing: 0.2px;
      white-space: nowrap;
      flex: none;
    }

    .close-btn {
      flex: none;
      margin-left: auto;
      width: 24px;
      height: 24px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: none;
      border: none;
      color: #959cc2;
      cursor: pointer;
      border-radius: 7px;
      padding: 0;
    }
    .close-btn:hover { color: #ffffff; background: rgba(239, 68, 68, 0.35); }

    /* ── Body: translation, status, suggestions. Scrolls when tall. ── */
    .card-body {
      display: flex;
      flex-direction: column;
      gap: 10px;
      flex: 1 1 auto;
      min-height: 0;              /* lets a flex child actually shrink + scroll */
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
      scrollbar-color: rgba(255, 255, 255, 0.25) transparent;
    }
    .card-body > * { flex: none; }

    /* Translation */
    .tr-row {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      min-width: 0;
    }
    .tr-row .edit-btn { order: -1; margin-top: 5px; }   /* pencil sits on the left, as in the design */
    .tr {
      flex: 1 1 auto;
      min-width: 0;
      font-size: 21px;
      font-weight: 700;
      line-height: 1.4;
      color: #ffffff;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
      font-family: "Readex Pro", -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
      cursor: pointer;
      border-bottom: 1px dashed transparent;
      transition: border-bottom-color 0.15s;
    }
    .tr:hover { border-bottom-color: rgba(250, 204, 59, 0.4); }
    .tr[dir="rtl"] { text-align: right; }
    .tr[dir="ltr"] { text-align: left; }
    .card.is-long .tr {
      font-size: 15px;
      font-weight: 600;
      line-height: 1.7;
    }

    .status {
      font-size: 11px;
      color: #4ade80;
      display: none;
      overflow-wrap: anywhere;
    }
    .status[data-warn="true"] { color: #fbbf24; }

    .corr-row {
      display: none;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 6px;
      font-size: 11.5px;
      flex-wrap: wrap;
      color: #cbd5e1;
      background: rgba(250, 204, 59, 0.12);
      border: 1px solid rgba(250, 204, 59, 0.3);
      padding: 4px 9px;
      border-radius: 8px;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .corr-link {
      background: none;
      border: none;
      padding: 0;
      color: #ffd23f;
      font: inherit;
      font-weight: 700;
      text-decoration: underline;
      cursor: pointer;
      text-align: start;
    }
    .corr-link:hover { color: #ffffff; }

    .alts-row {
      display: none;
      flex-wrap: wrap;
      gap: 6px;
    }
    .tr-row:has(.tr[dir="rtl"]) ~ .alts-row { direction: rtl; }
    .alt-chip {
      max-width: 100%;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(255, 255, 255, 0.06);
      color: #d1d5f0;
      border-radius: 14px;
      padding: 4px 12px;
      font-size: 12.5px;
      line-height: 1.35;
      font-family: inherit;
      text-align: start;
      white-space: normal;        /* a long suggestion wraps inside its own pill */
      overflow-wrap: anywhere;
      cursor: pointer;
      unicode-bidi: plaintext;
      transition: all 0.12s ease;
    }
    .alt-chip:hover {
      border-color: #facc3b;
      color: #ffffff;
      background: rgba(250, 204, 59, 0.15);
    }

    /* ── Footer: always visible, never scrolls away ── */
    .card-footer {
      display: flex;
      gap: 8px;
      flex: none;
      padding-top: 10px;
      border-top: 1px solid rgba(255, 255, 255, 0.1);
    }
    .wt-open-btn,
    .save-btn {
      flex: 1 1 0;                /* equal halves; if Save is hidden, WordTap takes the row */
      min-width: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 36px;
      padding: 0 10px;
      border-radius: 10px;
      font-family: inherit;
      font-size: 13px;
      font-weight: 700;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
      transition: background 0.12s, border-color 0.12s, color 0.12s, transform 0.1s;
    }
    .wt-open-btn {
      background: rgba(255, 255, 255, 0.04);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.18);
    }
    .wt-open-btn:hover {
      background: rgba(250, 204, 59, 0.14);
      border-color: #facc3b;
    }
    .save-btn {
      background: #facc3b;
      color: #12152e;
      border: 1px solid #d4a311;
      box-shadow: 0 1px 3px rgba(0,0,0,0.2);
    }
    .save-btn:hover { background: #ffe270; }
    .save-btn:disabled { opacity: 0.5; cursor: default; }
    .save-btn.saved {
      background: rgba(34, 197, 94, 0.16) !important;
      color: #4ade80 !important;
      border: 1px solid rgba(34, 197, 94, 0.38) !important;
      cursor: default !important;
      opacity: 1 !important;
      box-shadow: none !important;
    }
    .save-btn[hidden] { display: none !important; }

    /* Loading animation */
    @keyframes pulse {
      0%, 80%, 100% { opacity: 0.25; transform: scale(0.8); }
      40% { opacity: 1; transform: scale(1.1); }
    }
    .loading {
      display: inline-flex;
      gap: 4px;
      align-items: center;
      padding: 3px 0;
    }
    .dot {
      display: inline-block;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #ffd23f;
      animation: pulse 1.1s infinite;
    }
    .dot:nth-child(2) { animation-delay: 0.18s; }
    .dot:nth-child(3) { animation-delay: 0.36s; }

    /* Screen OCR Snipper Overlay */
    .ocr-overlay {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      z-index: 2147483646;
      cursor: crosshair;
      pointer-events: auto;
      user-select: none;
      background: rgba(11, 13, 30, 0.28);
    }
    .ocr-pill {
      position: fixed;
      top: 24px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 16px;
      border-radius: 999px;
      background: rgba(14, 16, 34, 0.95);
      border: 1px solid rgba(250, 204, 59, 0.4);
      color: #ffffff;
      font: 13px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
      box-shadow: 0 8px 24px rgba(0,0,0,0.6);
      pointer-events: auto;
      z-index: 2147483647;
      animation: fadeIn 0.15s ease-out;
    }
    .ocr-auto-snap-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #facc3b;
      color: #0b0d1e;
      font-weight: 700;
      font-size: 11px;
      padding: 3px 10px;
      border-radius: 999px;
      border: none;
      cursor: pointer;
      margin-left: 6px;
      transition: all 0.15s ease;
      user-select: none;
    }
    .ocr-auto-snap-btn:hover {
      background: #ffe375;
      transform: scale(1.04);
    }
    .ocr-pill-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #facc3b;
      color: #0b0d1e;
      font-weight: 700;
      font-size: 11px;
      padding: 2px 7px;
      border-radius: 999px;
    }
    .ocr-box {
      position: absolute;
      display: none;
      border: 2px solid #facc3b;
      background: rgba(250, 204, 59, 0.12);
      box-shadow: 0 0 0 99999px rgba(11, 13, 30, 0.45);
      border-radius: 4px;
      pointer-events: none;
      z-index: 2147483646;
    }
  </style>

  <!-- Small floating logo icon for click mode -->
  <div class="icon-btn" id="iconBtn" title="Translate with WordTap" aria-label="Translate with WordTap">
    <svg width="16" height="12" viewBox="0 0 30 22" aria-hidden="true">
      <rect x="0.5" y="0.5" width="29" height="21" rx="5" fill="#151833" stroke="#262a52"/>
      <rect x="6" y="8" width="18" height="3" rx="1.5" fill="#fff"/>
      <rect x="9" y="14" width="12" height="2.5" rx="1.25" fill="#ffd23f"/>
    </svg>
  </div>

  <!-- Translation Card: header / scrollable body / footer -->
  <div class="card" id="card" role="dialog" aria-label="WordTap Translation">
    <div class="card-top" title="Drag to move card">
      <div class="orig-wrap">
        <div class="word-line">
          <span class="orig" id="orig" title="Click to edit word"></span>
          <textarea rows="1" class="orig-input" id="origInput" style="display:none;"></textarea>
          <button class="edit-btn" id="editOrigBtn" title="Edit word" aria-label="Edit word">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
            </svg>
          </button>
          <button class="save-edit-btn" id="saveEditBtn" title="Apply change" style="display:none;" aria-label="Apply change">✓</button>
          <span class="pos-badge" id="posBadge"></span>
          <span class="vform-badge" id="vformBadge"></span>
          <button class="speak-btn" id="speakBtn" title="Pronounce in English" aria-label="Pronounce in English">
            <svg class="speaker-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
              <path class="wave wave-1" d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
              <path class="wave wave-2" d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
            </svg>
          </button>
        </div>
      </div>
      <button class="close-btn" id="closeBtn" title="Close (Esc)" aria-label="Close">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>

    <div class="card-body" id="cardBody">
      <div class="tr-row">
        <div class="tr" id="tr" title="Click to edit translation"></div>
        <textarea rows="1" class="tr-input" id="trInput" style="display:none;"></textarea>
        <button class="edit-btn" id="editTrBtn" title="Edit translation" aria-label="Edit translation">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
        <button class="save-edit-btn" id="saveTrBtn" title="Apply change" style="display:none;" aria-label="Apply change">✓</button>
      </div>
      <span class="status" id="status"></span>
      <div class="corr-row" id="corrRow"></div>
      <div class="alts-row" id="altsRow"></div>
    </div>

    <div class="card-footer">
      <button class="wt-open-btn" id="openDashBtn" title="Open in WordTap Dashboard to see more details" aria-label="Open in WordTap Dashboard">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
          <rect width="24" height="24" rx="6" fill="#facc3b"/>
          <path d="M5.5 7.5L8.5 16.5L12 10L15.5 16.5L18.5 7.5" stroke="#12152e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <span>WordTap ↗</span>
      </button>
      <button class="save-btn" id="saveBtn"><svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" style="vertical-align:-1px;margin-right:3px;"><polygon points="8 1.5 10.2 5.8 15 6.5 11.5 9.9 12.3 14.7 8 12.4 3.7 14.7 4.5 9.9 1 6.5 5.8 5.8 8 1.5"/></svg>Save</button>
    </div>
  </div>
  `;

  const iconBtn  = shadow.getElementById("iconBtn");
  const card     = shadow.getElementById("card");
  const origEl   = shadow.getElementById("orig");
  const origInput = shadow.getElementById("origInput");
  const editOrigBtn = shadow.getElementById("editOrigBtn");
  const saveEditBtn = shadow.getElementById("saveEditBtn");
  const speakBtn = shadow.getElementById("speakBtn");
  const trEl     = shadow.getElementById("tr");
  const trInput  = shadow.getElementById("trInput");
  const editTrBtn = shadow.getElementById("editTrBtn");
  const saveTrBtn = shadow.getElementById("saveTrBtn");
  const statusEl = shadow.getElementById("status");
  const saveBtn  = shadow.getElementById("saveBtn");
  const closeBtn = shadow.getElementById("closeBtn");
  const posBadge = shadow.getElementById("posBadge");
  const vformBadge = shadow.getElementById("vformBadge");
  const openDashBtn = shadow.getElementById("openDashBtn");
  const corrEl   = shadow.getElementById("corrRow");
  const altsEl   = shadow.getElementById("altsRow");

  openDashBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    safeSendMessage({ type: "open:dashboard", word: lastText || "" });
  });

  const IRREGULAR_VERB_FORMS = {
    be: "V1", am: "V1", is: "V1", are: "V1", was: "V2", were: "V2", been: "V3",
    beat: "V1 / V2", beaten: "V3",
    become: "V1 / V3", became: "V2",
    begin: "V1", began: "V2", begun: "V3",
    bite: "V1", bit: "V2", bitten: "V3",
    blow: "V1", blew: "V2", blown: "V3",
    break: "V1", broke: "V2", broken: "V3",
    bring: "V1", brought: "V2 / V3",
    build: "V1", built: "V2 / V3",
    burn: "V1", burnt: "V2 / V3",
    buy: "V1", bought: "V2 / V3",
    catch: "V1", caught: "V2 / V3",
    choose: "V1", chose: "V2", chosen: "V3",
    come: "V1 / V3", came: "V2",
    cost: "V1 / V2 / V3", cut: "V1 / V2 / V3",
    dig: "V1", dug: "V2 / V3",
    do: "V1", does: "V1", did: "V2", done: "V3",
    draw: "V1", drew: "V2", drawn: "V3",
    dream: "V1", dreamt: "V2 / V3",
    drink: "V1", drank: "V2", drunk: "V3",
    drive: "V1", drove: "V2", driven: "V3",
    eat: "V1", ate: "V2", eaten: "V3",
    fall: "V1", fell: "V2", fallen: "V3",
    feed: "V1", fed: "V2 / V3",
    feel: "V1", felt: "V2 / V3",
    fight: "V1", fought: "V2 / V3",
    find: "V1", found: "V2 / V3",
    fly: "V1", flew: "V2", flown: "V3",
    forget: "V1", forgot: "V2", forgotten: "V3",
    forgive: "V1", forgave: "V2", forgiven: "V3",
    freeze: "V1", froze: "V2", frozen: "V3",
    get: "V1", got: "V2 / V3", gotten: "V3",
    give: "V1", gave: "V2", given: "V3",
    go: "V1", goes: "V1", went: "V2", gone: "V3",
    grow: "V1", grew: "V2", grown: "V3",
    hang: "V1", hung: "V2 / V3",
    have: "V1", has: "V1", had: "V2 / V3",
    hear: "V1", heard: "V2 / V3",
    hide: "V1", hid: "V2", hidden: "V3",
    hit: "V1 / V2 / V3",
    hold: "V1", held: "V2 / V3",
    hurt: "V1 / V2 / V3",
    keep: "V1", kept: "V2 / V3",
    know: "V1", knew: "V2", known: "V3",
    lay: "V1", laid: "V2 / V3",
    lead: "V1", led: "V2 / V3",
    learn: "V1", learnt: "V2 / V3",
    leave: "V1", left: "V2 / V3",
    lend: "V1", lent: "V2 / V3",
    let: "V1 / V2 / V3",
    lie: "V1", lay: "V2", lain: "V3",
    light: "V1", lit: "V2 / V3",
    lose: "V1", lost: "V2 / V3",
    make: "V1", made: "V2 / V3",
    mean: "V1", meant: "V2 / V3",
    meet: "V1", met: "V2 / V3",
    pay: "V1", paid: "V2 / V3",
    prove: "V1", proved: "V2", proven: "V3",
    put: "V1 / V2 / V3",
    read: "V1 / V2 / V3",
    ride: "V1", rode: "V2", ridden: "V3",
    ring: "V1", rang: "V2", rung: "V3",
    rise: "V1", rose: "V2", risen: "V3",
    run: "V1 / V3", ran: "V2",
    say: "V1", said: "V2 / V3",
    see: "V1", saw: "V2", seen: "V3",
    sell: "V1", sold: "V2 / V3",
    send: "V1", sent: "V2 / V3",
    set: "V1 / V2 / V3",
    shake: "V1", shook: "V2", shaken: "V3",
    shine: "V1", shone: "V2 / V3",
    shoot: "V1", shot: "V2 / V3",
    show: "V1", showed: "V2", shown: "V3",
    shut: "V1 / V2 / V3",
    sing: "V1", sang: "V2", sung: "V3",
    sink: "V1", sank: "V2", sunk: "V3",
    sit: "V1", sat: "V2 / V3",
    sleep: "V1", slept: "V2 / V3",
    speak: "V1", spoke: "V2", spoken: "V3",
    spend: "V1", spent: "V2 / V3",
    stand: "V1", stood: "V2 / V3",
    steal: "V1", stole: "V2", stolen: "V3",
    stick: "V1", stuck: "V2 / V3",
    strike: "V1", struck: "V2 / V3",
    swear: "V1", swore: "V2", sworn: "V3",
    swim: "V1", swam: "V2", swum: "V3",
    take: "V1", took: "V2", taken: "V3",
    teach: "V1", taught: "V2 / V3",
    tear: "V1", tore: "V2", torn: "V3",
    tell: "V1", told: "V2 / V3",
    think: "V1", thought: "V2 / V3",
    throw: "V1", threw: "V2", thrown: "V3",
    understand: "V1", understood: "V2 / V3",
    wake: "V1", woke: "V2", woken: "V3",
    wear: "V1", wore: "V2", worn: "V3",
    win: "V1", won: "V2 / V3",
    write: "V1", wrote: "V2", written: "V3",
  };

  function updateVerbFormBadge(word, pos) {
    const p = (pos || "").toLowerCase();
    if (!["verb", "past", "present", "past_participle", "continuous"].includes(p)) {
      vformBadge.textContent = "";
      vformBadge.style.display = "none";
      return;
    }
    const w = (word || "").trim().toLowerCase();
    if (!w || w.includes(" ")) {
      vformBadge.textContent = "";
      vformBadge.style.display = "none";
      return;
    }
    let tag = IRREGULAR_VERB_FORMS[w];
    if (!tag) {
      if (p === "past") tag = "V2";
      else if (p === "past_participle") tag = "V3";
      else if (p === "continuous" || (w.length > 4 && w.endsWith("ing"))) tag = "V-ing";
      else if (w.length > 3 && w.endsWith("ed")) tag = "V2 / V3";
      else tag = "V1";
    }
    vformBadge.textContent = tag;
    vformBadge.title = "Verb form: V1 (Base/Present) · V2 (Past) · V3 (Past Participle)";
    vformBadge.style.display = "inline-flex";
  }

  const POS_LABELS = {
    noun: "noun · اسم",
    verb: "verb · فعل",
    adjective: "adj · صفة",
    adverb: "adv · ظرف",
    pronoun: "pron · ضمير",
    preposition: "prep · حرف جر",
    conjunction: "conj · حرف عطف",
    interjection: "interj · تعجب",
    phrase: "phrase · عبارة",
    idiom: "idiom · مصطلح",
    past: "past · ماضي",
    present: "present · مضارع",
    past_participle: "past part. · تصريف ثالث",
    continuous: "continuous · مستمر",
  };

  let tipToken = 0;
  let lastEntry = null;
  let ocrSaveAttempt = 0;
  let lastText = "";
  let pendingTranslation = null;
  let debounceTimer = null;

  function mount() {
    const parent = document.fullscreenElement || document.body || document.documentElement;
    if (parent) {
      parent.appendChild(host);
    }
  }

  function hideAll() {
    ++tipToken; // Invalidate pending translation/OCR callbacks.
    clearTimeout(debounceTimer);
    iconBtn.style.display = "none";
    card.style.display    = "none";
    speakBtn.classList.remove("speaking");
    origInput.style.display = "none";
    saveEditBtn.style.display = "none";
    origEl.style.display = "";
    editOrigBtn.style.display = "";
    trInput.style.display = "none";
    saveTrBtn.style.display = "none";
    trEl.style.display = "";
    editTrBtn.style.display = "";
    lastEntry = null;
    lastText = "";
    pendingTranslation = null;
  }

  function setStatus(text, warn) {
    statusEl.textContent = text;
    statusEl.dataset.warn = String(Boolean(warn));
    statusEl.style.display = text ? "block" : "none";
  }

  const LANG_VOICES = {
    de: "de-DE",
    en: "en-US",
    fr: "fr-FR",
    es: "es-ES",
    it: "it-IT",
    pt: "pt-PT",
    tr: "tr-TR",
    ru: "ru-RU",
    ar: "ar-SA",
    ja: "ja-JP",
    ko: "ko-KR",
    zh: "zh-CN"
  };

  let lastSrcLang = "en";

  // ── Dynamic Text-to-Speech with Remote Audio Fallback ──────────────────────
  const FEMALE_VOICE_RE = /(\bfemale\b|\bwoman\b|google\s*us\s*english|\b(zira|samantha|katja|victoria|karen|fiona|tessa|helena|hedda|aria|jenny|michelle|emily|olivia|emma|ava|sophia|amira|salma|zeina|fatima|nour|mariam|hazel|charlotte|libby|sonia|hoda|amany|laila|layla|noora|sana|hala|hanan|rana|tala|rama|muna)\b)/i;
  const MALE_VOICE_RE = /(\bmale\b|\bman\b|\b(david|george|alex|fred|stefan|daniel|oliver|tarik|shakir|mark|richard|thomas|paul|martin|hans|maged|mehdi|omar|hassan|ali|khalid|naayf|pablo|jorge|alain|guy|james|brian|ryan|tony|hamed|basil|davis)\b)/i;

  function detectVoiceGender(voice) {
    const raw = (voice.name || "") + " " + (voice.voiceURI || "");
    const isFemale = FEMALE_VOICE_RE.test(raw);
    const isMale = MALE_VOICE_RE.test(raw);
    if (isFemale && !isMale) return "female";
    if (isMale && !isFemale) return "male";
    return "unknown";
  }

  function voiceMatchesLang(voice, prefix) {
    const lang = (voice.lang || "").toLowerCase().replace("_", "-");
    return lang === prefix || lang.startsWith(prefix + "-");
  }

  function voiceQualityScore(voice) {
    const name = (voice.name || "").toLowerCase();
    let score = 0;
    // Local voices start instantly and never depend on the network. Remote
    // voices often fail to load, leaving Chrome on its default (often female)
    // voice or silent even when "Man" is selected.
    if (voice.localService) score += 10;
    if (name.includes("natural") || name.includes("neural") || name.includes("premium")) score += 3;
    if (name.includes("google")) score += 2;
    if (name.includes("microsoft")) score += 1;
    return score;
  }

  // Mirrors web/src/lib/speech.ts: an explicit lock wins unless it contradicts
  // the chosen gender; exact gender matches are preferred and ties break
  // deterministically so the speaker never changes between plays.
  function pickConsistentVoice(voices, prefix, gender, voiceURI) {
    const langVoices = voices.filter((v) => voiceMatchesLang(v, prefix));
    if (voiceURI) {
      const locked = voices.find((v) => v.voiceURI === voiceURI && voiceMatchesLang(v, prefix));
      if (locked) {
        const lockedGender = detectVoiceGender(locked);
        const compatible = !gender || gender === "auto" || lockedGender === "unknown" || lockedGender === gender;
        if (compatible) return locked;
      }
    }
    if (langVoices.length === 0) return undefined;
    const rank = (voice) => {
      if (!gender || gender === "auto") return 0;
      const detected = detectVoiceGender(voice);
      if (detected === gender) return 0;
      if (detected === "unknown") return 1;
      return 2;
    };
    return langVoices.slice().sort((a, b) => {
      const genderDiff = rank(a) - rank(b);
      if (genderDiff !== 0) return genderDiff;
      const qualityDiff = voiceQualityScore(b) - voiceQualityScore(a);
      if (qualityDiff !== 0) return qualityDiff;
      return (a.name || "").localeCompare(b.name || "");
    })[0];
  }

  function shapeSpeech(prefs) {
    let rate = typeof prefs.rate === "number" && prefs.rate > 0 ? prefs.rate : 0.92;
    let pitch = 1;
    const tone = prefs.tone || "soft";
    if (tone === "soft") {
      rate = Math.max(0.75, rate * 0.92);
      pitch = pitch * 0.97;
    } else if (tone === "deep") {
      pitch = pitch * 0.82;
    } else if (tone === "energetic") {
      rate = rate * 1.08;
      pitch = pitch * 1.1;
    }
    const gender = prefs.gender || "male";
    if (gender === "male") pitch = Math.max(0.65, pitch * 0.88);
    else if (gender === "female") pitch = Math.min(1.35, pitch * 1.12);
    return { rate, pitch };
  }

  function readVoices() {
    try {
      return window.speechSynthesis.getVoices() || [];
    } catch (_) {
      return [];
    }
  }

  // Warm up Chrome/Edge voice list early so voices are ready before first click.
  readVoices();

  // Chrome/Edge often return an empty or partial (local-only) voice list on the
  // first call and fire "voiceschanged" just after. Waiting briefly for the
  // preferred gender prevents flipping between a local male voice and a remote female voice.
  function withBestVoice(text, code, prefs, onEnd, onFallback) {
    const synth = window.speechSynthesis;
    const desiredGender = prefs.gender || "male";
    const hasPreferredVoice = (voices) => {
      if (!voices.some((v) => voiceMatchesLang(v, code))) return false;
      if (!desiredGender || desiredGender === "auto") return true;
      if (prefs.voiceURI && voices.some((v) => v.voiceURI === prefs.voiceURI && voiceMatchesLang(v, code))) return true;
      return voices.some((v) => voiceMatchesLang(v, code) && detectVoiceGender(v) === desiredGender);
    };

    let settled = false;
    const begin = (voices) => {
      if (settled) return;
      settled = true;
      if (!voices.some((v) => voiceMatchesLang(v, code))) {
        onFallback();
        return;
      }
      const voice = pickConsistentVoice(voices, code, desiredGender, prefs.voiceURI || "");
      if (!voice) {
        onFallback();
        return;
      }
      const shaped = shapeSpeech(prefs);
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = LANG_VOICES[code] || "en-US";
      utterance.rate = shaped.rate;
      utterance.pitch = shaped.pitch;
      utterance.voice = voice;
      utterance.onend = onEnd;
      utterance.onerror = (e) => {
        if (e && (e.error === "interrupted" || e.error === "canceled")) {
          onEnd();
          return;
        }
        onFallback();
      };
      try {
        if (synth.speaking || synth.pending) {
          synth.cancel();
          // Chrome can silently drop speak() issued in the same tick as cancel().
          setTimeout(() => {
            try {
              synth.resume();
              synth.speak(utterance);
            } catch (_) {
              onFallback();
            }
          }, 90);
        } else {
          synth.resume();
          synth.speak(utterance);
        }
      } catch (_) {
        onFallback();
      }
    };

    const immediate = readVoices();
    if (hasPreferredVoice(immediate)) {
      begin(immediate);
      return;
    }

    let timer;
    const finish = () => {
      if (settled) return;
      if (timer) clearTimeout(timer);
      try {
        synth.removeEventListener?.("voiceschanged", onChange);
      } catch (_) {}
      begin(readVoices());
    };
    const onChange = () => {
      if (hasPreferredVoice(readVoices())) finish();
    };
    try {
      synth.addEventListener?.("voiceschanged", onChange);
    } catch (_) {}
    const hasAnyLang = immediate.some((v) => voiceMatchesLang(v, code));
    timer = setTimeout(finish, hasAnyLang ? 600 : 1500);
  }

  function speechPrefsFromSettings() {
    return {
      rate: typeof settings.speechRate === "number" ? settings.speechRate : 0.92,
      gender: settings.voiceGender || "male",
      tone: settings.voiceTone || "soft",
      voiceURI: settings.voiceURI || "",
    };
  }

  function playRemoteTts(text, code) {
    safeSendMessage({ type: "tts:speak", text, lang: code }, (res) => {
      if (!res || !res.ok || !res.dataUrl) {
        speakBtn.classList.remove("speaking");
        return;
      }
      try {
        const audio = new Audio(res.dataUrl);
        audio.onended = () => speakBtn.classList.remove("speaking");
        audio.onerror = () => speakBtn.classList.remove("speaking");
        audio.play().catch(() => speakBtn.classList.remove("speaking"));
      } catch (_) {
        speakBtn.classList.remove("speaking");
      }
    });
  }

    function speakWord(text, lang) {
    if (!text) return;
    const clean = text.replace(/<[^>]+>/g, "").trim();
    if (!clean) return;
    const code = (/[\u0600-\u06FF]/.test(clean) ? "ar" : (lang && lang !== "auto" ? lang : lastSrcLang || "en")).toLowerCase().slice(0, 2);
    speakBtn.classList.add("speaking");

    if (!("speechSynthesis" in window)) {
      playRemoteTts(clean, code);
      return;
    }

    withBestVoice(
      clean,
      code,
      speechPrefsFromSettings(),
      () => speakBtn.classList.remove("speaking"),
      () => playRemoteTts(clean, code)
    );
  }

  speakBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (lastText) {
      speakWord(lastText, lastSrcLang);
    }
  });

  // ── Position Floating Icon: Sits cleanly at top-right of selection without blocking text ──
  function positionIcon(rect) {
    iconBtn.style.display = "flex";
    const padding = 8;
    let left = rect.right + 6;
    let top = rect.top - 12;

    if (left + 32 > window.innerWidth - padding) {
      left = Math.max(padding, rect.left - 34);
    }
    if (top < padding) {
      top = rect.bottom + 6;
    }
    iconBtn.style.left = Math.round(left) + "px";
    iconBtn.style.top  = Math.round(top)  + "px";
  }

  // ── Position Translation Card: Places cleanly below selection so other tools & reading are not blocked ──
  // A selection counts as "long" (sentence / paragraph) when it has several words or
  // is lengthy, or when its translation is. Long mode switches the card to a wrapped,
  // multi-line layout so nothing overlaps.
  function updateLongMode(source, translated) {
    const s = (source || "").trim();
    const t = (translated || "").trim();
    const words = s ? s.split(/\s+/).length : 0;
    const isLong = words >= 3 || s.length > 28 || t.length > 36 || /\s\S+\s\S+/.test(t);
    card.classList.toggle("is-long", isLong);
  }

  function positionCard(rect) {
    mount();
    currentCardRect = rect;
    const padding = 12;
    // Cap the card to the visible viewport; the body scrolls, header + footer stay put.
    card.style.maxHeight = Math.max(160, Math.min(480, window.innerHeight - padding * 2)) + "px";
    card.style.display = "flex";
    const r = card.getBoundingClientRect();

    // Horizontal: center on selection, keep within viewport margins
    let left = rect.left + rect.width / 2 - r.width / 2;
    if (left < padding) left = padding;
    if (left + r.width > window.innerWidth - padding) {
      left = window.innerWidth - padding - r.width;
    }

    // Vertical: Prefer cleanly BELOW selection (avoids colliding with extensions like Google Dictionary)
    let top = rect.bottom + 8;

    // If not enough room below, place above selection
    if (top + r.height > window.innerHeight - padding) {
      top = rect.top - r.height - 8;
    }
    // Clamp inside window
    if (top < padding) top = padding;
    if (top + r.height > window.innerHeight - padding) {
      top = Math.max(padding, window.innerHeight - padding - r.height);
    }

    card.style.left = Math.round(left) + "px";
    card.style.top  = Math.round(top)  + "px";
  }

  // ── Make Card Draggable so User can Slide it Anywhere ──────────────────────
  let currentCardRect = null;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let cardInitialLeft = 0;
  let cardInitialTop = 0;

  const cardTop = shadow.querySelector(".card-top");
  if (cardTop) {
    function onDragMouseMove(e) {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      card.style.left = Math.round(cardInitialLeft + dx) + "px";
      card.style.top  = Math.round(cardInitialTop + dy)  + "px";
    }

    function onDragMouseUp() {
      if (isDragging) {
        isDragging = false;
        cardTop.style.cursor = "grab";
      }
      window.removeEventListener("mousemove", onDragMouseMove);
      window.removeEventListener("mouseup", onDragMouseUp);
    }

    cardTop.addEventListener("mousedown", (e) => {
      // Anything the user can click, type in or select text inside must not start a
      // drag: `preventDefault()` here is what killed text selection in the editor.
      if (e.target.closest("button, a, input, textarea, select, .orig, [contenteditable='true']")) return;
      isDragging = true;
      cardTop.style.cursor = "grabbing";
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      cardInitialLeft = parseInt(card.style.left, 10) || 0;
      cardInitialTop = parseInt(card.style.top, 10) || 0;
      window.addEventListener("mousemove", onDragMouseMove);
      window.addEventListener("mouseup", onDragMouseUp);
      e.preventDefault();
    });
  }

  // Keep the card on-screen whenever its content changes size (edit mode, wrapped
  // chips, status line…). Skipped while the user is dragging it.
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(() => {
      if (isDragging || card.style.display === "none") return;
      const pad = 12;
      const r = card.getBoundingClientRect();
      let top = parseInt(card.style.top, 10) || 0;
      let left = parseInt(card.style.left, 10) || 0;
      if (top + r.height > window.innerHeight - pad) top = window.innerHeight - pad - r.height;
      if (left + r.width > window.innerWidth - pad) left = window.innerWidth - pad - r.width;
      card.style.top = Math.max(pad, Math.round(top)) + "px";
      card.style.left = Math.max(pad, Math.round(left)) + "px";
    }).observe(card);
  }

  function setSaveBtnState(saved) {
    if (saved) {
      saveBtn.classList.add("saved");
      saveBtn.disabled = true;
      saveBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><polyline points="20 6 9 17 4 12"/></svg>Saved`;
      saveBtn.style.background = "rgba(34, 197, 94, 0.16)";
      saveBtn.style.color = "#4ade80";
      saveBtn.style.borderColor = "rgba(34, 197, 94, 0.38)";
      saveBtn.style.cursor = "default";
      saveBtn.title = "Already saved in your words";
    } else {
      saveBtn.classList.remove("saved");
      saveBtn.disabled = false;
      saveBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" style="vertical-align:-1px;margin-right:3px;"><polygon points="8 1.5 10.2 5.8 15 6.5 11.5 9.9 12.3 14.7 8 12.4 3.7 14.7 4.5 9.9 1 6.5 5.8 5.8 8 1.5"/></svg>Save`;
      saveBtn.style.background = "#facc3b";
      saveBtn.style.color = "#12152e";
      saveBtn.style.borderColor = "#d4a311";
      saveBtn.style.cursor = "pointer";
      saveBtn.title = "Save to My Words";
    }
  }

  function showLoadingCard(rect, text) {
    mount();
    currentCardRect = rect;
    origEl.classList.remove("ocr-result");
    origInput.style.display = "none";
    saveEditBtn.style.display = "none";
    origEl.style.display = "";
    editOrigBtn.style.display = "";
    trInput.style.display = "none";
    saveTrBtn.style.display = "none";
    trEl.style.display = "";
    editTrBtn.style.display = "";
    // Show the full selection (CSS clamps it to a few lines); cap only absurd lengths.
    origEl.textContent = text.length > 400 ? text.slice(0, 397) + "…" : text;
    origEl.title = text;
    updateLongMode(text, "");
    posBadge.style.display = "none";
    corrEl.style.display = "none";
    corrEl.innerHTML = "";
    altsEl.style.display = "none";
    altsEl.innerHTML = "";
    trEl.innerHTML = `<span class="loading"><span class="dot"></span><span class="dot"></span><span class="dot"></span></span>`;
    setStatus("", false);
    saveBtn.hidden   = true;
    setSaveBtnState(false);
    positionCard(rect);
  }

  function renderTranslationExtras(rect, extras = {}) {
    corrEl.innerHTML = "";
    if (extras.correction && extras.correction.toLowerCase() !== lastText.trim().toLowerCase()) {
      corrEl.style.display = "flex";
      const icon = document.createElement("span");
      icon.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
      const label = document.createElement("span");
      label.textContent = "Did you mean:";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "corr-link";
      btn.textContent = extras.correction;
      btn.title = `Switch to correct word: "${extras.correction}"`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        triggerTranslation(rect, extras.correction, "");
      });
      corrEl.append(icon, label, btn);
    } else {
      corrEl.style.display = "none";
    }

    altsEl.innerHTML = "";
    const alts = Array.isArray(extras.alternatives) ? extras.alternatives : [];
    if (alts.length > 0) {
      altsEl.style.display = "flex";
      for (const alt of alts) {
        if (!alt || alt === trEl.textContent) continue;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "alt-chip";
        chip.textContent = alt;
        chip.title = "Use this translation";
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          trEl.textContent = alt;
          if (lastEntry) {
            lastEntry.translation = alt;
            if (lastEntry.ocr || saveBtn.hidden || saveBtn.classList.contains("saved")) {
              if (lastEntry.ocr) { ++ocrSaveAttempt; setStatus("", false); }
              setSaveBtnState(false);
              saveBtn.hidden = false;
            }
          }
        });
        altsEl.appendChild(chip);
      }
      if (!altsEl.children.length) altsEl.style.display = "none";
    } else {
      altsEl.style.display = "none";
    }
  }

  function finaliseCard(rect, translated, rtl, entry, extras = {}) {
    trEl.textContent = translated;
    trEl.dir = rtl ? "rtl" : "ltr";
    altsEl.dir = trEl.dir;                    // chips flow from the same side as the translation
    updateLongMode(entry && entry.text, translated);
    lastEntry = entry;
    if (typeof extras.correction !== "string") extras.correction = null;
    renderTranslationExtras(rect, extras);

    // Always record to translation history
    safeSendMessage({ type: "history:add", entry });

    const willSave =
      settings.translateSaveMode === "auto" ||
      (settings.saveWords === true &&
        settings.translateSaveMode !== "manual" &&
        settings.translateSaveMode !== "subtitles_only");

    // OCR can match a stale cache entry or the same text in another language.
    // Always let the background worker persist the actual source/target pair.
    if (entry.ocr) {
      saveBtn.hidden = false;
      setSaveBtnState(false);
      if (willSave) saveOcrEntry(entry);
      positionCard(rect);
      return;
    }

    const alreadySaved = isWordSaved(entry.text);

    if (willSave) {
      if (alreadySaved) {
        saveBtn.hidden = true;
        setStatus("✓ In your words", false);
      } else {
        saveBtn.hidden = true;
        setStatus("Saving…", false);
        doSave(entry);
      }
    } else {
      saveBtn.hidden = false;
      setSaveBtnState(alreadySaved);
      setStatus("", false);

      // Also verify asynchronously with background DB in case local storage is syncing
      safeSendMessage({ type: "word:is-saved", text: entry.text }, (res) => {
        if (!isContextValid() || !lastEntry || lastEntry.text !== entry.text) return;
        if (res && res.saved) {
          savedWordsSet.add(normWord(entry.text));
          if (!willSave) {
            setSaveBtnState(true);
          } else {
            setStatus("✓ In your words", false);
          }
        }
      });
    }

    positionCard(rect);
  }

  function saveOcrEntry(entry) {
    const token = tipToken;
    const translation = entry.translation;
    const attempt = ++ocrSaveAttempt;
    saveBtn.hidden = false;
    setSaveBtnState(false);
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving…";
    setStatus("Saving…", false);
    const finish = saved => {
      if (token !== tipToken || entry !== lastEntry || attempt !== ocrSaveAttempt ||
          translation !== entry.translation) return;
      clearTimeout(timer);
      if (saved?.ok && saved.cloud === "synced") {
        savedWordsSet.add(normWord(entry.text));
        setSaveBtnState(true);
        setStatus(SAVE_NOTES.synced.text, false);
      } else {
        setSaveBtnState(false);
        saveBtn.textContent = "Retry";
        const message = saved?.ok && saved.cloud === "queued" ? "Saved on this device · Cloud sync pending"
          : saved?.ok && saved.cloud === "local" ? "Saved on this device only"
          : saved?.error || "Save not confirmed · Retry or reload this page";
        setStatus(message, true);
        saveBtn.title = message;
      }
    };
    const timer = setTimeout(() => finish(null), 15000);
    safeSendMessage({ type: "ocr:save", entry }, finish);
  }

  function doSave(entry) {
    if (!isContextValid()) return;
    const currentToken = tipToken;
    safeSendMessage({ type: "save", entry }, (saved) => {
      if (!isContextValid() || currentToken !== tipToken) return;
      if (!saved || !saved.ok || saved.cloud === "signed-out") {
        const msg = (saved && saved.error) || "Failed to save · Please sign in";
        setStatus(msg, true);
        return;
      }
      savedWordsSet.add(normWord(entry.text));
      const note = SAVE_NOTES[saved.cloud] || SAVE_NOTES.synced;
      setStatus(note.text, note.warn);
      saveBtn.hidden = true;
    });
  }

  const GERMAN_PATTERN = /\b(ich|du|er|sie|es|wir|ihr|der|die|das|den|dem|des|ein|eine|einer|einem|einen|eines|nicht|ist|sind|war|waren|wird|werden|und|oder|aber|denn|doch|weil|dass|wenn|wie|auch|noch|nach|bei|von|mit|zu|im|am|an|auf|für|über|unter|vor|sehr|hier|da|dort|jetzt|immer|nie|etwas|alles|nichts|man|sich|haben|hat|hatte|hatten)\b|[äöüßÄÖÜ]/i;
  const ENGLISH_PATTERN = /\b(the|is|are|was|were|have|has|had|with|this|that|these|those|they|their|them|from|what|when|where|which|who|will|would|could|should|about|into|more|some|there|then|than|out|up|down|only|other|time|people|your|you)\b/i;

  function detectContextLanguage(text, context) {
    const pageLang = (document.documentElement.lang || "").toLowerCase().slice(0, 2);
    if (pageLang === "de" || pageLang === "en") return pageLang;

    const sample = (context || text || "");
    const deMatch = (sample.match(GERMAN_PATTERN) || []).length;
    const enMatch = (sample.match(ENGLISH_PATTERN) || []).length;
    if (deMatch > enMatch && deMatch >= 1) return "de";
    if (enMatch > deMatch && enMatch >= 1) return "en";
    return pageLang || "auto";
  }

  function triggerTranslation(rect, text, context = "") {
    if (!isContextValid()) return;
    lastText = text;
    const target = settings.targetLang;
    const token = ++tipToken;
    showLoadingCard(rect, text);

    const detectedSrc = detectContextLanguage(text, context);

    const selectedPage = selectionSourceUrl();
    safeSendMessage({ type: "translate", text, target, srcLang: detectedSrc, context }, (res) => {
      if (!isContextValid() || token !== tipToken) return;
      if (!res || !res.ok) {
        trEl.textContent = "Translation failed";
        saveBtn.hidden   = true;
        positionCard(rect);
        return;
      }

      lastSrcLang = res.src || (detectedSrc !== "auto" ? detectedSrc : "en");
      speakBtn.title = `Listen pronunciation (${lastSrcLang.toUpperCase()})`;

      if (res.pos) {
        posBadge.textContent = POS_LABELS[res.pos.toLowerCase()] || res.pos;
        posBadge.style.display = "inline-flex";
        updateVerbFormBadge(text, res.pos);
      } else {
        posBadge.style.display = "none";
        vformBadge.textContent = "";
        vformBadge.style.display = "none";
      }

      let surrounding = "";
      try {
        const sel = window.getSelection();
        if (sel && sel.anchorNode) {
          const parentText = sel.anchorNode.textContent || "";
          if (parentText.length > text.length && parentText.length < 200) {
            surrounding = parentText.trim();
          }
        }
      } catch (_) {}

      const isViewer = Boolean(window.__WORDTAP_PDF_SOURCE__?.isPdf);
      const pdfSource = window.__WORDTAP_PDF_SOURCE__;

      const titleContext =
        isViewer
          ? (pdfSource.title || document.title)
          : surrounding && surrounding.length > text.length
          ? `"${surrounding}" — ${document.title}`
          : document.title;

      const entry = {
        text,
        translation: res.text,
        lang: target,
        src: res.src,
        page: isViewer ? (pdfSource.url || "") : selectedPage,
        title: titleContext,
        sentence: surrounding,
        source: isViewer ? "pdf" : "selection",
      };
      finaliseCard(rect, res.text, RTL_LANGS.includes(target), entry, {
        alternatives: res.alternatives,
        correction: res.correction,
      });
    });
  }

  // ── Event Handlers ────────────────────────────────────────────────────────
  saveBtn.addEventListener("click", () => {
    if (!lastEntry || saveBtn.disabled || saveBtn.classList.contains("saved")) return;
    if (lastEntry.ocr) return saveOcrEntry(lastEntry);
    saveBtn.disabled = true;
    saveBtn.innerHTML = `Saving…`;
    setStatus("Saving…", false);
    safeSendMessage({ type: "save", entry: lastEntry }, (saved) => {
      if (!isContextValid()) return;
      if (!saved || !saved.ok || saved.cloud === "signed-out") {
        const msg = (saved && saved.error) || "Failed to save · Please sign in";
        setStatus(msg, true);
        setSaveBtnState(false);
        saveBtn.innerHTML = `Failed to save`;
        setTimeout(() => {
          if (!saveBtn.classList.contains("saved")) {
            setSaveBtnState(false);
          }
        }, 2500);
        return;
      }
      const note = SAVE_NOTES[saved.cloud] || SAVE_NOTES.synced;
      setStatus(note.text, note.warn);
      setSaveBtnState(true);
      savedWordsSet.add(normWord(lastEntry.text));
    });
  });

  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    hideAll();
  });

  // ── Inline Edit Handlers: Edit Word or Translation on Click / Pencil ─────
  function enterOrigEdit() {
    origEl.style.display = "none";
    editOrigBtn.style.display = "none";
    posBadge.style.display = "none";
    origInput.style.display = "inline-block";
    saveEditBtn.style.display = "inline-flex";
    origInput.value = lastText || origEl.textContent || "";
    origInput.focus();
    const origLen = origInput.value.length;
    origInput.setSelectionRange(origLen, origLen);
  }

  function exitOrigEdit(apply) {
    const newText = origInput.value.trim();
    origInput.style.display = "none";
    saveEditBtn.style.display = "none";
    origEl.style.display = "";
    editOrigBtn.style.display = "";
    if (posBadge.textContent && posBadge.textContent.trim()) {
      posBadge.style.display = "inline-flex";
    }

    if (apply && newText && newText !== lastText) {
      const rect = currentCardRect || card.getBoundingClientRect();
      triggerTranslation(rect, newText, lastEntry?.sentence || "");
    }
  }

  origEl.addEventListener("click", (e) => {
    e.stopPropagation();
    enterOrigEdit();
  });
  editOrigBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    enterOrigEdit();
  });
  saveEditBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    exitOrigEdit(true);
  });
  origInput.addEventListener("click", (e) => e.stopPropagation());
  origInput.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      exitOrigEdit(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      exitOrigEdit(false);
    }
  });

  function enterTrEdit() {
    trEl.style.display = "none";
    editTrBtn.style.display = "none";
    trInput.style.display = "inline-block";
    saveTrBtn.style.display = "inline-flex";
    trInput.value = trEl.textContent || "";
    trInput.dir = trEl.dir || "rtl";
    trInput.focus();
    const trLen = trInput.value.length;
    trInput.setSelectionRange(trLen, trLen);
  }

  function exitTrEdit(apply) {
    const newTr = trInput.value.trim();
    trInput.style.display = "none";
    saveTrBtn.style.display = "none";
    trEl.style.display = "";
    editTrBtn.style.display = "";

    if (apply && newTr && newTr !== trEl.textContent && lastEntry) {
      trEl.textContent = newTr;
      lastEntry.translation = newTr;
      safeSendMessage({ type: "history:add", entry: lastEntry });
      if (lastEntry.ocr) return saveOcrEntry(lastEntry);
      setStatus("Saving…", false);
      safeSendMessage({ type: "save", entry: lastEntry }, (saved) => {
        if (!isContextValid()) return;
        if (saved && saved.ok && saved.cloud !== "signed-out") {
          savedWordsSet.add(normWord(lastEntry.text));
          const note = SAVE_NOTES[saved.cloud] || SAVE_NOTES.synced;
          setStatus(note.text, note.warn);
          setSaveBtnState(true);
        } else {
          const msg = (saved && saved.error) || "Failed to save · Please sign in";
          setStatus(msg, true);
          setSaveBtnState(false);
        }
      });
    }
  }

  trEl.addEventListener("click", (e) => {
    e.stopPropagation();
    enterTrEdit();
  });
  editTrBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    enterTrEdit();
  });
  saveTrBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    exitTrEdit(true);
  });
  trInput.addEventListener("click", (e) => e.stopPropagation());
  trInput.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      exitTrEdit(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      exitTrEdit(false);
    }
  });

  iconBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    iconBtn.style.display = "none";
    if (!pendingTranslation) return;
    const { rect, text, context } = pendingTranslation;
    triggerTranslation(rect, text, context);
  });

  function isIgnoredElement(target) {
    if (!target || typeof target.closest !== "function") return false;
    return !!(
      target.closest("input, textarea, [contenteditable='true'], [contenteditable='']") ||
      target.closest(SUBTITLE_SELECTOR)
    );
  }

  function handleSelection(e) {
    if (!isContextValid()) return;
    if (!settings.enabled) return;

    let mode = settings.selectionMode || "immediate";
    if (mode === "off") return;

    // Alt key mode: only trigger if user is holding Alt / Option
    if (mode === "alt" && !(e && (e.altKey || e.metaKey))) {
      return;
    }

    if (e && e.composedPath && e.composedPath().includes(host)) return;
    if (e && isIgnoredElement(e.target)) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;

    let rawSelected = sel.toString();
    // Fix PDF.js and web selection quirks:
    // 1. Join hyphenated line breaks: "trans-\nlation" -> "translation"
    rawSelected = rawSelected.replace(/(\p{L}+)-\s*[\r\n]+\s*(\p{L}+)/gu, "$1$2");
    // 2. Collapse line breaks and multiple whitespace into clean single spaces
    const text = rawSelected.replace(/\s+/g, " ").trim();
    if (!text || text.length === 0) return;
    if (text === lastText && (card.style.display === "flex" || iconBtn.style.display === "flex")) {
      return;
    }

    let rect = null;
    try {
      const range = sel.getRangeAt(0);
      const r = range.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        rect = r;
      }
    } catch (_) {}

    if (!rect) {
      const x = e ? e.clientX : window.innerWidth / 2;
      const y = e ? e.clientY : window.innerHeight / 2;
      rect = { left: x - 10, right: x + 10, top: y - 10, bottom: y + 10, width: 20, height: 20 };
    }

    let context = "";
    try {
      const container = sel.anchorNode?.parentElement;
      context = container?.innerText?.slice(0, 300) || "";
    } catch (_) {}

    mount();

    if (mode === "icon") {
      pendingTranslation = { rect, text, context };
      card.style.display = "none";
      positionIcon(rect);
    } else {
      pendingTranslation = null;
      iconBtn.style.display = "none";
      triggerTranslation(rect, text, context);
    }
  }

  // ── Mouse & Pointer Tracking for Precise Positioning ──────────────────────
  let lastPointerPos = { x: Math.round(window.innerWidth / 2), y: 120 };
  function updatePointerPos(e) {
    if (e && typeof e.clientX === "number" && typeof e.clientY === "number") {
      lastPointerPos.x = e.clientX;
      lastPointerPos.y = e.clientY;
    }
  }
  window.addEventListener("mousemove", updatePointerPos, { passive: true, capture: true });
  window.addEventListener("pointerdown", updatePointerPos, { passive: true, capture: true });
  window.addEventListener("contextmenu", updatePointerPos, { passive: true, capture: true });

  // ── PDF Detection & Embedded Viewer Selection Bridge ─────────────────────
  function isPdfDocument() {
    // If inside WordTap Reader page, it is real DOM text, not an embedded PDF plugin!
    if (typeof window !== "undefined" && (window.__WORDTAP_PDF_SOURCE__ || (window.location && window.location.href.includes("pdf_viewer/viewer.html")))) {
      return false;
    }
    try {
      if (document.contentType === "application/pdf") return true;
      if (document.querySelector('embed[type="application/pdf"]') || document.querySelector("embed#plugin")) return true;
      const path = (window.location.pathname || "").toLowerCase();
      if (path.endsWith(".pdf") || path.includes(".pdf?")) return true;
      const href = (window.location.href || "").toLowerCase();
      return href.includes(".pdf") || href.includes("application/pdf");
    } catch (_) {
      return false;
    }
  }

  let lastPdfSelection = "";
  function requestPdfSelection() {
    if (!isPdfDocument()) return;
    try {
      const embed =
        document.querySelector('embed[type="application/pdf"]') ||
        document.querySelector("embed#plugin") ||
        document.querySelector("embed");
      if (embed && typeof embed.postMessage === "function") {
        embed.postMessage({ type: "getSelectedText" }, "*");
      }
    } catch (_) {}
  }

  function handlePdfSelectedText(text) {
    const raw = typeof text === "string" ? text.trim() : "";
    if (raw && raw.length > 0 && raw !== lastPdfSelection && raw !== lastText) {
      lastPdfSelection = raw;
      const rect = {
        left: Math.max(16, lastPointerPos.x - 70),
        right: Math.min(window.innerWidth - 16, lastPointerPos.x + 70),
        top: Math.max(16, lastPointerPos.y - 12),
        bottom: Math.min(window.innerHeight - 16, lastPointerPos.y + 16),
        width: 140,
        height: 28,
      };
      const mode = settings.selectionMode || "immediate";
      if (mode === "off") return;
      mount();
      if (mode === "icon") {
        pendingTranslation = { rect, text: raw, context: "" };
        card.style.display = "none";
        positionIcon(rect);
      } else {
        pendingTranslation = null;
        iconBtn.style.display = "none";
        triggerTranslation(rect, raw, "");
      }
    } else if (!raw && lastPdfSelection) {
      lastPdfSelection = "";
    }
  }

  window.addEventListener("message", (e) => {
    if (e.data && e.data.type === "getSelectedTextReply") {
      handlePdfSelectedText(e.data.selectedText);
    }
  });

  if (isPdfDocument()) {
    const pdfIntervalId = setInterval(() => {
      if (!isPdfDocument()) { clearInterval(pdfIntervalId); return; }
      requestPdfSelection();
    }, 500);
    window.addEventListener("focus", requestPdfSelection, { passive: true });
    window.addEventListener(
      "keyup",
      (e) => {
        if (e.key === "Shift" || e.key.startsWith("Arrow") || e.ctrlKey || e.metaKey) {
          setTimeout(requestPdfSelection, 60);
        }
      },
      { passive: true },
    );
  }

  document.addEventListener("mouseup", (e) => {
    updatePointerPos(e);
    if (isPdfDocument()) {
      setTimeout(requestPdfSelection, 60);
    }
    if (e.composedPath().includes(host)) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      handleSelection(e);
    }, 150);
  });

  document.addEventListener("dblclick", (e) => {
    updatePointerPos(e);
    if (e.composedPath().includes(host)) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      handleSelection(e);
    }, 40);
  });

  document.addEventListener("mousedown", (e) => {
    if (typeof activeOcrOverlay !== "undefined" && activeOcrOverlay) return;
    if (!e.composedPath().includes(host)) {
      hideAll();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideAll();
    } else if (e.altKey && (e.key === "s" || e.key === "S")) {
      e.preventDefault();
      startOcrSnip();
    }
  });

  // Automatically tuck away floating icon when scrolling chat messages or page
  window.addEventListener(
    "scroll",
    () => {
      if (iconBtn.style.display === "flex") {
        hideAll();
      }
    },
    { passive: true },
  );

  document.addEventListener("selectionchange", () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      if (iconBtn.style.display === "flex") {
        hideAll();
      }
    }
  });

  // ── Screen OCR Snipping & Translation ─────────────────────────────────────
  let activeOcrOverlay = null;

  // Prefer rendered characters to guessing them from pixels. If the selection
  // includes an image or we cannot verify visibility, use the screenshot.
  function readSnippedText(rect) {
    if (!document.body || window.__WORDTAP_PDF_SOURCE__?.isPdf) return "";
    const intersects = r => r.width > 0 && r.height > 0 &&
      r.right > rect.left && r.left < rect.right && r.bottom > rect.top && r.top < rect.bottom;
    const range = document.createRange();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        if (node === host || node.matches("script,style,noscript,template")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const deadline = performance.now() + 120;
    let text = "", previous = null, count = 0;
    for (let node; (node = walker.nextNode());) {
      if (++count > 30000 || performance.now() > deadline) return "";
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.matches("img,video,canvas,iframe,input,textarea,svg") && intersects(node.getBoundingClientRect())) return "";
        continue;
      }
      if (!node.data.trim()) continue;
      range.selectNodeContents(node);
      if (!intersects(range.getBoundingClientRect())) continue;
      const el = node.parentElement;
      const style = getComputedStyle(el);
      if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      if (parseFloat(style.fontSize) < 3 || style.filter !== "none" || style.opacity === "0") return "";
      if (style.visibility !== "visible" || style.webkitTextSecurity !== "none" ||
          style.webkitTextFillColor === "rgba(0, 0, 0, 0)" || style.textTransform !== "none" ||
          el.closest("select,button[aria-hidden=true]")) return "";
      if (node.length > 12000) return "";
      let offset = 0;
      for (const char of node.data) {
        if (performance.now() > deadline) return "";
        range.setStart(node, offset);
        offset += char.length;
        range.setEnd(node, offset);
        const box = range.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        if (!box.width || !box.height || x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) continue;
        if (document.elementFromPoint(x, y) !== el) return "";
        if (previous && (box.top >= previous.bottom || box.bottom <= previous.top ||
            (previous.el !== el && Math.max(box.left - previous.right, previous.left - box.right) > 2))) text += " ";
        text += char;
        previous = { top: box.top, bottom: box.bottom, left: box.left, right: box.right, el };
        if (text.length > 4000) return "";
      }
    }
    return text.replace(/\s+/g, " ").trim();
  }

  function cropForRecognition(img, rect, viewport) {
    const sx = img.naturalWidth / viewport.width, sy = img.naturalHeight / viewport.height;
    const x = Math.max(0, Math.floor(rect.left * sx)), y = Math.max(0, Math.floor(rect.top * sy));
    const w = Math.min(img.naturalWidth, Math.ceil(rect.right * sx)) - x;
    const h = Math.min(img.naturalHeight, Math.ceil(rect.bottom * sy)) - y;
    if (w <= 0 || h <= 0) throw new Error("Empty crop");
    return prepareOcrImage(w, h, (ctx, width, height) => {
      ctx.drawImage(img, x, y, w, h, 12, 12, width, height);
    });
  }

  // Reader pages are already decoded by PDF.js. Map CSS pixels to each page's
  // backing store independently, including fractional zoom and page gaps.
  function cropPdfSelection(rect) {
    const pieces = [];
    for (const canvas of document.querySelectorAll("#viewer .page .canvasWrapper > canvas")) {
      const box = canvas.getBoundingClientRect();
      if (!canvas.width || !canvas.height || !box.width || !box.height) continue;
      const left = Math.max(rect.left, box.left), top = Math.max(rect.top, box.top);
      const w = Math.min(rect.right, box.right) - left;
      const h = Math.min(rect.bottom, box.bottom) - top;
      if (w <= 0 || h <= 0) continue;
      const sx = canvas.width / box.width, sy = canvas.height / box.height;
      pieces.push({ canvas, x: (left - box.left) * sx, y: (top - box.top) * sy,
        sw: w * sx, sh: h * sy, dx: left - rect.left, dy: top - rect.top, w, h });
    }
    if (!pieces.length) return null;
    return prepareOcrImage(rect.width, rect.height, (ctx, width, height) => {
      const sx = width / rect.width, sy = height / rect.height;
      for (const p of pieces) {
        ctx.drawImage(p.canvas, p.x, p.y, p.sw, p.sh,
          12 + p.dx * sx, 12 + p.dy * sy, p.w * sx, p.h * sy);
      }
    });
  }

  function prepareOcrImage(w, h, draw) {
    const scale = Math.min(3, 3200 / Math.max(w, h), Math.sqrt(2400000 / (w * h)));
    const width = Math.ceil(w * scale), height = Math.ceil(h * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width + 24;
    canvas.height = height + 24;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    draw(ctx, width, height);
    const pixels = ctx.getImageData(12, 12, width, height);
    const data = pixels.data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = (54 * data[i] + 183 * data[i + 1] + 19 * data[i + 2]) / 256;
      sum += data[i];
    }
    const invert = sum < width * height * 128;
    for (let i = 0; i < data.length; i += 4) {
      const gray = invert ? 255 - data[i] : data[i];
      data[i] = data[i + 1] = data[i + 2] = (gray - 128) * 1.25 + 128;
    }
    ctx.putImageData(pixels, 12, 12);
    const png = canvas.toDataURL("image/png");
    return png.length <= 4200000 ? png : canvas.toDataURL("image/jpeg", 0.94);
  }

  function executeCropAndOcr(rect, resumeVideos = () => {}) {
    hideAll();
    const token = tipToken;
    const isCurrent = () => isContextValid() && token === tipToken;
    const capturedPage = selectionSourceUrl();
    const sourceLang = detectContextLanguage("", "");
    const targetLang = settings.targetLang;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    function finishOcr(ocrRes) {
      if (!isCurrent()) return;
      if (!ocrRes || !ocrRes.ok || !ocrRes.text) {
        trEl.textContent =
          ocrRes && ocrRes.error
            ? ocrRes.error
            : "No text found in selected area";
        saveBtn.hidden = true;
        positionCard(rect);
        return;
      }

      const cleanText = ocrRes.text.trim();
      origEl.textContent = cleanText;
      origEl.title = cleanText;
      origEl.classList.add("ocr-result");
      lastText = cleanText;
      lastSrcLang = ocrRes.src || "en";
      speakBtn.title = `Listen pronunciation (${lastSrcLang.toUpperCase()})`;

      if (ocrRes.pos) {
        posBadge.textContent = POS_LABELS[ocrRes.pos.toLowerCase()] || ocrRes.pos;
        posBadge.style.display = "inline-flex";
        updateVerbFormBadge(cleanText, ocrRes.pos);
      } else {
        posBadge.style.display = "none";
        vformBadge.textContent = "";
        vformBadge.style.display = "none";
      }

      const isViewer = Boolean(window.__WORDTAP_PDF_SOURCE__?.isPdf);
      const pdfSource = window.__WORDTAP_PDF_SOURCE__;

      const entry = {
        ocr: true,
        text: cleanText,
        translation: ocrRes.translation,
        lang: targetLang,
        src: ocrRes.src || "en",
        page: isViewer ? (pdfSource.url || "") : capturedPage,
        title: isViewer ? (pdfSource.title || `[OCR] ${document.title}`) : `[OCR] ${document.title}`,
        sentence: cleanText,
        source: isViewer ? "pdf" : "selection",
      };

      finaliseCard(
        rect,
        ocrRes.translation,
        RTL_LANGS.includes(targetLang),
        entry,
        {
          alternatives: ocrRes.alternatives,
          correction: ocrRes.correction,
        },
      );
    }

    if (window.__WORDTAP_PDF_SOURCE__?.isPdf) {
      resumeVideos();
      showLoadingCard(rect, "Scanning text...");
      try {
        const image = cropPdfSelection(rect);
        if (!image) {
          finishOcr({ error: "Select an area on a loaded PDF page." });
          return;
        }
        safeSendMessage({ type: "ocr:process", image, target: targetLang, srcLang: sourceLang }, finishOcr);
      } catch (_) {
        finishOcr({ error: "Could not read the PDF page. Wait for it to load and try again." });
      }
      return;
    }

    let exact = "";
    try { exact = readSnippedText(rect); } catch (_) { /* use screenshot */ }
    if (exact) {
      resumeVideos();
      showLoadingCard(rect, exact);
      safeSendMessage({ type: "translate", text: exact, target: targetLang, srcLang: "auto" }, result => {
        finishOcr(result && { ...result, translation: result.translation || result.text, text: exact });
      });
      return;
    }

    // Capture the page before showing any WordTap UI. Wait for the hidden
    // popup and removed selection overlay to be painted by the browser.
    setTimeout(() => {
      if (!isCurrent()) { resumeVideos(); return; }
      safeSendMessage({ type: "ocr:capture-screen" }, (capRes) => {
        resumeVideos();
        if (!isCurrent()) return;
        showLoadingCard(rect, "Scanning text...");
        if (!capRes || !capRes.ok || !capRes.dataUrl) {
          trEl.textContent = capRes?.error || "Screen capture failed";
          saveBtn.hidden = true;
          positionCard(rect);
          return;
        }

        const img = new Image();
        img.onload = () => {
          if (!isCurrent()) return;
          try {
            const croppedDataUrl = cropForRecognition(img, rect, viewport);
            safeSendMessage(
              {
                type: "ocr:process",
                image: croppedDataUrl,
                target: targetLang,
                srcLang: sourceLang,
              },
              finishOcr,
            );
          } catch (err) {
            trEl.textContent = "OCR processing error";
            saveBtn.hidden = true;
            positionCard(rect);
          }
        };

        img.onerror = () => {
          if (!isCurrent()) return;
          trEl.textContent = "Failed to load screenshot image";
          saveBtn.hidden = true;
          positionCard(rect);
        };

        img.src = capRes.dataUrl;
      });
    }, 100);
  }

  function startOcrSnip() {
    if (activeOcrOverlay) return;
    mount();
    hideAll();

    // Auto-pause playing videos on the page so subtitles don't vanish while capturing
    const playingVideos = Array.from(document.querySelectorAll("video")).filter((v) => !v.paused);
    playingVideos.forEach((v) => {
      try { v.pause(); } catch (_) {}
    });

    // Detect if a video player is currently visible on the screen
    const visibleVideo = Array.from(document.querySelectorAll("video")).find((v) => {
      const r = v.getBoundingClientRect();
      return r.width > 240 && r.height > 140 && r.top < window.innerHeight && r.bottom > 0;
    });

    // Ensure host spans the full viewport to direct interactions to the snipper overlay
    host.style.width = "100vw";
    host.style.height = "100vh";

    const overlay = document.createElement("div");
    overlay.className = "ocr-overlay";

    const pill = document.createElement("div");
    pill.className = "ocr-pill";
    pill.innerHTML = `
      <span class="ocr-pill-badge">OCR</span>
      <span>Drag a box over text or subtitles to translate</span>
      ${
        visibleVideo
          ? '<button type="button" class="ocr-auto-snap-btn" id="ocrSnapSubBtn" title="Auto-detect and capture subtitle area of video"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>Snap Subtitles</button>'
          : ""
      }
      <span style="opacity:0.65;font-size:11px;margin-left:4px;">(Esc to cancel)</span>
    `;

    const snapBtn = pill.querySelector("#ocrSnapSubBtn");
    if (snapBtn && visibleVideo) {
      snapBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const vRect = visibleVideo.getBoundingClientRect();
        const rect = {
          left: Math.max(0, Math.round(vRect.left + vRect.width * 0.08)),
          top: Math.max(0, Math.round(vRect.top + vRect.height * 0.72)),
          width: Math.round(vRect.width * 0.84),
          height: Math.round(vRect.height * 0.25),
        };
        rect.right = rect.left + rect.width;
        rect.bottom = rect.top + rect.height;
        cleanup(false);
        executeCropAndOcr(rect, resumeVideos);
      });
    }

    const box = document.createElement("div");
    box.className = "ocr-box";

    overlay.appendChild(pill);
    overlay.appendChild(box);
    shadow.appendChild(overlay);
    activeOcrOverlay = overlay;

    let isSelecting = false;
    let startX = 0;
    let startY = 0;
    // Pointer and Range coordinates are viewport pixels. CSS zoom and
    // transformed ancestors can give the overlay a different origin and scale.
    function drawSelection(x, y) {
      const bounds = overlay.getBoundingClientRect();
      const scaleX = bounds.width / overlay.offsetWidth || 1;
      const scaleY = bounds.height / overlay.offsetHeight || 1;
      box.style.left = (Math.min(startX, x) - bounds.left) / scaleX + "px";
      box.style.top = (Math.min(startY, y) - bounds.top) / scaleY + "px";
      box.style.width = Math.abs(x - startX) / scaleX + "px";
      box.style.height = Math.abs(y - startY) / scaleY + "px";
    }

    function resumeVideos() {
      playingVideos.forEach((v) => {
        try { v.play().catch(() => {}); } catch (_) {}
      });
    }

    function cleanup(resume = true) {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("mousemove", onMouseMove, true);
      window.removeEventListener("mouseup", onMouseUp, true);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (activeOcrOverlay === overlay) activeOcrOverlay = null;
      host.style.width = "0";
      host.style.height = "0";

      if (resume) resumeVideos();
    }

    function onKeyDown(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cleanup();
      }
    }

    function onMouseDown(e) {
      // Ignore clicks on buttons inside the pill
      if (e.composedPath && e.composedPath().some((el) => el.classList && el.classList.contains("ocr-auto-snap-btn"))) {
        return;
      }
      if (e.button !== 0) {
        cleanup();
        return;
      }
      isSelecting = true;
      startX = e.clientX;
      startY = e.clientY;
      box.style.display = "block";
      drawSelection(startX, startY);
      e.preventDefault();
      e.stopPropagation();
    }

    function onMouseMove(e) {
      if (isSelecting) drawSelection(e.clientX, e.clientY);
    }

    function onMouseUp(e) {
      if (snapBtn && e.composedPath().includes(snapBtn)) return;
      if (!isSelecting) {
        cleanup();
        return;
      }
      isSelecting = false;
      drawSelection(e.clientX, e.clientY);
      // Read the painted rectangle before removing the overlay. Both the
      // DOM text path and the screenshot fallback use these exact edges.
      const rect = box.getBoundingClientRect();
      const tooSmall = rect.width < 10 || rect.height < 10;
      cleanup(tooSmall);
      if (tooSmall) return;
      executeCropAndOcr(rect, resumeVideos);
    }

    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("mousemove", onMouseMove, true);
    window.addEventListener("mouseup", onMouseUp, true);
    window.addEventListener("keydown", onKeyDown, true);
  }

  // Listen for OCR or right-click translate messages from background script or popup
  if (isContextValid() && chrome.runtime && chrome.runtime.onMessage) {
    try {
      chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (msg && msg.type === "ocr:start-snip") {
          startOcrSnip();
          if (sendResponse) sendResponse({ ok: true });
          return true;
        }
        if (msg && msg.type === "wordtap:translate-context" && msg.text) {
          let rect = {
            left: Math.max(16, lastPointerPos.x - 70),
            right: Math.min(window.innerWidth - 16, lastPointerPos.x + 70),
            top: Math.max(16, lastPointerPos.y - 12),
            bottom: Math.min(window.innerHeight - 16, lastPointerPos.y + 16),
            width: 140,
            height: 28,
          };
          try {
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
              const r = sel.getRangeAt(0).getBoundingClientRect();
              if (r && (r.width > 0 || r.height > 0)) rect = r;
            }
          } catch (_) {}
          mount();
          triggerTranslation(rect, msg.text, "");
          if (sendResponse) sendResponse({ ok: true });
          return true;
        }
        if (msg && msg.type === "wordtap:check-pdf-selection") {
          requestPdfSelection();
          if (sendResponse) sendResponse({ ok: true });
          return true;
        }
      });
    } catch (_) {}
  }
})();
