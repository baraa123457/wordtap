(() => {
  // Containers that hold subtitles on supported streaming & learning platforms.
  // Uses broad, resilient class matching and ARIA attributes to prevent breaks from platform DOM restructuring.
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
    '[data-testid*="caption" i]',
    '[data-testid*="subtitle" i]',
    '[class*="rc-Video"] [class*="caption" i]',
    ".rc-Phrase",
    // TED
    ".Transcript__cue",
    '[class*="Transcript__cue"]',
    // Generic video players: Video.js, JWPlayer, Shaka Player, Bitmovin, HTML5
    ".vjs-text-track-display",
    ".vjs-text-track-cue",
    ".vjs-text-track-cue > div",
    '[class*="vjs-text-track"]',
    ".wordtap-native-cue",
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

  // Player controls (play/pause, subtitles menu, volume, settings, fullscreen…)
  // often carry aria-label="Subtitles"/"Captions", so they also match
  // SUBTITLE_SELECTOR above. WordTap must never treat them as caption cues or
  // swallow their clicks — otherwise Netflix's subtitle menu never opens.
  const PLAYER_CONTROL_SELECTOR = [
    "button",
    "a[href]",
    "input",
    "select",
    "textarea",
    "summary",
    '[role="button"]',
    '[role="link"]',
    '[role="menuitem"]',
    '[role="menu"]',
    '[role="tab"]',
    '[role="slider"]',
    '[role="switch"]',
    "[aria-haspopup]",
    '[data-uia*="control"]',
    ".player-controls",
    // YouTube controls are sometimes plain divs with the ytp-button class,
    // not real <button> elements. Their aria-label also contains
    // "captions"/"subtitles", so cover the whole control bar explicitly.
    '[class*="ytp-button"]',
    ".ytp-subtitles-button",
    ".ytp-settings-button",
    ".ytp-chrome-bottom",
    ".ytp-chrome-controls",
    ".ytp-chrome-top",
    ".ytp-right-controls",
    ".ytp-left-controls",
    '[class*="vjs-control"]',
    '[class*="player-controls"]',
    '[class*="control-bar"]',
    '[class*="controls-bar"]',
  ].join(",");

  function isPlayerControl(el) {
    if (!el || typeof el.closest !== "function") return false;
    return !!el.closest(PLAYER_CONTROL_SELECTOR);
  }

  const WORD_CHAR = /[\p{L}\p{M}\p{N}'’-]/u;
  const RTL_LANGS = ["ar", "fa", "ur", "he"];

  // What the tooltip says about where a saved word went.
  const SAVE_NOTES = {
    synced: { text: "✓ Saved to your WordTap account", warn: false },
    queued: { text: "✓ Saved · will sync when online", warn: true },
    "signed-out": { text: "Failed to save · Please sign in to WordTap", warn: true },
    local: { text: "Failed to save · Please sign in to WordTap", warn: true },
  };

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
    } catch (_) { callback?.(null); }
  }

  // ---------- Settings ----------
  const settings = {
    enabled: true, // master switch
    translationProvider: "google",
    subtitlePreload: "smart",
    saveWords: false, // keep every translated word
    translateSaveMode: "manual",
    targetLang: "ar",
    subFontSize: 0,
    speechRate: 0.92,
    voiceGender: "male",
    voiceTone: "soft",
    voiceURI: "",
  };

  let preloadReady = false;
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

  // Storage listener for cross-tab sync from extension storage

  if (isContextValid() && chrome.storage && chrome.storage.sync) {
    try {
      chrome.storage.sync.get(settings, (v) => {
        Object.assign(settings, v);
        preloadReady = !chrome.runtime.lastError;
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "sync") {
          for (const k in changes) settings[k] = changes[k].newValue;
          if (!settings.enabled) hideTip();
        } else if (area === "local" && (changes.words || changes.deleted)) {
          updateSavedWordsFromStorage();
        }
      });
    } catch (_) {}
  }

  // ---------- Tooltip (Shadow DOM so page CSS can't break it) ----------
  const host = document.createElement("div");
  host.style.cssText = "all:initial;position:fixed;z-index:2147483647;top:0;left:0;";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      .tip{position:fixed;display:none;flex-direction:column;gap:6px;box-sizing:border-box;width:max-content;min-width:min(210px, calc(100vw - 16px));max-width:min(368px, calc(100vw - 16px));overflow:auto;padding:10px 13px;
        background:rgba(14, 16, 34, 0.95);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);color:#ffffff;direction:ltr;
        border-radius:16px;font:13px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Text","Readex Pro",system-ui,sans-serif;
        box-shadow:0 16px 40px rgba(0,0,0,.6), 0 2px 6px rgba(0,0,0,.3);border:1px solid rgba(255,255,255,0.14);pointer-events:auto;user-select:text;
        animation:tipFadeIn 0.12s ease-out}
      @keyframes tipFadeIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}
      .tip > *{flex-shrink:0}
      .orig-line{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;padding-right:28px}
      .orig{color:#ffffff;font-size:15px;font-weight:700;line-height:1.35;word-break:break-word;cursor:pointer;border-bottom:1px dashed transparent;padding-bottom:0;transition:border-color .15s}
      .orig:hover{border-bottom-color:rgba(250,204,59,0.6)}
      .orig-input{background:rgba(14,16,34,0.95);border:1px solid #facc3b;border-radius:5px;color:#ffffff;font-size:13px;font-weight:600;padding:2px 6px;outline:none;width:130px}
      .edit-btn{background:none;border:none;color:#959cc2;cursor:pointer;padding:3px;border-radius:6px;display:inline-flex;align-items:center;transition:all .15s}
      .edit-btn:hover{color:#facc3b;background:rgba(250,204,59,0.16)}
      .save-edit-btn{background:#facc3b;color:#12152e;border:none;border-radius:4px;padding:1px 6px;font-size:10.5px;font-weight:700;cursor:pointer;transition:background .12s}
      .save-edit-btn:hover{background:#ffe270}
      .pos-badge{display:none;align-items:center;gap:3px;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(250,204,59,.16);color:#ffd23f;border:1px solid rgba(250,204,59,.4);white-space:nowrap;text-transform:lowercase;unicode-bidi:isolate}
      .vform-badge{display:none;align-items:center;gap:2px;font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(96,165,250,.18);color:#93c5fd;border:1px solid rgba(96,165,250,.4);white-space:nowrap;letter-spacing:.2px}
      .wt-footer{display:flex;gap:8px;margin-top:4px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.1)}
      .wt-open-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;flex:1 1 0;min-width:0;height:36px;padding:0 10px;background:rgba(255,255,255,0.04);color:#ffffff;border:1px solid rgba(255,255,255,0.18);border-radius:10px;font:700 13px/1 inherit;cursor:pointer;white-space:nowrap;transition:background .12s,border-color .12s,color .12s}
      .wt-open-btn:hover{background:rgba(250,204,59,0.14);border-color:#facc3b}
      .wt-open-btn svg{width:14px;height:14px}
      .spk-btn{background:none;border:none;color:#facc3b;cursor:pointer;padding:3px;border-radius:6px;display:inline-flex;align-items:center;transition:color .15s,transform .1s,background-color .15s}
      .spk-btn:hover{color:#ffe270;background:rgba(250,204,59,0.16);transform:scale(1.1)}
      .spk-btn.speaking{color:#facc3b;background:rgba(250,204,59,0.18)}
      .tr-line{display:flex;align-items:flex-start;gap:6px;min-width:0}
      .tr-line .edit-tr-btn{order:-1;margin-top:5px}
      .tr{flex:1 1 auto;min-width:0;font-size:21px;font-weight:700;color:#ffffff;word-break:break-word;font-family:"Readex Pro",-apple-system,BlinkMacSystemFont,system-ui,sans-serif;line-height:1.4;cursor:pointer;border-bottom:1px dashed transparent;transition:border-color .15s;white-space:pre-wrap}
      .tr:hover{border-bottom-color:rgba(250,204,59,0.4)}
      .tr[dir=rtl]{text-align:right}
      .tr[dir=ltr]{text-align:left}
      .tr-input{background:rgba(14,16,34,0.95);border:1px solid #facc3b;border-radius:5px;color:#ffffff;font-size:15px;font-weight:700;font-family:"Readex Pro",system-ui,sans-serif;padding:2px 6px;outline:none;width:125px}
      .corr-row{display:none;flex-wrap:wrap;align-items:center;gap:4px 6px;font-size:11.5px;color:#cbd5e1;background:rgba(250,204,59,0.12);border:1px solid rgba(250,204,59,0.3);padding:4px 9px;border-radius:8px}
      .corr-link{background:none;border:none;padding:0;color:#ffd23f;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer}
      .corr-link:hover{color:#ffffff}
      .alts-row{display:none;flex-wrap:wrap;gap:6px}
      .alts-row[dir=rtl]{direction:rtl}
      .alt-chip{max-width:100%;border:1px solid rgba(255,255,255,0.16);background:rgba(255,255,255,0.06);color:#d1d5f0;border-radius:14px;padding:4px 12px;font-size:12.5px;line-height:1.35;font-family:inherit;cursor:pointer;transition:all .12s ease;outline:none;user-select:none;unicode-bidi:plaintext}
      .alt-chip:hover{border-color:#facc3b;color:#ffffff;background:rgba(250,204,59,0.15)}
      .alt-chip.active{border-color:#facc3b;background:#facc3b;color:#12152e;font-weight:700}
      .saved{display:none;font-size:11px;font-weight:600;color:#4ade80;overflow-wrap:anywhere}
      .saved[data-warn="true"]{color:#fbbf24}
      .save-btn{display:none;align-items:center;justify-content:center;gap:4px;flex:1 1 0;min-width:0;height:36px;padding:0 10px;background:#facc3b;color:#12152e;border:1px solid #d4a311;border-radius:10px;font:700 13px/1 inherit;cursor:pointer;white-space:nowrap;transition:background .12s}
      .save-btn:hover{background:#ffe270}
      .save-btn.saved{background:rgba(34,197,94,.16);color:#4ade80;border:1px solid rgba(34,197,94,.38);cursor:default}
      .x{position:absolute;top:8px;right:8px;width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;color:#959cc2;border-radius:6px;background:none;border:none;padding:0;line-height:1;transition:all .15s ease}
      .x:hover{color:#ffffff;background:rgba(239,68,68,0.35)}
    </style>
    <div class="tip">
      <button type="button" class="x" title="Close" aria-label="Close">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
          <path d="M6 6l12 12M18 6L6 18"></path>
        </svg>
      </button>
      <div class="orig-line">
        <div class="orig" title="Click to edit word"></div>
        <input type="text" class="orig-input" style="display:none;" />
        <button class="edit-btn edit-orig-btn" title="Edit word" aria-label="Edit word">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
        <button class="save-edit-btn save-orig-btn" title="Apply change" style="display:none;">✓</button>
        <span class="pos-badge"></span>
        <span class="vform-badge"></span>
        <button class="spk-btn" title="Pronounce in English" aria-label="Listen">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
          </svg>
        </button>
      </div>
      <div class="tr-line">
        <div class="tr" title="Click to edit translation"></div>
        <input type="text" class="tr-input" style="display:none;" />
        <button class="edit-btn edit-tr-btn" title="Edit translation" aria-label="Edit translation">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
        <button class="save-edit-btn save-tr-btn" title="Apply change" style="display:none;">✓</button>
      </div>
      <div class="corr-row"></div>
      <div class="alts-row"></div>
      <div class="saved"></div>
      <div class="wt-footer">
        <button class="wt-open-btn" title="Open in WordTap Dashboard to see more details" aria-label="Open in WordTap Dashboard">
          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5.5 7.5L8.5 16.5L12 10L15.5 16.5L18.5 7.5"/>
          </svg>
          <span>WordTap</span>
          <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M7 17L17 7"/><path d="M7 7h10v10"/>
          </svg>
        </button>
        <button class="save-btn" title="Save word to My Words">+ Save to My Words</button>
      </div>
    </div>`;
  const tip = shadow.querySelector(".tip");
  const origEl = shadow.querySelector(".orig");
  const origInput = shadow.querySelector(".orig-input");
  const editOrigBtn = shadow.querySelector(".edit-orig-btn");
  const saveOrigBtn = shadow.querySelector(".save-orig-btn");
  const posEl = shadow.querySelector(".pos-badge");
  const vformEl = shadow.querySelector(".vform-badge");
  const wtOpenBtn = shadow.querySelector(".wt-open-btn");
  const spkBtn = shadow.querySelector(".spk-btn");
  const trEl = shadow.querySelector(".tr");
  const trInput = shadow.querySelector(".tr-input");
  const editTrBtn = shadow.querySelector(".edit-tr-btn");
  const saveTrBtn = shadow.querySelector(".save-tr-btn");
  const corrEl = shadow.querySelector(".corr-row");
  const altsEl = shadow.querySelector(".alts-row");
  const saveBtn = shadow.querySelector(".save-btn");
  const savedEl = shadow.querySelector(".saved");
  const closeTipBtn = shadow.querySelector(".x");
  const closeTip = (e) => {
    e.stopPropagation();
    hideTip(true);
  };
  // pointerdown makes closing reliable even when the player consumes the click.
  closeTipBtn.addEventListener("pointerdown", closeTip);
  closeTipBtn.addEventListener("click", closeTip);
  function openSubtitleDashboard(e) {
    if (e.button !== 0 || !e.composedPath().includes(wtOpenBtn)) return;
    e.preventDefault();
    e.stopPropagation();
    // Handle the press before the player can consume the click or the
    // translation can resize the card. Keyboard activation has no pointerdown.
    if (e.type === "click" && e.detail > 0) return;
    const word = currentOrigText.trim();
    const token = tipToken;
    if (!isContextValid()) {
      setNote("Reload this page to reconnect WordTap.", true);
      return;
    }
    safeSendMessage({ type: "open:dashboard", word }, response => {
      if (token === tipToken && !response?.ok) {
        setNote("Could not open WordTap. Reload the page and try again.", true);
      }
    });
  }
  window.addEventListener("pointerdown", openSubtitleDashboard, true);
  window.addEventListener("click", openSubtitleDashboard, true);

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

  let currentOrigText = "";
  let currentSrcLang = "en";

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
        spkBtn.classList.remove("speaking");
        return;
      }
      try {
        const audio = new Audio(res.dataUrl);
        audio.onended = () => spkBtn.classList.remove("speaking");
        audio.onerror = () => spkBtn.classList.remove("speaking");
        audio.play().catch(() => spkBtn.classList.remove("speaking"));
      } catch (_) {
        spkBtn.classList.remove("speaking");
      }
    });
  }

    spkBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!currentOrigText) return;
    const code = (/[\u0600-\u06FF]/.test(currentOrigText) ? "ar" : (currentSrcLang && currentSrcLang !== "auto" ? currentSrcLang : "en")).toLowerCase().slice(0, 2);
    spkBtn.classList.add("speaking");

    if (!("speechSynthesis" in window)) {
      playRemoteTts(currentOrigText, code);
      return;
    }

    withBestVoice(
      currentOrigText,
      code,
      speechPrefsFromSettings(),
      () => spkBtn.classList.remove("speaking"),
      () => playRemoteTts(currentOrigText, code)
    );
  });

  function mount() {
    // In fullscreen only the fullscreen element's subtree is visible.
    const parent = document.fullscreenElement || document.documentElement;
    if (host.parentNode !== parent) parent.appendChild(host);
  }
  document.addEventListener("fullscreenchange", () => host.isConnected && mount());

  let hideTimer = null;
  let pendingPreview = null;
  let tipToken = 0; // lets late replies know the tooltip has moved on
  let tipHoverWired = false;
  const MIN_READING_MS = 1000;
  let tipCaption = null;

  function captionStillVisible() {
    if (!tipCaption?.line) return false;
    const matches = el => el?.isConnected && el.getClientRects().length &&
      (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) &&
      (lineAtTarget(el) + " ").startsWith(tipCaption.line + " ");
    if (matches(tipCaption.element)) return true;
    // Some players replace caption nodes while extending the same sentence.
    const replacement = Array.from(document.querySelectorAll(SUBTITLE_SELECTOR)).find(matches);
    if (!replacement) return false;
    tipCaption.element = replacement;
    return true;
  }

  function scheduleTipClose() {
    clearTimeout(hideTimer);
    const held = () => tip.style.display !== "flex" || tip.dataset.hovered ||
      tip.dataset.editing || trEl.textContent === "…" || isVideoPaused();
    if (held()) return;
    function checkCaption() {
      if (held()) return;
      if (captionStillVisible()) hideTimer = setTimeout(checkCaption, 100);
      else hideTip();
    }
    hideTimer = setTimeout(checkCaption, MIN_READING_MS);
  }

  function findActiveVideo() {
    const videos = Array.from(document.querySelectorAll("video"));
    if (videos.length === 0) return null;
    if (videos.length === 1) return videos[0];
    return (
      videos.find((v) => !v.paused && v.readyState > 1) ||
      videos.find((v) => v.clientHeight > 100 && v.clientWidth > 100) ||
      videos[0]
    );
  }

  function isVideoPaused() {
    const v = findActiveVideo();
    return v ? v.paused : false;
  }

  function hideTip(force = false) {
    if (tip.dataset.editing && !force) return;
    // Invalidate any in-flight translation reply. Without this, clicking the
    // X while a translation is still loading hides the card, then the reply
    // arrives and re-opens it — which feels like the X does nothing.
    tipToken++;
    tipCaption = null;
    pendingPreview = null;
    clearTimeout(hideTimer);
    origInput.style.display = "none";
    saveOrigBtn.style.display = "none";
    origEl.style.display = "";
    editOrigBtn.style.display = "";
    trInput.style.display = "none";
    saveTrBtn.style.display = "none";
    trEl.style.display = "";
    editTrBtn.style.display = "";
    cancelAnimationFrame(placementFrame);
    tip.style.display = "none";
    delete tip.dataset.hovered;
    delete tip.dataset.editing;
  }

  // Freeze auto-close when video pauses; schedule close when video resumes
  document.addEventListener(
    "pause",
    (e) => {
      if (e.target && e.target.tagName === "VIDEO") {
        clearTimeout(hideTimer);
      }
    },
    true
  );

  document.addEventListener(
    "play",
    (e) => {
      if (e.target && e.target.tagName === "VIDEO") {
        scheduleTipClose();
      }
    },
    true
  );

  let currentPendingEntry = null;

  // ── Inline Edit Handlers: Edit Word or Translation on Click / Pencil ─────
  function enterOrigEdit() {
    tip.dataset.editing = "1";
    clearTimeout(hideTimer);
    origEl.style.display = "none";
    editOrigBtn.style.display = "none";
    posEl.style.display = "none";
    vformEl.style.display = "none";
    origInput.style.display = "inline-block";
    saveOrigBtn.style.display = "inline-flex";
    origInput.value = currentOrigText || origEl.textContent || "";
    origInput.focus();
    const origLen = origInput.value.length;
    origInput.setSelectionRange(origLen, origLen);
  }

  function exitOrigEdit(apply) {
    delete tip.dataset.editing;
    const newText = origInput.value.trim();
    origInput.style.display = "none";
    saveOrigBtn.style.display = "none";
    origEl.style.display = "";
    editOrigBtn.style.display = "";
    if (posEl.textContent && posEl.textContent.trim()) {
      posEl.style.display = "inline-flex";
    }
    if (vformEl.textContent && vformEl.textContent.trim()) {
      vformEl.style.display = "inline-flex";
    }

    if (apply && newText && newText !== currentOrigText) {
      currentOrigText = newText;
      origEl.textContent = newText;
      trEl.textContent = "…";
      setNote("Translating…", false);
      const target = settings.targetLang;
      safeSendMessage({ type: "translate", text: newText, target, srcLang: currentSrcLang }, (res) => {
        if (!isContextValid()) return;
        if (!res || !res.ok) {
          trEl.textContent = "Translation failed";
          return;
        }
        trEl.textContent = res.text;
        if (res.pos) {
          posEl.textContent = POS_LABELS[res.pos.toLowerCase()] || res.pos;
          posEl.style.display = "inline-flex";
          updateVerbFormBadge(newText, res.pos);
        } else {
          vformEl.style.display = "none";
        }
        if (currentPendingEntry) {
          currentPendingEntry.text = newText;
          currentPendingEntry.translation = res.text;
          currentPendingEntry.pos = res.pos || null;
          safeSendMessage({ type: "history:add", entry: currentPendingEntry });
          safeSendMessage({ type: "save", entry: currentPendingEntry }, (saved) => {
            if (!isContextValid()) return;
            if (saved && saved.ok && saved.cloud !== "signed-out") {
              savedWordsSet.add(normWord(newText));
              const note = SAVE_NOTES[saved.cloud] || SAVE_NOTES.synced;
              setNote(note.text, note.warn);
              saveBtn.classList.add("saved");
              saveBtn.textContent = "✓ In your words";
            } else {
              saveBtn.classList.remove("saved");
              saveBtn.textContent = "+ Save to My Words";
              const msg = (saved && saved.error) || "Failed to save · Please sign in";
              setNote(msg, true);
            }
          });
        }
      });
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
  saveOrigBtn.addEventListener("click", (e) => {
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
    tip.dataset.editing = "1";
    clearTimeout(hideTimer);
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
    delete tip.dataset.editing;
    const newTr = trInput.value.trim();
    trInput.style.display = "none";
    saveTrBtn.style.display = "none";
    trEl.style.display = "";
    editTrBtn.style.display = "";

    if (apply && newTr && newTr !== trEl.textContent && currentPendingEntry) {
      trEl.textContent = newTr;
      currentPendingEntry.translation = newTr;
      safeSendMessage({ type: "history:add", entry: currentPendingEntry });
      setNote("Saving…", false);
      safeSendMessage({ type: "save", entry: currentPendingEntry }, (saved) => {
        if (!isContextValid()) return;
        if (saved && saved.ok && saved.cloud !== "signed-out") {
          savedWordsSet.add(normWord(currentPendingEntry.text));
          const note = SAVE_NOTES[saved.cloud] || SAVE_NOTES.synced;
          setNote(note.text, note.warn);
          saveBtn.classList.add("saved");
          saveBtn.textContent = "✓ In your words";
        } else {
          saveBtn.classList.remove("saved");
          saveBtn.textContent = "+ Save to My Words";
          const msg = (saved && saved.error) || "Failed to save · Please sign in";
          setNote(msg, true);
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

  saveBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!currentPendingEntry || saveBtn.classList.contains("saved")) return;
    saveBtn.textContent = "Saving…";
    safeSendMessage({ type: "save", entry: currentPendingEntry }, (saved) => {
      if (!isContextValid()) return;
      if (saved && saved.ok && saved.cloud !== "signed-out") {
        saveBtn.classList.add("saved");
        saveBtn.textContent = "✓ In your words";
        savedWordsSet.add(normWord(currentPendingEntry.text));
        const note = SAVE_NOTES[saved.cloud] || SAVE_NOTES.synced;
        setNote(note.text, note.warn);
      } else {
        saveBtn.classList.remove("saved");
        saveBtn.textContent = "+ Save to My Words";
        const msg = (saved && saved.error) || "Failed to save · Please sign in";
        setNote(msg, true);
      }
    });
  });

  function setNote(note, warn) {
    savedEl.textContent = note;
    savedEl.dataset.warn = String(Boolean(warn));
    savedEl.style.display = note ? "block" : "none";
  }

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

  function getVerbFormTag(word, pos) {
    const p = (pos || "").toLowerCase();
    if (!["verb", "past", "present", "past_participle", "continuous"].includes(p)) return null;
    const w = (word || "").trim().toLowerCase();
    if (!w || w.includes(" ")) return null;
    if (IRREGULAR_VERB_FORMS[w]) return IRREGULAR_VERB_FORMS[w];
    if (p === "past") return "V2";
    if (p === "past_participle") return "V3";
    if (p === "continuous" || (w.length > 4 && w.endsWith("ing"))) return "V-ing";
    if (w.length > 3 && w.endsWith("ed")) return "V2 / V3";
    return "V1";
  }

  function updateVerbFormBadge(word, pos) {
    const tag = getVerbFormTag(word, pos);
    if (tag) {
      vformEl.textContent = tag;
      vformEl.title = "Verb form: V1 (Base/Present) · V2 (Past) · V3 (Past Participle)";
      vformEl.style.display = "inline-flex";
    } else {
      vformEl.textContent = "";
      vformEl.style.display = "none";
    }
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

  let placementFrame;
  function positionSubtitleTip(x, y) {
    cancelAnimationFrame(placementFrame);
    let top = y - 14, bottom = y + 14;
    const range = document.createRange();
    const groupSelector = ".ytp-caption-window-container,.caption-window,.player-timedtext,.wordtap-native-cue,.vjs-text-track-display,.atvwebplayersdk-captions-text,.dss-subtitle-renderer-cue,.c-video-captions-container,.shaka-text-container,.jw-text-track-cue";
    function place() {
      if (tip.style.display === "none") return;
      const element = tipCaption?.element;
      if (element?.isConnected) {
        const group = element.closest(groupSelector) || element;
        // Measure the text, since some players use a full-video overlay.
        range.selectNodeContents(group);
        const bounds = range.getBoundingClientRect();
        if (bounds.height && bounds.width) {
          top = bounds.top;
          bottom = bounds.bottom;
        }
      }
      const above = top - 20;
      const below = innerHeight - bottom - 20;
      const useAbove = above >= 100 || above >= below;
      tip.style.maxHeight = Math.max(50, useAbove ? above : below) + "px";
      tip.style.bottom = useAbove ? (innerHeight - top + 12) + "px" : "auto";
      tip.style.top = useAbove ? "auto" : (bottom + 12) + "px";
      const width = tip.offsetWidth;
      tip.style.left = Math.max(8, Math.min(x - width / 2, innerWidth - width - 8)) + "px";
      placementFrame = requestAnimationFrame(place);
    }
    place();
  }

  function showTip(x, y, original, translated, rtl, note, warn, srcLang, pos, alternatives, willSave, correction) {
    mount();
    currentOrigText = original;
    if (srcLang) currentSrcLang = srcLang;
    origInput.style.display = "none";
    saveOrigBtn.style.display = "none";
    origEl.style.display = "";
    editOrigBtn.style.display = "";
    trInput.style.display = "none";
    saveTrBtn.style.display = "none";
    trEl.style.display = "";
    editTrBtn.style.display = "";
    delete tip.dataset.editing;
    origEl.textContent = original;
    if (pos) {
      posEl.textContent = POS_LABELS[pos.toLowerCase()] || pos;
      posEl.style.display = "inline-flex";
      updateVerbFormBadge(original, pos);
    } else {
      posEl.style.display = "none";
      vformEl.textContent = "";
      vformEl.style.display = "none";
    }
    trEl.textContent = translated;
    trEl.dir = rtl ? "rtl" : "ltr";

    corrEl.innerHTML = "";
    if (correction && correction.toLowerCase() !== original.trim().toLowerCase()) {
      corrEl.style.display = "flex";
      const icon = document.createElement("span");
      icon.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-1px;margin-right:3px;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
      const label = document.createElement("span");
      label.textContent = "Did you mean:";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "corr-link";
      btn.textContent = correction;
      btn.title = `Switch to correct word: "${correction}"`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        currentOrigText = correction;
        origEl.textContent = correction;
        trEl.textContent = "…";
        setNote("Translating…", false);
        const target = settings.targetLang;
        const capturedToken = tipToken;
        safeSendMessage({ type: "translate", text: correction, target, srcLang: currentSrcLang }, (res) => {
          if (!isContextValid() || capturedToken !== tipToken) return;
          if (!res || !res.ok) {
            trEl.textContent = "Translation failed";
            return;
          }
          showTip(x, y, correction, res.text, RTL_LANGS.includes(target), willSave ? "Saving…" : "", false, currentSrcLang, res.pos, res.alternatives, willSave, res.correction);
        });
      });
      corrEl.append(icon, label, btn);
    } else {
      corrEl.style.display = "none";
    }

    altsEl.innerHTML = "";
    altsEl.dir = rtl ? "rtl" : "ltr";
    const alts = Array.isArray(alternatives) ? alternatives : [];
    if (alts.length > 0) {
      altsEl.style.display = "flex";
      for (const alt of alts) {
        if (!alt || alt === translated) continue;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "alt-chip";
        chip.textContent = alt;
        chip.title = `Switch translation to "${alt}"`;
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          trEl.textContent = alt;
          const chips = altsEl.querySelectorAll(".alt-chip");
          chips.forEach((c) => c.classList.remove("active"));
          chip.classList.add("active");

          if (currentPendingEntry) {
            currentPendingEntry.translation = alt;
            safeSendMessage({ type: "history:add", entry: currentPendingEntry });

            if (willSave || isWordSaved(currentPendingEntry.text)) {
              setNote("Saving…", false);
              safeSendMessage({ type: "save", entry: currentPendingEntry }, (saved) => {
                if (!isContextValid()) return;
                if (saved && saved.ok && saved.cloud !== "signed-out") {
                  savedWordsSet.add(normWord(currentPendingEntry.text));
                  const n = SAVE_NOTES[saved.cloud] || SAVE_NOTES.synced;
                  setNote(n.text, n.warn);
                  saveBtn.classList.add("saved");
                  saveBtn.textContent = "✓ In your words";
                } else {
                  saveBtn.classList.remove("saved");
                  saveBtn.textContent = "+ Save to My Words";
                  const msg = (saved && saved.error) || "Failed to save · Please sign in";
                  setNote(msg, true);
                }
              });
            } else {
              saveBtn.style.display = "inline-flex";
              saveBtn.classList.remove("saved");
              saveBtn.textContent = "+ Save to My Words";
              setNote("", false);
            }
          }
        });
        altsEl.appendChild(chip);
      }
      if (!altsEl.children.length) altsEl.style.display = "none";
    } else {
      altsEl.style.display = "none";
    }

    setNote(note, warn);
    saveBtn.style.display = "none";
    saveBtn.classList.remove("saved");
    saveBtn.textContent = "+ Save to My Words";
    tip.style.display = "flex";
    positionSubtitleTip(x, y);

    if (!tipHoverWired) {
      tipHoverWired = true;
      tip.addEventListener("mouseenter", () => {
        tip.dataset.hovered = "1";
        clearTimeout(hideTimer);
      });
      tip.addEventListener("mouseleave", () => {
        delete tip.dataset.hovered;
        scheduleTipClose();
      });
    }

    scheduleTipClose();
  }

  // ---------- Subtitle Pointer-Events & Selectability Safeguard ----------
  // Ensures subtitle cue segments remain clickable/selectable across macOS & Windows browsers
  // without blocking normal video clicks on full-screen overlay wrappers.
  try {
    const subStyle = document.createElement("style");
    subStyle.id = "wordtap-subtitle-pointer-style";
    subStyle.textContent = `
      .ytp-caption-segment,
      .caption-visual-line,
      .player-timedtext-text-container,
      .player-timedtext-text-container span,
      .atvwebplayersdk-captions-text,
      .dss-subtitle-renderer-cue,
      [data-purpose="captions-cue-text"],
      [class*="subtitles-cue"],
      [class*="subtitles-line"],
      .vjs-text-track-cue,
      .vjs-text-track-cue div {
        pointer-events: auto !important;
        user-select: text !important;
        -webkit-user-select: text !important;
        cursor: pointer !important;
      }
    `;
    (document.head || document.documentElement).appendChild(subStyle);
  } catch (_) {}

  // ---------- Word under the cursor ----------
  function extractWordFromTextNode(textNode, offset) {
    const text = textNode.textContent || "";
    if (!text) return null;
    let start = Math.max(0, Math.min(offset, text.length));
    let end = start;
    while (start > 0 && WORD_CHAR.test(text[start - 1])) start--;
    while (end < text.length && WORD_CHAR.test(text[end])) end++;
    const word = text.slice(start, end).replace(/^[-'’]+|[-'’]+$/g, "");
    return word || null;
  }

  function findWordInElementByRects(rootEl, x, y) {
    if (!rootEl) return null;
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let bestWord = null;
    let bestDist = Infinity;
    let node;

    while ((node = walker.nextNode())) {
      const text = node.textContent || "";
      if (!text.trim()) continue;
      let i = 0;
      while (i < text.length) {
        while (i < text.length && !WORD_CHAR.test(text[i])) i++;
        if (i >= text.length) break;
        const start = i;
        while (i < text.length && WORD_CHAR.test(text[i])) i++;
        const end = i;
        const candidate = text.slice(start, end).replace(/^[-'’]+|[-'’]+$/g, "");
        if (!candidate) continue;

        try {
          range.setStart(node, start);
          range.setEnd(node, end);
          const rects = range.getClientRects();
          for (const r of rects) {
            if (x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 && y <= r.bottom + 3) {
              return candidate;
            }
            const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
            const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
            const dist = dx * dx + dy * dy;
            if (dist < bestDist) {
              bestDist = dist;
              bestWord = candidate;
            }
          }
        } catch (_) {}
      }
    }

    return bestDist <= 18 * 18 ? bestWord : null;
  }

  function wordAtPoint(x, y, targetEl) {
    let node = null;
    let offset = 0;

    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(x, y);
      if (range) {
        node = range.startContainer;
        offset = range.startOffset;
      }
    } else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos) {
        node = pos.offsetNode;
        offset = pos.offset;
      }
    }

    if (node && node.nodeType === Node.TEXT_NODE) {
      const direct = extractWordFromTextNode(node, offset);
      if (direct) return direct;
    }

    // Fallback for macOS / Retina / element-node caretRangeFromPoint / user-select:none
    const scope =
      (node && node.nodeType === Node.ELEMENT_NODE ? node : null) ||
      targetEl ||
      null;
    if (scope) {
      const byRect = findWordInElementByRects(scope, x, y);
      if (byRect) return byRect;
    }
    if (targetEl && targetEl !== scope) {
      return findWordInElementByRects(targetEl, x, y);
    }
    return null;
  }

  function findSubtitleTarget(e) {
    // Clicks on player controls belong to the player, not to WordTap.
    if (isPlayerControl(e.target)) return null;
    if (e.target && e.target.closest) {
      const direct = e.target.closest(SUBTITLE_SELECTOR);
      if (direct && !isPlayerControl(direct)) return direct;
    }
    if (typeof e.composedPath === "function") {
      for (const el of e.composedPath()) {
        if (
          el &&
          el.nodeType === Node.ELEMENT_NODE &&
          el.matches &&
          !isPlayerControl(el) &&
          el.matches(SUBTITLE_SELECTOR)
        ) {
          return el;
        }
      }
    }
    if (typeof document.elementsFromPoint === "function") {
      const stack = document.elementsFromPoint(e.clientX, e.clientY);
      for (const el of stack) {
        if (!el || el === host || isPlayerControl(el)) continue;
        const match = el.closest ? el.closest(SUBTITLE_SELECTOR) : null;
        if (match && !isPlayerControl(match) && (match.textContent || "").trim().length > 0) {
          return match;
        }
      }
    }
    return null;
  }

  function lineAtTarget(el) {
    const cont = el && el.closest ? el.closest(SUBTITLE_SELECTOR) : el;
    if (!cont) return null;
    const seg =
      (el.closest && (
        el.closest(".caption-visual-line") ||
        el.closest(".player-timedtext-text-container") ||
        el.closest('[class*="subtitles-cue"]') ||
        el.closest('[class*="subtitles-line"]')
      )) ||
      cont;
    let text = "";
    try { text = seg.innerText; } catch (_) { text = ""; }
    return (text || seg.textContent || "").replace(/\s+/g, " ").trim();
  }

  // ---------- Keep the video playing ----------
  // Remember whether the video was playing right before the press, so we can
  // undo any pause the player itself triggers from the click.
  let wasPlaying = false;
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!settings.enabled) return;
      if (findSubtitleTarget(e)) {
        const v = findActiveVideo();
        wasPlaying = !!(v && !v.paused);
      }
    },
    true
  );

  function resumeIfNeeded() {
    if (!wasPlaying) return;
    const v = findActiveVideo();
    const resume = () => v && v.paused && v.play().catch(() => {});
    setTimeout(resume, 0);
    setTimeout(resume, 120);
  }

  // ---------- Subtitle Language Detection ----------
  const GERMAN_WORDS = new Set([
    "ich", "du", "er", "sie", "es", "wir", "ihr",
    "der", "die", "das", "den", "dem", "des",
    "ein", "eine", "einer", "einem", "einen", "eines",
    "nicht", "ist", "sind", "war", "waren", "wird", "werden",
    "und", "oder", "aber", "denn", "doch", "weil", "dass", "wenn", "wie",
    "auch", "noch", "nach", "bei", "von", "mit", "zu", "im", "am", "an", "auf",
    "für", "fuer", "über", "ueber", "unter", "vor", "hinter", "zwischen",
    "sehr", "hier", "da", "dort", "jetzt", "immer", "nie", "etwas", "alles", "nichts",
    "man", "sich", "mich", "dich", "uns", "euch", "ihnen",
    "haben", "hat", "hatte", "hatten", "habe", "hast", "habt",
    "sein", "bin", "bist", "seid",
    "kann", "kannst", "können", "koennen", "könnt",
    "muss", "musst", "müssen", "muessen", "müsst",
    "will", "willst", "wollen", "wollt",
    "soll", "sollst", "sollen", "sollt",
    "darf", "darfst", "dürfen",
    "was", "wer", "wen", "wem", "wo", "woher", "wohin", "wann", "warum", "wieso",
    "bitte", "danke", "gut", "ja", "nein", "so", "nur", "viel", "mehr", "schon", "mal",
    "gibt", "sehen", "geht", "gehen", "kommt", "kommen", "macht", "machen", "sagte", "sagen",
    "leben", "lebens", "tag", "tage", "zeit", "minuten", "stunden", "mensch", "menschen",
    "rest", "deines", "meines", "seines", "ihres", "unseres", "eures",
    "heute", "morgen", "gestern", "immer", "wieder", "einfach", "selbst", "ganz"
  ]);

  const ENGLISH_WORDS = new Set([
    "the", "are", "were", "have", "has", "had", "with",
    "this", "that", "these", "those", "they", "their", "them",
    "from", "what", "where", "which", "who", "whom", "whose", "why",
    "will", "would", "could", "should", "about", "into", "more", "some",
    "there", "then", "than", "out", "only", "other",
    "time", "people", "your", "because", "been", "being"
  ]);

  function scoreTextLanguage(text) {
    if (!text) return null;
    let de = 0;
    let en = 0;
    if (/[äöüßÄÖÜ]/.test(text)) de += 5; // German umlauts are definitive
    const words = text.toLowerCase().match(/[\p{L}]+/gu) || [];
    for (const w of words) {
      if (GERMAN_WORDS.has(w)) de += 2;
      if (ENGLISH_WORDS.has(w)) en += 2;
    }
    if (de > en && de >= 2) return "de";
    if (en > de && en >= 2) return "en";
    return null;
  }

  let observedSubLang = null;
  try {
    const po = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const name = entry.name || "";
        if (name.includes("timedtext")) {
          const mLang = name.match(/[?&]lang=([a-z]{2})/i);
          if (mLang && mLang[1]) observedSubLang = mLang[1].toLowerCase();
          const mTlang = name.match(/[?&]tlang=([a-z]{2})/i);
          if (mTlang && mTlang[1]) observedSubLang = mTlang[1].toLowerCase();
          const mVss = name.match(/[?&]vss_id=[^&]*?([a-z]{2})/i);
          if (mVss && mVss[1]) observedSubLang = mVss[1].toLowerCase();
        }
      }
    });
    po.observe({ type: "resource", buffered: true });
  } catch (_) {}

  function getSubtitleFileLanguage() {
    if (observedSubLang) return observedSubLang;
    try {
      const entries = performance.getEntriesByType("resource");
      for (let i = entries.length - 1; i >= 0; i--) {
        const name = entries[i].name || "";
        if (name.includes("timedtext")) {
          const mLang = name.match(/[?&]lang=([a-z]{2})/i);
          if (mLang && mLang[1]) return mLang[1].toLowerCase();
          const mTlang = name.match(/[?&]tlang=([a-z]{2})/i);
          if (mTlang && mTlang[1]) return mTlang[1].toLowerCase();
          const mVss = name.match(/[?&]vss_id=[^&]*?([a-z]{2})/i);
          if (mVss && mVss[1]) return mVss[1].toLowerCase();
        }
      }
    } catch (_) {}
    return null;
  }

  function getYouTubeInitialLanguage() {
    try {
      for (const s of document.scripts) {
        const txt = s.textContent || "";
        if (txt.includes("captionTracks")) {
          const m = txt.match(/"captionTracks":\s*\[\s*\{[^}]*?"languageCode":\s*"([a-z]{2})"/i);
          if (m && m[1]) return m[1].toLowerCase();
        }
        if (txt.includes("defaultAudioLanguage")) {
          const m = txt.match(/"defaultAudioLanguage":\s*"([a-z]{2})"/i);
          if (m && m[1]) return m[1].toLowerCase();
        }
      }
    } catch (_) {}
    return null;
  }

  function detectSubtitleTrackLanguage() {
    try {
      const v = document.querySelector("video");
      if (v && v.textTracks) {
        for (let i = 0; i < v.textTracks.length; i++) {
          const t = v.textTracks[i];
          if (t.mode === "showing" && t.language) {
            const lang = t.language.toLowerCase().slice(0, 2);
            if (lang && lang !== "un") return lang;
          }
          if (t.mode === "showing" && t.label) {
            const lbl = t.label.toLowerCase();
            if (lbl.includes("german") || lbl.includes("deutsch")) return "de";
            if (lbl.includes("english") || lbl.includes("englisch")) return "en";
            if (lbl.includes("spanish") || lbl.includes("español")) return "es";
            if (lbl.includes("french") || lbl.includes("français")) return "fr";
          }
        }
      }
      const ytWin = document.querySelector(".ytp-caption-window-container, .caption-window");
      if (ytWin) {
        const langAttr = ytWin.getAttribute("lang") || ytWin.closest("[lang]")?.getAttribute("lang");
        if (langAttr) return langAttr.toLowerCase().slice(0, 2);
      }
    } catch (_) {}
    return null;
  }

  function detectLanguageFromTitle() {
    try {
      const raw = (document.title || "") + " " + (document.querySelector("h1.ytd-watch-metadata, #title h1")?.textContent || "");
      const title = raw.toLowerCase();
      if (/\b(german|deutsch|deutschland|aleman|allemand|tedesco)\b/i.test(title)) return "de";
      if (/\b(english|englisch|ingles|anglais|inglese)\b/i.test(title)) return "en";
      if (/\b(spanish|español|espanol|spanisch|espagnol)\b/i.test(title)) return "es";
      if (/\b(french|français|francais|französisch|frances)\b/i.test(title)) return "fr";
      // Also score words in the title itself (e.g. "5 MINUTEN FÜR DEN REST DEINES LEBENS")
      const titleScore = scoreTextLanguage(raw);
      if (titleScore) return titleScore;
    } catch (_) {}
    return null;
  }

  let currentVideoKey = "";
  let currentVideoSubLang = null;

  function updateVideoSession() {
    let key = location.pathname;
    try {
      const u = new URL(location.href);
      if (u.hostname.includes("youtube.com")) {
        key = u.searchParams.get("v") || location.pathname;
      }
    } catch (_) {}
    if (key !== currentVideoKey) {
      currentVideoKey = key;
      currentVideoSubLang = null;
    }
  }

  function getVisibleCaptionsLanguage() {
    try {
      const segs = document.querySelectorAll(".ytp-caption-segment, .caption-visual-line, .player-timedtext-text-container");
      let allText = "";
      for (const s of segs) {
        allText += " " + (s.textContent || "");
      }
      if (allText.trim()) {
        return scoreTextLanguage(allText);
      }
    } catch (_) {}
    return null;
  }

  function resolveSubtitleLanguage(fullLine) {
    updateVideoSession();

    // If already locked for this video session, every subtitle word inherits this language!
    if (currentVideoSubLang) {
      return currentVideoSubLang;
    }

    // 1. Inspect subtitle file request URL directly (YouTube timedtext!)
    const fileLang = getSubtitleFileLanguage();
    if (fileLang) {
      currentVideoSubLang = fileLang;
      return fileLang;
    }

    // 2. Check video title words (e.g. "Slow German", "5 MINUTEN FÜR DEN REST DEINES LEBENS")
    const titleLang = detectLanguageFromTitle();
    if (titleLang) {
      currentVideoSubLang = titleLang;
      return titleLang;
    }

    // 3. Check all visible subtitle segments on screen
    const visibleLang = getVisibleCaptionsLanguage();
    if (visibleLang) {
      currentVideoSubLang = visibleLang;
      return visibleLang;
    }

    // 4. Check the clicked subtitle line
    const lineLang = scoreTextLanguage(fullLine);
    if (lineLang) {
      currentVideoSubLang = lineLang;
      return lineLang;
    }

    // 5. Inspect YouTube initial player response embedded in script tags
    const ytLang = getYouTubeInitialLanguage();
    if (ytLang) {
      currentVideoSubLang = ytLang;
      return ytLang;
    }

    // 6. Check HTML5 showing track or DOM caption element
    const trackLang = detectSubtitleTrackLanguage();
    if (trackLang) {
      currentVideoSubLang = trackLang;
      return trackLang;
    }

    return "auto";
  }

  // ---------- Multi-word Ctrl/Cmd-hold selection & Click handling ----------
  let multiWords = [];
  let multiLine = "";
  let multiElement = null;
  let multiLastX = 0;
  let multiLastY = 0;
  let multiPill = null;

  function showMultiPill(x, y, words) {
    if (!multiPill) {
      multiPill = document.createElement("div");
      multiPill.id = "wordtap-multi-pill";
      Object.assign(multiPill.style, {
        position: "fixed",
        zIndex: "2147483647",
        padding: "5px 10px",
        borderRadius: "9999px",
        background: "rgba(20, 23, 49, 0.94)",
        color: "#ffffff",
        border: "1px solid rgba(250, 204, 59, 0.55)",
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Readex Pro", system-ui, sans-serif',
        fontSize: "12px",
        fontWeight: "600",
        boxShadow: "0 8px 20px rgba(0,0,0,0.45)",
        pointerEvents: "none",
        maxWidth: "320px",
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
      });
      (document.body || document.documentElement).appendChild(multiPill);
    }
    const modHint = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "") ? "Cmd" : "Ctrl";
    multiPill.innerHTML = `<span style="color:#facc3b;font-weight:700;">${words.join(" ")}</span> <span style="opacity:0.7;font-size:11px;">· Release ${modHint} to translate</span>`;
    multiPill.style.left = `${Math.max(12, Math.min(window.innerWidth - 260, x - 40))}px`;
    multiPill.style.top = `${Math.max(12, y - 42)}px`;
    multiPill.style.display = "block";
  }

  function hideMultiPill() {
    if (multiPill) multiPill.style.display = "none";
  }

  // Consume only WordTap links for this Netflix title, once playback is ready.
  if (/(^|\.)netflix\.com$/.test(location.hostname)) {
    let consumed = "";
    function seekSavedMoment() {
      const match = location.hash.match(/^#wordtap-time=(\d+)$/);
      if (!match || !/\/watch\/\d+/.test(location.pathname)) { consumed = ""; return; }
      const video = findActiveVideo();
      if (consumed === location.href || !video || video.readyState < 2 || !video.seekable.length) return;
      const seconds = Number(match[1]);
      if (seconds > video.seekable.end(video.seekable.length - 1)) return;
      video.currentTime = seconds;
      consumed = location.href;
    }
    window.addEventListener("hashchange", seekSavedMoment);
    document.addEventListener("canplay", seekSavedMoment, true);
    document.addEventListener("playing", seekSavedMoment, true);
    seekSavedMoment();
  }

  // Subtitle preloading. Keep speculative results in this tab only.
  // Common meanings only. Never auto-save a preview or treat it as a contextual hit.
  const commonEnglish = new Map(Object.entries({
    the:"الـ", a:"أداة نكرة", an:"أداة نكرة", and:"و", or:"أو", but:"لكن", if:"إذا", because:"لأن",
    i:"أنا", you:"أنت", he:"هو", she:"هي", we:"نحن", they:"هم", me:"إياي", my:"خاصتي",
    what:"ماذا", when:"متى", where:"أين", why:"لماذا", how:"كيف", who:"من", which:"أيّ",
    this:"هذا", that:"ذلك", these:"هؤلاء", those:"أولئك", here:"هنا", there:"هناك",
    is:"يكون", are:"يكونون", was:"كان", were:"كانوا", have:"يملك", do:"يفعل", can:"يستطيع",
    in:"في", on:"على", with:"مع", from:"من", to:"إلى", for:"لأجل", about:"حول", without:"بدون",
    not:"ليس", no:"لا", yes:"نعم", never:"أبدًا", always:"دائمًا", sometimes:"أحيانًا",
    now:"الآن", today:"اليوم", tomorrow:"غدًا", yesterday:"أمس", time:"وقت", day:"يوم", night:"ليل",
    good:"جيد", bad:"سيئ", great:"رائع", new:"جديد", old:"قديم", first:"أول", last:"أخير",
    big:"كبير", small:"صغير", more:"أكثر", very:"جدًا", important:"مهم", different:"مختلف",
    go:"يذهب", come:"يأتي", know:"يعرف", think:"يفكر", want:"يريد", need:"يحتاج", see:"يرى",
    say:"يقول", tell:"يخبر", make:"يصنع", take:"يأخذ", give:"يعطي", get:"يحصل على", look:"ينظر",
    understand:"يفهم", learn:"يتعلم", read:"يقرأ", write:"يكتب", speak:"يتحدث", listen:"يستمع",
    work:"عمل", people:"الناس", life:"حياة", world:"عالم", home:"منزل", water:"ماء", food:"طعام",
    hello:"مرحبًا", thanks:"شكرًا", please:"من فضلك", sorry:"آسف", love:"حب", friend:"صديق",
    word:"كلمة", language:"لغة", english:"الإنجليزية", arabic:"العربية", question:"سؤال", answer:"إجابة",
    problem:"مشكلة", example:"مثال", way:"طريقة", thing:"شيء", money:"مال", help:"مساعدة",
  }));
  const bareArabic = s => s.replace(/[\u064B-\u065F]/g, "");
  const commonArabic = new Map([...commonEnglish].map(([en, ar]) => [bareArabic(ar), en]));
  commonArabic.set("من", "from / who");
  let hints = {};
  if (typeof chrome !== "undefined" && isContextValid()) {
    chrome.storage.local.get({ subtitleHints: {} }, values => { hints = values.subtitleHints; });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.subtitleHints) hints = changes.subtitleHints.newValue || {};
    });
  }

  function hintKey(text, src) {
    return JSON.stringify([settings.translationProvider, src, settings.targetLang, text.toLowerCase()]);
  }

  function preview(text, src) {
    const cached = hints[hintKey(text, src)];
    if (cached) return cached;
    if (settings.targetLang === "ar" && ["en", "auto"].includes(src)) return commonEnglish.get(text.toLowerCase());
    if (settings.targetLang === "en" && ["ar", "auto"].includes(src)) return commonArabic.get(bareArabic(text));
  }

  function remember(entries) {
    for (const [key, meaning] of entries) {
      hints[key] = meaning;
      if (pendingPreview?.key === key) pendingPreview.render(meaning, true);
    }
    safeSendMessage({ type: "subtitle:hints", entries }, () => {});
  }

  function warmBatch(session, visible, cues, video, full) {
    if (!["wordtap", "google"].includes(settings.translationProvider) || Date.now() < (session.batchAfter || 0)) return false;
    const words = new Set();
    let src;
    const upcoming = upcomingLines(cues, video.currentTime, full, session.batchCursor ||= {});
    // Bound scanning even for very long videos.
    function* candidates() { yield* visible; yield* upcoming; }
    for (const line of candidates()) {
      if (!line || line.length > 500) continue;
      src ||= resolveSubtitleLanguage(line);
      for (const word of lineWords(line)) {
        if (!preview(word, src)) words.add(word);
        if (words.size === 10) break;
      }
      if (words.size === 10) break;
    }
    if (words.size < 2) return false;
    const list = [...words];
    const keys = list.map(w => hintKey(w, src));
    busy = true;
    nextWarm = Date.now() + 1600;
    session.batchAfter = Date.now() + 3500;
    safeSendMessage({ type: "subtitle:batch", words: list, srcLang: src,
      target: settings.targetLang, provider: settings.translationProvider }, result => {
      busy = false;
      if (!result?.ok || result.hints?.length !== list.length) {
        session.batchAfter = Date.now() + 30000;
        return;
      }
      remember(keys.map((key, i) => [key, result.hints[i]]));
    });
    return true;
  }

  let preloadSession;
  let busy = false;
  let nextWarm = 0;

  function sessionFor(video) {
    const id = JSON.stringify([location.href, video.currentSrc, settings.targetLang, settings.translationProvider, settings.subtitlePreload]);
    if (preloadSession?.id !== id) {
      preloadSession = { id, results: new Map(), cues: [], url: "", cursor: 0 };
    }
    return preloadSession;
  }

  function youtubeTrack(session) {
    const id = extractYouTubeVideoIdFromLocation();
    if (!id) return;
    const entry = performance.getEntriesByType("resource").reverse().find(({ name }) => {
      if (!name.startsWith(location.origin + "/api/timedtext?")) return false;
      const params = new URL(name).searchParams;
      return params.get("v") === id && params.get("fmt") === "json3";
    });
    if (!entry || entry.name === session.url) return;
    session.url = entry.name;
    session.cues = [];
    session.cursor = 0;
    fetch(entry.name, { signal: AbortSignal.timeout(8000) })
      .then(response => response.json())
      .then(({ events }) => {
        if (session.url !== entry.name || !Array.isArray(events)) return;
        session.cues = events.filter(e => e.segs && Number.isFinite(e.tStartMs)).map(e => ({
          startTime: e.tStartMs / 1000,
          endTime: (e.tStartMs + (e.dDurationMs || 3000)) / 1000,
          text: e.segs.map(s => s.utf8 || "").join(""),
        }));
      }).catch(() => {}); // Visible captions remain available.
  }

  function* upcomingLines(cues, time, full, session) {
    // Reposition on seeks. Full mode wraps around to include earlier cues.
    let low = 0, high = cues.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (cues[mid].startTime <= time) low = mid + 1;
      else high = mid;
    }
    const start = low && cues[low - 1].endTime > time ? low - 1 : low;
    if (!cues.length || (!full && start >= cues.length)) return;
    if (session.start !== start || session.track !== cues) {
      session.track = cues;
      session.start = start;
      session.cursor = start;
    }
    const cursor = session.cursor;
    for (let n = 0; n < Math.min(cues.length, 100); n++) {
      const i = (cursor + n) % cues.length;
      const cue = cues[i];
      if (!full && (i < start || cue.startTime > time + 60)) { session.cursor = start; break; }
      session.cursor = i;
      if (!full && cue.endTime <= time) continue;
      const line = (cue.text || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (line) yield line;
      session.cursor = (i + 1) % cues.length;
    }
  }

  function lineWords(line) {
    if (!line || line.length > 500) return [];
    return (line.match(/[\p{L}\p{M}\p{N}'’-]+/gu) || [])
      .map(w => w.replace(/^[-'’]+|[-'’]+$/g, ""))
      .filter(w => w.length <= 64 && /\p{L}/u.test(w))
      .sort((a, b) => b.length - a.length);
  }

  function nextWord(line, results) {
    if (!line || line.length > 500) return;
    return lineWords(line).find(w => !results.has(JSON.stringify([line, w])));
  }

  function preloadTick() {
    if (!isContextValid() || !settings.enabled || !["smart", "full"].includes(settings.subtitlePreload)) {
      preloadSession = null;
      return;
    }
    if (!preloadReady || busy || document.hidden || Date.now() < nextWarm) return;
    const video = findActiveVideo();
    if (!video || video.ended || video.readyState < 2 || (video.paused && settings.subtitlePreload !== "full")) return;
    const session = sessionFor(video);
    if (settings.subtitlePreload === "full" && session.results.size >= 20000) return;
    const visible = Array.from(document.querySelectorAll(
      ".caption-visual-line,.ytp-caption-segment,.player-timedtext-text-container,.wordtap-native-cue,.vjs-text-track-cue,.atvwebplayersdk-captions-text,.dss-subtitle-renderer-cue,[data-purpose='captions-cue-text'],.c-video-captions-container,.rc-Phrase,.shaka-text-container,.jw-text-track-cue"
    )).filter(el => el.getClientRects().length).slice(0, 5).map(lineAtTarget);
    const tracks = Array.from(video.textTracks).filter(t => ["captions", "subtitles"].includes(t.kind));
    const track = tracks.find(t => t.mode === "showing") || tracks.find(t => t.mode === "hidden" && t.activeCues?.length);
    if (!track && !visible.length && !session.cues.length) return;
    if (!track && visible.length && location.hostname === "www.youtube.com") youtubeTrack(session);
    const cues = track?.cues || session.cues;
    const full = settings.subtitlePreload === "full";
    if (warmBatch(session, visible, cues, video, full)) return;
    const lines = upcomingLines(cues, video.currentTime, full, session);
    // Alternate so fast-changing captions cannot starve upcoming words.
    for (const source of session.lookAhead ? [lines, visible] : [visible, lines]) {
      for (const context of source) {
        const text = nextWord(context, session.results);
        if (!text) continue;
        const srcLang = resolveSubtitleLanguage(context);
        const key = JSON.stringify([context, text]);
        const provider = settings.translationProvider;
        const wordKey = hintKey(text, srcLang);
        session.lookAhead = !session.lookAhead;
        busy = true;
        nextWarm = Date.now() + 1600;
        safeSendMessage({ type: "translate", preload: true, text, context, srcLang,
          target: settings.targetLang, provider: settings.translationProvider }, res => {
          busy = false;
          if (!res?.ok || !res.text) {
            session.results.set(key, null);
            nextWarm = Date.now() + 15000;
            return;
          }
          remember([[wordKey, res.text]]);
          // Dictionary fallbacks are previews, never native WordTap cache hits.
          const fallback = provider === "wordtap" && res.provider !== "wordtap";
          session.results.set(key, fallback ? null : { srcLang, res });
          if (session.results.size > (full ? 20000 : 500)) session.results.delete(session.results.keys().next().value);
        });
        return;
      }
    }
    nextWarm = Date.now() + 1000;
  }
  setInterval(preloadTick, 500);

  function subtitleTranslation(message, callback) {
    nextWarm = Date.now() + 1000;
    const video = findActiveVideo();
    const hit = video && sessionFor(video).results.get(JSON.stringify([message.context, message.text]));
    if (hit && hit.srcLang === message.srcLang) return callback(hit.res);
    const key = hintKey(message.text, message.srcLang);
    // Bound a lost extension message, and ignore a response arriving after expiry.
    let finished = false;
    const finish = res => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (res?.ok && res.text && !/\s/.test(message.text)) remember([[key, res.text]]);
      callback(res);
    };
    const timer = setTimeout(() => finish(null), /\s/.test(message.text.trim()) ? 40000 : 9000);
    safeSendMessage({ ...message, provider: settings.translationProvider }, finish);
  }

  if (isContextValid()) {
    chrome.runtime.onMessage.addListener(msg => {
      if (pendingPreview && msg.type === "subtitle:meaning" && msg.token === pendingPreview.id) {
        pendingPreview.render(msg.meaning);
      }
    });
  }

  function translateAndShowSubtitleTip(x, y, text, fullLine, element) {
    tipCaption = { line: fullLine, element };
    const target = settings.targetLang;
    const token = ++tipToken;
    const detectedSrc = resolveSubtitleLanguage(fullLine);
    const moment = findActiveVideo()?.currentTime;
    const ytClip = buildYouTubeClipPayload(fullLine ? fullLine.trim() : "");
    const sourceUrl = new URL(location.href);
    const videoId = extractYouTubeVideoIdFromLocation();
    if (getStreamingPlatform() === "youtube" && videoId && Number.isFinite(moment)) {
      sourceUrl.href = "https://www.youtube.com/watch";
      sourceUrl.searchParams.set("v", videoId);
      sourceUrl.searchParams.set("t", Math.floor(moment) + "s");
    } else if (getStreamingPlatform() === "netflix" && Number.isFinite(moment)) {
      sourceUrl.hash = "wordtap-time=" + Math.floor(moment);
    }


    let quick = preview(text, detectedSrc);
    currentPendingEntry = null;
    showTip(x, y, text, quick || "…", RTL_LANGS.includes(target), "", false, detectedSrc !== "auto" ? detectedSrc : undefined);

    const previewToken = Date.now() + "-" + token;
    pendingPreview = {
      id: previewToken,
      key: hintKey(text, detectedSrc),
      render(meaning, hint = false) {
        if (token !== tipToken || !meaning || tip.dataset.editing || (hint && quick)) return;
        quick = meaning;
        trEl.textContent = meaning;
        scheduleTipClose();
      },
    };
    subtitleTranslation({ type: "translate", text, target, srcLang: detectedSrc, context: fullLine, previewToken }, (res) => {
      if (pendingPreview?.id === previewToken) pendingPreview = null;
      if (!isContextValid() || token !== tipToken) return;
      if (!res?.ok || !res.text?.trim()) {
        if (quick) {
          setNote("Preview · Click the word to retry", true);
          scheduleTipClose();
          return;
        }
        showTip(x, y, text, "Translation unavailable", false, "Click the word to retry", true);
        return;
      }

      // Lock in final source language: if subtitle was resolved (e.g. "de"), force it!
      const finalSrc = (detectedSrc && detectedSrc !== "auto") ? detectedSrc : (res.src || "auto");
      if (finalSrc && finalSrc !== "auto") {
        currentVideoSubLang = finalSrc;
      }

      const willSave =
        settings.translateSaveMode === "auto" ||
        settings.translateSaveMode === "subtitles_only" ||
        (settings.saveWords === true && settings.translateSaveMode !== "manual");
      showTip(
        x,
        y,
        text,
        res.text,
        RTL_LANGS.includes(target),
        willSave ? "Saving…" : "",
        false,
        finalSrc,
        res.pos,
        res.alternatives,
        willSave,
        res.correction
      );

      const titleContext =
        fullLine && fullLine.trim() && fullLine.trim().length > text.length
          ? `"${fullLine.trim()}" — ${document.title}`
          : document.title;

      const entry = {
        text,
        translation: res.text,
        lang: target,
        src: finalSrc,
        pos: res.pos || null,
        page: sourceUrl.href,
        title: titleContext,
        sentence: fullLine ? fullLine.trim() : "",
        source: "subtitle",
        saved: Boolean(willSave),
        ...(ytClip ? { clip: ytClip } : {}),
      };
      currentPendingEntry = entry;

      safeSendMessage({ type: "history:add", entry });

      const alreadySaved = isWordSaved(entry.text);

      if (!willSave) {
        if (alreadySaved) {
          saveBtn.classList.add("saved");
          saveBtn.textContent = "✓ In your words";
          saveBtn.title = "Already saved in your words";
        } else {
          saveBtn.classList.remove("saved");
          saveBtn.textContent = "+ Save to My Words";
          saveBtn.title = "Save to My Words";
        }
        safeSendMessage({ type: "word:is-saved", text: entry.text }, (check) => {
          if (!isContextValid() || token !== tipToken) return;
          saveBtn.style.display = "inline-flex";
          if (check && check.saved) {
            savedWordsSet.add(normWord(entry.text));
            saveBtn.classList.add("saved");
            saveBtn.textContent = "✓ In your words";
            saveBtn.title = "Already saved in your words";
          }
        });
        return;
      }

      saveBtn.style.display = "none";
      if (alreadySaved) {
        setNote("✓ In your words", false);
        return;
      }
      safeSendMessage({ type: "save", entry }, (saved) => {
        if (!isContextValid() || token !== tipToken) return;
        if (!saved || !saved.ok || saved.cloud === "signed-out") {
          const msg = (saved && saved.error) || "Failed to save · Please sign in";
          setNote(msg, true);
          return;
        }
        savedWordsSet.add(normWord(entry.text));
        const note = SAVE_NOTES[saved.cloud] || SAVE_NOTES.synced;
        setNote(note.text, note.warn);
      });
    });
  }

  function flushMultiWords() {
    if (multiWords.length === 0) return;
    const phrase = multiWords.join(" ").replace(/\s+/g, " ").trim();
    const x = multiLastX;
    const y = multiLastY;
    const line = multiLine;
    multiWords = [];
    multiLine = "";
    hideMultiPill();
    if (phrase) {
      translateAndShowSubtitleTip(x, y, phrase, line, multiElement);
      multiElement = null;
    }
  }

  let shiftAnchor = null;

  function extractShiftRangePhrase(fullLine, firstWord, secondWord) {
    if (!fullLine) return secondWord || firstWord || "";
    const tokens = fullLine.split(/\s+/).filter(Boolean);
    const clean = (s) => (s || "").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").toLowerCase();
    const a = clean(firstWord);
    const b = clean(secondWord);
    const idx1 = tokens.findIndex((t) => clean(t) === a);
    if (idx1 === -1) return [firstWord, secondWord].filter(Boolean).join(" ");
    let idx2 = -1;
    let bestDist = Infinity;
    for (let i = 0; i < tokens.length; i++) {
      if (clean(tokens[i]) === b && Math.abs(i - idx1) < bestDist) {
        bestDist = Math.abs(i - idx1);
        idx2 = i;
      }
    }
    if (idx2 === -1) return [firstWord, secondWord].filter(Boolean).join(" ");
    const start = Math.min(idx1, idx2);
    const end = Math.max(idx1, idx2);
    return tokens.slice(start, end + 1).join(" ").trim();
  }

  function flushShiftAnchor() {
    if (!shiftAnchor) return;
    const { word, x, y, line, element } = shiftAnchor;
    shiftAnchor = null;
    hideMultiPill();
    if (word) {
      translateAndShowSubtitleTip(x, y, word, line, element);
    }
  }

  document.addEventListener("keyup", (e) => {
    if (e.key === "Control" || e.key === "Meta") {
      flushMultiWords();
    } else if (e.key === "Shift") {
      flushShiftAnchor();
    }
  });
  window.addEventListener("blur", () => {
    flushMultiWords();
    flushShiftAnchor();
  });

  document.addEventListener(
    "click",
    (e) => {
      if (!settings.enabled) return;
      if (e.composedPath().includes(host)) return; // clicks inside our tooltip

      // Let the player own its controls (YouTube CC, Netflix subtitles, etc.).
      if (isPlayerControl(e.target)) {
        if (tip.style.display === "flex") hideTip();
        return;
      }

      const inSubs = findSubtitleTarget(e);
      if (!inSubs) {
        if (tip.style.display === "flex") hideTip();
        return;
      }

      // Stop the player from toggling play/pause.
      e.preventDefault();
      e.stopImmediatePropagation();

      const fullLine = lineAtTarget(inSubs) || "";
      const draggedText = (window.getSelection && window.getSelection().toString() || "").replace(/\s+/g, " ").trim();

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
        if (draggedText && draggedText.includes(" ") && draggedText.length <= 120) {
          multiWords = [];
          hideMultiPill();
          resumeIfNeeded();
          translateAndShowSubtitleTip(e.clientX, e.clientY, draggedText, fullLine, inSubs);
          return;
        }
        const clickedWord = wordAtPoint(e.clientX, e.clientY, inSubs);
        if (clickedWord) {
          multiWords.push(clickedWord);
          multiLine = fullLine;
          multiElement = inSubs;
          multiLastX = e.clientX;
          multiLastY = e.clientY;
          showMultiPill(e.clientX, e.clientY, multiWords);
        }
        resumeIfNeeded();
        return;
      }

      if (e.shiftKey) {
        const clickedWord = wordAtPoint(e.clientX, e.clientY, inSubs);
        if (!clickedWord) {
          resumeIfNeeded();
          return;
        }
        if (!shiftAnchor || shiftAnchor.line !== fullLine) {
          shiftAnchor = { element: inSubs, word: clickedWord, line: fullLine, x: e.clientX, y: e.clientY };
          showMultiPill(e.clientX, e.clientY, [clickedWord]);
          resumeIfNeeded();
          return;
        }
        const phrase = extractShiftRangePhrase(fullLine, shiftAnchor.word, clickedWord);
        shiftAnchor = null;
        hideMultiPill();
        resumeIfNeeded();
        if (phrase) {
          translateAndShowSubtitleTip(e.clientX, e.clientY, phrase, fullLine, inSubs);
        }
        return;
      }

      const text = draggedText && draggedText.includes(" ") && draggedText.length <= 120
        ? draggedText
        : wordAtPoint(e.clientX, e.clientY, inSubs);
      if (!text) {
        resumeIfNeeded();
        return;
      }

      resumeIfNeeded();
      translateAndShowSubtitleTip(e.clientX, e.clientY, text, fullLine, inSubs);
    },
    true
  );

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideTip();
  });

  // ---------- Subtitle Health Telemetry & Canvas Fallback Detector ----------
  // Ensure Video.js and Coursera cue elements accept pointer clicks (many players set pointer-events: none).
  try {
    const cueStyle = document.createElement("style");
    cueStyle.id = "wordtap-cue-pointer-style";
    cueStyle.textContent = `
      .vjs-text-track-cue,
      .vjs-text-track-cue *,
      .c-video-captions-container,
      .c-video-captions-container *,
      .wordtap-native-cue,
      .wordtap-native-cue * {
        pointer-events: auto !important;
        cursor: pointer !important;
      }
      .wordtap-native-cue {
        position: absolute;
        left: 50%;
        bottom: 58px;
        transform: translateX(-50%);
        z-index: 2147483640;
        max-width: 86%;
        padding: 6px 14px;
        border-radius: 8px;
        background: rgba(8, 10, 20, 0.78);
        color: #ffffff;
        font-size: clamp(14px, 2vw, 20px);
        font-weight: 600;
        line-height: 1.4;
        text-align: center;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
        user-select: text;
      }
    `;
    (document.head || document.documentElement).appendChild(cueStyle);
  } catch (_) {}

  // Bridge native HTML5 <video>.textTracks (used by Coursera & HTML5 players when no DOM cues exist)
  const bridgedVideos = new WeakSet();
  function initNativeTextTrackBridge() {
    if (!document.querySelector('video')) return;
    const videos = document.querySelectorAll("video");
    for (const video of videos) {
      if (bridgedVideos.has(video) || !video.textTracks) continue;
      bridgedVideos.add(video);

      let overlay = null;
      const syncCues = () => {
        if (!settings.enabled) {
          if (overlay) overlay.style.display = "none";
          return;
        }
        // If platform already renders visible DOM captions, don't duplicate
        const domCue = document.querySelector(
          ".vjs-text-track-cue, .c-video-captions-container, .ytp-caption-segment, .player-timedtext-text-container",
        );
        if (domCue && (domCue.textContent || "").trim().length > 0) {
          if (overlay) overlay.style.display = "none";
          return;
        }

        let activeText = "";
        for (let i = 0; i < video.textTracks.length; i++) {
          const track = video.textTracks[i];
          if (track.kind !== "captions" && track.kind !== "subtitles") continue;
          if (track.mode === "showing") {
            if (track.activeCues && track.activeCues.length > 0) {
              const parts = [];
              for (let c = 0; c < track.activeCues.length; c++) {
                const cue = track.activeCues[c];
                if (cue && cue.text) parts.push(String(cue.text).replace(/<[^>]+>/g, " ").trim());
              }
              activeText = parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
            }
            track.mode = "hidden";
            if (activeText) break;
          } else if (track.mode === "hidden" && track.activeCues && track.activeCues.length > 0) {
            const parts = [];
            for (let c = 0; c < track.activeCues.length; c++) {
              const cue = track.activeCues[c];
              if (cue && cue.text) parts.push(String(cue.text).replace(/<[^>]+>/g, " ").trim());
            }
            activeText = parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
            if (activeText) break;
          }
        }

        if (!activeText) {
          if (overlay) overlay.style.display = "none";
          return;
        }

        const parent = video.parentElement;
        if (!parent) return;
        if (getComputedStyle(parent).position === "static") {
          parent.style.position = "relative";
        }
        if (!overlay || !overlay.isConnected) {
          overlay = document.createElement("div");
          overlay.className = "wordtap-native-cue";
          parent.appendChild(overlay);
        }
        overlay.textContent = activeText;
        if (typeof settings.subFontSize === "number" && settings.subFontSize >= 12) {
          overlay.style.fontSize = `${settings.subFontSize}px`;
        } else {
          overlay.style.fontSize = "";
        }
        overlay.style.display = "block";
      };

      const attachTrackListeners = () => {
        for (let i = 0; i < video.textTracks.length; i++) {
          const track = video.textTracks[i];
          if (!track._wtBound) {
            track._wtBound = true;
            track.addEventListener("cuechange", syncCues);
          }
        }
        syncCues();
      };

      attachTrackListeners();
      video.textTracks.addEventListener("addtrack", attachTrackListeners);
      video.textTracks.addEventListener("change", syncCues);
      video.addEventListener("timeupdate", syncCues);
    }
  }
  setInterval(initNativeTextTrackBridge, 1500);
  initNativeTextTrackBridge();

  function getStreamingPlatform() {
    const h = location.hostname.toLowerCase();
    if (h.includes("youtube.com")) return "youtube";
    if (h.includes("netflix.com")) return "netflix";
    if (h.includes("primevideo.com") || h.includes("amazon.")) return "primevideo";
    if (h.includes("disneyplus.com")) return "disneyplus";
    if (h.includes("udemy.com")) return "udemy";
    if (h.includes("coursera.org")) return "coursera";
    if (h.includes("ted.com")) return "ted";
    if (h.includes("bbc.")) return "bbc";
    return null;
  }

  let healthCheckedOnce = false;
  let canvasFallbackPill = null;

  function reportSubtitleHealth(platform, status, details = {}) {
    safeSendMessage({
      type: "telemetry:subtitle-health",
      health: {
        platform,
        status, // "healthy_dom" | "canvas_or_broken_dom" | "no_active_video"
        url: location.origin + location.pathname,
        timestamp: Date.now(),
        ...details,
      },
    });
  }

  function showCanvasFallbackNotice(videoEl) {
    if (canvasFallbackPill || !videoEl) return;
    const parent = videoEl.parentElement || document.body;
    const pill = document.createElement("div");
    pill.className = "wordtap-canvas-ocr-hint";
    pill.style.cssText = `
      position: absolute;
      bottom: 64px;
      right: 20px;
      z-index: 2147483640;
      background: rgba(14, 16, 34, 0.94);
      border: 1px solid rgba(250, 204, 59, 0.6);
      color: #ffffff;
      font-size: 11px;
      font-weight: 600;
      padding: 6px 12px;
      border-radius: 999px;
      box-shadow: 0 4px 18px rgba(0,0,0,0.6);
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 7px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      user-select: none;
      transition: transform 0.15s ease;
    `;
    pill.innerHTML = `
      <span style="background:#facc3b;color:#0b0d1e;font-size:10px;font-weight:800;padding:2px 6px;border-radius:999px;">OCR</span>
      <span>Subtitles on Canvas? Press <strong>Alt+S</strong> to translate</span>
      <span class="pill-dismiss" style="opacity:0.6;margin-left:4px;font-size:12px;cursor:pointer;" title="Dismiss">✕</span>
    `;

    pill.addEventListener("mouseenter", () => {
      pill.style.transform = "scale(1.03)";
    });
    pill.addEventListener("mouseleave", () => {
      pill.style.transform = "scale(1)";
    });

    pill.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target && e.target.classList && e.target.classList.contains("pill-dismiss")) {
        pill.remove();
        canvasFallbackPill = null;
        return;
      }
      safeSendMessage({ type: "ocr:start-on-active-tab" });
    });

    try {
      parent.appendChild(pill);
      canvasFallbackPill = pill;
      setTimeout(() => {
        if (canvasFallbackPill === pill) {
          pill.remove();
          canvasFallbackPill = null;
        }
      }, 9000);
    } catch (_) {}
  }

  function runSubtitleHealthCheck() {
    const platform = getStreamingPlatform();
    if (!platform) return;

    const video = document.querySelector("video");
    if (!video || video.paused || video.currentTime < 5) return;

    // Check if DOM subtitles exist
    const hasDomSubs = Boolean(document.querySelector(SUBTITLE_SELECTOR));

    // Check if HTML5 textTracks exist
    let hasTextTracks = false;
    try {
      if (video.textTracks && video.textTracks.length > 0) {
        for (let i = 0; i < video.textTracks.length; i++) {
          const t = video.textTracks[i];
          if (t.mode === "showing" || (t.activeCues && t.activeCues.length > 0)) {
            hasTextTracks = true;
            break;
          }
        }
      }
    } catch (_) {}

    // Check for canvas player / DRM rendering layer
    const hasCanvas = Boolean(document.querySelector("canvas"));

    if (hasDomSubs || hasTextTracks) {
      reportSubtitleHealth(platform, "healthy_dom", { hasDomSubs, hasTextTracks });
      if (canvasFallbackPill) {
        canvasFallbackPill.remove();
        canvasFallbackPill = null;
      }
    } else if (hasCanvas) {
      reportSubtitleHealth(platform, "canvas_or_broken_dom", {
        reason: "Canvas player detected with no DOM subtitle match",
        hasCanvas: true,
      });
      // Show subtle fallback notice once per video session
      if (!healthCheckedOnce) {
        showCanvasFallbackNotice(video);
        healthCheckedOnce = true;
      }
    }
  }

  // ---------- YouTube Caption Timing Capture (No Transcript API) ----------
  const ytCaptionTiming = {
    videoId: "",
    text: "",
    startSec: 0,
    endSec: 0,
  };
  let ytCaptionObserver = null;
  let ytObservedVideo = null;

  function extractYouTubeVideoIdFromLocation() {
    try {
      const h = location.hostname.toLowerCase();
      if (!h.includes("youtube.com")) return "";
      const u = new URL(location.href);
      const v = u.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/);
      return m ? m[1] : "";
    } catch (_) {
      return "";
    }
  }

  function readCurrentYouTubeCaptionText(container) {
    if (!container) return "";
    const segs = container.querySelectorAll(".ytp-caption-segment");
    const raw =
      segs.length > 0
        ? Array.from(segs)
            .map((s) => s.textContent || "")
            .join(" ")
        : container.textContent || "";
    return raw.replace(/\s+/g, " ").trim();
  }

  function updateYouTubeCaptionTiming(container) {
    const videoId = extractYouTubeVideoIdFromLocation();
    const video = document.querySelector("video");
    if (!videoId || !video) return;

    const nowSec = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const text = readCurrentYouTubeCaptionText(container);

    if (!text) {
      if (ytCaptionTiming.text) {
        ytCaptionTiming.endSec = nowSec;
      }
      return;
    }

    const sameVideo = ytCaptionTiming.videoId === videoId;
    const prevText = ytCaptionTiming.text;
    // Handle auto-generated captions that append word-by-word or scroll lines
    const isExtensionOfCurrent =
      sameVideo &&
      prevText &&
      (text.startsWith(prevText) || prevText.startsWith(text) || text.includes(prevText.slice(-18)));

    if (!sameVideo || !prevText || !isExtensionOfCurrent) {
      ytCaptionTiming.videoId = videoId;
      ytCaptionTiming.startSec = nowSec;
    }
    ytCaptionTiming.text = text;
    ytCaptionTiming.endSec = nowSec;
  }

  function buildYouTubeClipPayload(sentence) {
    if (getStreamingPlatform() !== "youtube") return null;
    const videoId = extractYouTubeVideoIdFromLocation();
    if (!videoId || !sentence || sentence.length < 3) return null;

    const video = document.querySelector("video");
    const nowSec = video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const rawStart =
      ytCaptionTiming.videoId === videoId && ytCaptionTiming.text
        ? ytCaptionTiming.startSec
        : Math.max(0, nowSec - 2);
    const rawEnd =
      ytCaptionTiming.videoId === videoId && ytCaptionTiming.endSec > rawStart
        ? ytCaptionTiming.endSec
        : nowSec;

    const startSec = Math.max(0, Math.floor(rawStart - 1));
    const endSec = Math.ceil(Math.max(rawStart + 1, rawEnd) + 1);
    const duration = endSec - startSec;
    if (duration < 1 || duration > 12) return null;

    return {
      video_id: videoId,
      start_sec: startSec,
      end_sec: endSec,
      sentence: sentence.slice(0, 300),
    };
  }

  function attachYouTubeCaptionObserver() {
    if (ytCaptionObserver) {
      ytCaptionObserver.disconnect();
      ytCaptionObserver = null;
    }
    const videoId = extractYouTubeVideoIdFromLocation();
    if (!videoId) {
      ytCaptionTiming.videoId = "";
      ytCaptionTiming.text = "";
      return;
    }
    const container = document.querySelector(".ytp-caption-window-container");
    const video = document.querySelector("video");
    if (video && video !== ytObservedVideo) {
      ytObservedVideo = video;
      video.addEventListener("seeked", () => {
        ytCaptionTiming.startSec = video.currentTime || 0;
        ytCaptionTiming.endSec = video.currentTime || 0;
      });
    }
    if (!container) return;

    if (!ytCaptionObserver) {
    ytCaptionObserver = new MutationObserver(() => {
      updateYouTubeCaptionTiming(container);
    });
    ytCaptionObserver.observe(container, { childList: true, subtree: true, characterData: true });
    }
    updateYouTubeCaptionTiming(container);
  }

  if (getStreamingPlatform() === "youtube") {
    attachYouTubeCaptionObserver();
    window.addEventListener("yt-navigate-finish", () => {
      setTimeout(attachYouTubeCaptionObserver, 400);
    });
    window.addEventListener("popstate", () => {
      setTimeout(attachYouTubeCaptionObserver, 400);
    });
    window.addEventListener("beforeunload", () => {
      if (ytCaptionObserver) ytCaptionObserver.disconnect();
    });
  }

  // Periodic health check every 12 seconds during active playback
  setInterval(() => {
    runSubtitleHealthCheck();
    if (getStreamingPlatform() === "youtube" && !ytCaptionObserver) {
      attachYouTubeCaptionObserver();
    }
  }, 12000);
})();
