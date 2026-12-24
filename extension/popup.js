import { CONFIG, getWebsiteUrl, normalizePdfUrl } from "./config.js";

const RTL = ["ar", "fa", "ur", "he"];
const $ = (id) => document.getElementById(id);

function setupExtensionUpdate() {
  const button = $("checkExtensionUpdate");
  const panel = $("extensionUpdatePanel");
  const status = $("extensionUpdateStatus");
  const link = $("extensionDownload");
  const current = chrome.runtime.getManifest().version;
  button.title = "Check for updates · WordTap " + current;
  $("dismissUpdate").addEventListener("click", () => {
    panel.hidden = true;
    button.focus();
  });
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    button.disabled = true;
    panel.hidden = false;
    link.hidden = true;
    status.textContent = "Checking for updates…";
    try {
      const response = await fetch("https://raw.githubusercontent.com/baraa123457/wordtap/main/extension/manifest.json", {
        cache: "no-store", signal: AbortSignal.timeout(10000), credentials: "omit"
      });
      if (!response.ok) throw Error("No version information");
      const {version} = await response.json();
      if (!/^\d+(?:\.\d+){0,3}$/.test(version)) throw Error("Invalid version");
      const installed = current.split(".").map(Number);
      const latest = version.split(".").map(Number);
      const difference = [0,1,2,3].map(i => (latest[i] || 0) - (installed[i] || 0)).find(Boolean);
      if (difference > 0) {
        status.textContent = "WordTap " + version + " available. Extract the ZIP over your extension folder, then click Reload in chrome://extensions.";
        link.hidden = false;
      } else {
        status.textContent = "WordTap " + current + " is up to date.";
      }
    } catch {
      status.textContent = "Couldn’t check for updates. Try again or download the latest ZIP.";
      link.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
}
setupExtensionUpdate();

function safeSendMessage(msg, callback) {
  try {
    if (!chrome?.runtime?.id) { if (callback) callback(null); return; }
    chrome.runtime.sendMessage(msg, (res) => {
      if (chrome.runtime.lastError) { if (callback) callback(null); return; }
      if (callback) callback(res);
    });
  } catch (_) { if (callback) callback(null); }
}

const send = (msg) =>
  new Promise((resolve) => {
    safeSendMessage(msg, resolve);
  });

// ---------- View Navigation (Home <-> Settings) ----------
const viewHome = $("viewHome");
const viewSettings = $("viewSettings");
const openSettingsBtn = $("openSettingsBtn");
const backToHomeBtn = $("backToHomeBtn");
const heroSignInBtn = $("heroSignInBtn");

function showSettingsView() {
  if (!viewHome || !viewSettings) return;
  viewHome.classList.add("slide-left");
  viewHome.hidden = true;
  viewSettings.hidden = false;
  requestAnimationFrame(() => {
    viewSettings.classList.remove("slide-right");
    if (backToHomeBtn) backToHomeBtn.focus();
  });
}

function showHomeView() {
  if (!viewHome || !viewSettings) return;
  viewSettings.classList.add("slide-right");
  viewSettings.hidden = true;
  viewHome.hidden = false;
  requestAnimationFrame(() => {
    viewHome.classList.remove("slide-left");
    if (openSettingsBtn) openSettingsBtn.focus();
  });
}

if (openSettingsBtn) openSettingsBtn.addEventListener("click", showSettingsView);
if (backToHomeBtn) backToHomeBtn.addEventListener("click", showHomeView);
if (heroSignInBtn) {
  heroSignInBtn.addEventListener("click", () => {
    showSettingsView();
    setTimeout(() => {
      const emailInput = $("email");
      if (emailInput) emailInput.focus();
    }, 150);
  });
}

// Keyboard navigation between views
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (viewSettings && !viewSettings.hidden) {
      e.preventDefault();
      showHomeView();
    }
  }
});

// ---------- Theme Management (Dark / Light / Auto) ----------
const themeToggleBtn = $("themeToggleBtn");
const themeIconSun = $("themeIconSun");
const themeIconMoon = $("themeIconMoon");
const themeSegmentedControl = $("themeSegmentedControl");
let currentTheme = "system";

function applyTheme(theme) {
  currentTheme = theme || "system";
  let effective = currentTheme;
  if (effective === "system") {
    effective = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  if (effective === "light") {
    document.documentElement.setAttribute("data-theme", "light");
    if (themeIconSun) themeIconSun.style.display = "block";
    if (themeIconMoon) themeIconMoon.style.display = "none";
  } else {
    document.documentElement.setAttribute("data-theme", "dark");
    if (themeIconSun) themeIconSun.style.display = "none";
    if (themeIconMoon) themeIconMoon.style.display = "block";
  }

  if (themeSegmentedControl) {
    const buttons = themeSegmentedControl.querySelectorAll(".segment-btn");
    buttons.forEach((btn) => {
      const isSel = btn.dataset.themeVal === currentTheme;
      btn.classList.toggle("active", isSel);
      btn.setAttribute("aria-checked", isSel ? "true" : "false");
    });
  }

  chrome.storage.local.set({ theme: currentTheme }, () => { if (chrome.runtime.lastError) console.warn('Save error:', chrome.runtime.lastError.message); });
}

function toggleTheme() {
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  applyTheme(isLight ? "dark" : "light");
}

if (themeToggleBtn) {
  themeToggleBtn.addEventListener("click", toggleTheme);
}

if (themeSegmentedControl) {
  themeSegmentedControl.addEventListener("click", (e) => {
    const btn = e.target.closest(".segment-btn");
    if (btn && btn.dataset.themeVal) {
      applyTheme(btn.dataset.themeVal);
    }
  });
}

chrome.storage.local.get({ theme: "system" }, (res) => {
  applyTheme(res.theme || "system");
});

if (window.matchMedia) {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (currentTheme === "system") applyTheme("system");
  });
}

// ---------- Master On/Off Switch ----------
function updateEnabledUI(isEnabled) {
  const homeBody = $("homeBody");
  const disabledBanner = $("disabledBanner");
  if (homeBody) homeBody.classList.toggle("is-disabled", !isEnabled);
  if (disabledBanner) disabledBanner.classList.toggle("show", !isEnabled);
}

// ---------- Segmented Control for Save Mode ----------
const SAVE_MODE_HELPERS = {
  manual: "Click Save on any translation card to save",
  subtitles_only: "Auto-saves words clicked in video subtitles",
  auto: "Automatically saves every translated word",
};

function updateSaveModeUI(mode) {
  const normalized = mode === "auto" || mode === "subtitles_only" ? mode : "manual";
  const segmentBtns = document.querySelectorAll("[data-mode]");
  segmentBtns.forEach((btn) => {
    const isActive = btn.dataset.mode === normalized;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-checked", String(isActive));
  });

  const helper = $("saveModeHelper");
  if (helper) {
    helper.textContent = SAVE_MODE_HELPERS[normalized] || SAVE_MODE_HELPERS.manual;
  }

  const legacySelect = $("translateSaveMode");
  if (legacySelect) legacySelect.value = normalized;
}

document.querySelectorAll(".segment-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const mode = btn.dataset.mode;
    updateSaveModeUI(mode);
    chrome.storage.sync.set({
      translateSaveMode: mode,
      saveWords: mode !== "manual",
    });
  });
});

// ---------- Sync Status Indicator ----------
function updateSyncStatusUI({ syncing = false, offline = false, pending = 0, lastSync = null }) {
  const dot = $("syncDot");
  const text = $("syncText");
  const container = $("syncStatus");
  if (!dot || !text) return;

  dot.className = "sync-dot";

  if (syncing) {
    dot.classList.add("syncing");
    text.textContent = "Syncing…";
    if (container) container.title = "Synchronizing words with your WordTap account…";
  } else if (offline) {
    dot.classList.add("offline");
    text.textContent = "Offline · will sync later";
    if (container) container.title = "Could not connect to WordTap. Saved words will sync automatically once online.";
  } else if (pending > 0) {
    dot.classList.add("queued");
    text.textContent = `${pending} waiting to sync`;
    if (container) container.title = `${pending} ${pending === 1 ? "word is" : "words are"} queued to sync with your account.`;
  } else {
    text.textContent = "Synced just now";
    if (container) container.title = "All saved words are safely backed up to your WordTap cloud account.";
  }
}

// ---------- Settings Initialization ----------
const DEFAULTS = {
  enabled: true,
  saveWords: false,
  translateSaveMode: "manual",
  targetLang: "ar",
  selectionMode: "immediate",
  translationProvider: "google",
  speechRate: 0.92,
  voiceGender: "male",
  voiceTone: "soft",
  voiceURI: "",
};

chrome.storage.sync.get(DEFAULTS, (s) => {
  const isEnabled = s.enabled !== false;
  if ($("enabled")) $("enabled").checked = isEnabled;
  updateEnabledUI(isEnabled);

  const mode = s.translateSaveMode || (s.saveWords ? "auto" : "manual");
  updateSaveModeUI(mode);

  if ($("lang")) $("lang").value = s.targetLang || "ar";
  if ($("selectionMode")) $("selectionMode").value = s.selectionMode || "immediate";
  if ($("translationProvider")) $("translationProvider").value = s.translationProvider || "google";
});

if ($("enabled")) {
  $("enabled").addEventListener("change", (e) => {
    const isChecked = e.target.checked;
    updateEnabledUI(isChecked);
    chrome.storage.sync.set({ enabled: isChecked });
  });
}

if ($("lang")) {
  $("lang").addEventListener("change", (e) => chrome.storage.sync.set({ targetLang: e.target.value }));
}

if ($("selectionMode")) {
  $("selectionMode").addEventListener("change", (e) =>
    chrome.storage.sync.set({ selectionMode: e.target.value })
  );
}


if ($("translationProvider")) {
  $("translationProvider").addEventListener("change", (e) =>
    chrome.storage.sync.set({ translationProvider: e.target.value })
  );
}

if ($("openOptionsBtn")) {
  $("openOptionsBtn").addEventListener("click", () => {
    if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
    else window.open(chrome.runtime.getURL("options.html"));
  });
}

// Screen OCR Action
if ($("ocrCaptureBtn")) {
  $("ocrCaptureBtn").addEventListener("click", () => {
    chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (tab && tab.id) {
        safeSendMessage({
          type: "ocr:start-tab",
          tabId: tab.id,
        }, () => {});
      }
      setTimeout(() => window.close(), 100);
    });
  });
}

// ---------- Account & Hero State ----------
const panels = ["acctLoading", "acctUnconfigured", "signInForm", "signedIn"];
function showPanel(name) {
  for (const id of panels) {
    const el = $(id);
    if (el) el.hidden = id !== name;
  }
}

async function renderAccount(s) {
  let webUrl;
  try { webUrl = await getWebsiteUrl(); } catch (_) { webUrl = CONFIG?.WEBSITE_URL || ''; }
  if ($("signUpLink")) $("signUpLink").href = webUrl + "/signup";
  if ($("openSite")) $("openSite").href = webUrl + "/practice";
  if ($("viewAllWordsLink")) $("viewAllWordsLink").href = webUrl + "/words";
  if ($("logoLink")) $("logoLink").href = webUrl;

  const heroSignedIn = $("heroSignedInState");
  const heroSignedOut = $("heroSignedOutState");

  if (!s || !s.ok) {
    // A temporarily unavailable worker does not mean the user signed out.
    updateSyncStatusUI({ offline: true });
    return;
  }

  if (!s.configured) {
    showPanel("acctUnconfigured");
    if (heroSignedIn) heroSignedIn.hidden = true;
    if (heroSignedOut) heroSignedOut.hidden = false;
    updateSyncStatusUI({ offline: false, pending: s.pending || 0 });
    return;
  }

  if (!s.signedIn) {
    showPanel("signInForm");
    if (heroSignedIn) heroSignedIn.hidden = true;
    if (heroSignedOut) heroSignedOut.hidden = false;
    updateSyncStatusUI({ offline: false, pending: s.pending || 0 });
    return;
  }

  // Signed in!
  if (heroSignedIn) heroSignedIn.hidden = false;
  if (heroSignedOut) heroSignedOut.hidden = true;

  if ($("who")) $("who").textContent = s.email;

  // Fetch real study stats (due, streak, XP) from WordTap backend
  send({ type: "stats:get" }).then((st) => {
    const dueCountEl = $("heroDueCount");
    const dueLabelEl = $("heroDueLabel");
    const practiceBtn = $("openSite");
    const streakEl = $("heroStreakText");
    const xpEl = $("heroXpText");
    const studyBadge = $("studyBadge");

    if (st && st.ok) {
      updateSyncStatusUI({ pending: s.pending || 0 });
      const due = typeof st.due === "number" ? st.due : 0;
      const streak = typeof st.streak === "number" ? st.streak : 0;
      const xp = typeof st.xp === "number" ? st.xp : 0;

      if (dueCountEl) dueCountEl.textContent = String(due);
      if (streakEl) streakEl.textContent = `${streak}-day streak`;
      if (xpEl) xpEl.textContent = `${xp} XP`;

      if (due > 0) {
        if (dueLabelEl) dueLabelEl.textContent = due === 1 ? "word due today" : "words due today";
        if (practiceBtn) {
          practiceBtn.textContent = "Practice now →";
          practiceBtn.className = "btn btn-primary btn-block";
        }
      } else {
        if (dueLabelEl) dueLabelEl.textContent = "You're all caught up!";
        if (practiceBtn) {
          practiceBtn.textContent = "Review words anyway";
          practiceBtn.className = "btn btn-secondary btn-block";
        }
      }

      if (studyBadge) {
        const parts = [
          `${due} due today`,
          streak > 0 ? `${streak}-day streak` : null,
          `${xp} XP`,
        ].filter(Boolean);
        studyBadge.textContent = parts.join(" · ");
        studyBadge.hidden = false;
      }
    } else {
      if (dueLabelEl) dueLabelEl.textContent = "Connection interrupted — retrying";
      updateSyncStatusUI({ offline: true });
      if (studyBadge) studyBadge.hidden = true;
    }
  });

  const pending = typeof s.pending === "number" ? s.pending : 0;
  if ($("syncLine")) {
    $("syncLine").textContent =
      pending === 0
        ? "All saved words are backed up to your account."
        : `${pending} ${pending === 1 ? "word is" : "words are"} waiting to sync.`;
  }
  if ($("syncError")) $("syncError").hidden = true;

  updateSyncStatusUI({ pending });
  showPanel("signedIn");
}

async function refreshAccount() {
  renderAccount(await send({ type: "auth:status" }));
}

// Google Sign In
if ($("googleSignInBtn")) {
  $("googleSignInBtn").addEventListener("click", async () => {
    const btn = $("googleSignInBtn");
    const label = btn.querySelector("span");
    btn.disabled = true;
    if (label) label.textContent = "Signing in with Google…";
    if ($("authError")) $("authError").hidden = true;

    const res = await send({ type: "auth:signInGoogle" });

    btn.disabled = false;
    if (label) label.textContent = "Continue with Google";
    if (!res || !res.ok) {
      if ($("authError")) {
        $("authError").textContent = (res && res.error) || "Google sign-in failed. Please try again.";
        $("authError").hidden = false;
      }
      return;
    }
    renderAccount(res);
    loadWords();
    showHomeView();
  });
}

// Sign In Form Submission
if ($("signInForm")) {
  $("signInForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("signInBtn");
    btn.disabled = true;
    btn.textContent = "Signing in…";
    if ($("authError")) $("authError").hidden = true;

    const res = await send({
      type: "auth:signIn",
      email: $("email").value.trim(),
      password: $("password").value,
    });

    btn.disabled = false;
    btn.textContent = "Sign in";
    if (!res || !res.ok) {
      if ($("authError")) {
        $("authError").textContent = (res && res.error) || "Could not sign in. Check your credentials and try again.";
        $("authError").hidden = false;
      }
      return;
    }
    if ($("password")) $("password").value = "";
    renderAccount(res);
    loadWords();
    showHomeView();
  });
}

// Password eye visibility toggle
const EYE_OPEN = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
const EYE_CLOSED = '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>';

if ($("pwToggle")) {
  $("pwToggle").addEventListener("click", () => {
    const pw = $("password");
    if (!pw) return;
    const showing = pw.type === "text";
    pw.type = showing ? "password" : "text";
    if ($("eyeIcon")) $("eyeIcon").innerHTML = showing ? EYE_OPEN : EYE_CLOSED;
    $("pwToggle").setAttribute("aria-label", showing ? "Show password" : "Hide password");
  });
}

if ($("signOutBtn")) {
  $("signOutBtn").addEventListener("click", async () => {
    renderAccount(await send({ type: "auth:signOut" }));
  });
}

if ($("syncBtn")) {
  $("syncBtn").addEventListener("click", async () => {
    const btn = $("syncBtn");
    btn.disabled = true;
    btn.textContent = "Syncing…";
    updateSyncStatusUI({ syncing: true });

    const res = await send({ type: "sync" });
    btn.disabled = false;
    btn.textContent = "Sync now";
    renderAccount(res);

    if (res && !res.ok) {
      if ($("syncError")) {
        $("syncError").textContent = res.error || "Could not sync. Try again in a moment.";
        $("syncError").hidden = false;
      }
      updateSyncStatusUI({ offline: true });
    } else {
      updateSyncStatusUI({ pending: 0 });
    }
    loadWords();
  });
}

refreshAccount();
window.addEventListener("online", refreshAccount);
setInterval(refreshAccount, 15000);

// ---------- Saved Words (Device Cache & 5 Recent Display) ----------
let words = {};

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
  zh: "zh-CN",
};

const FEMALE_VOICE_RE = /(\bfemale\b|\bwoman\b|google\s*us\s*english|\b(zira|samantha|katja|victoria|karen|fiona|tessa|helena|hedda|aria|jenny|michelle|emily|olivia|emma|ava|sophia|amira|salma|zeina|fatima|nour|mariam|hazel|charlotte|libby|sonia|hoda|amany|laila|layla|noora|sana|hala|hanan|rana|tala|rama|muna)\b)/i;
const MALE_VOICE_RE = /(\bmale\b|\bman\b|\b(david|george|alex|fred|stefan|daniel|oliver|tarik|shakir|mark|richard|thomas|paul|martin|hans|maged|mehdi|omar|hassan|ali|khalid|naayf|pablo|jorge|alain|guy|james|brian|ryan|tony|hamed|basil|davis)\b)/i;

const SPEECH_DEFAULTS = { speechRate: 0.92, voiceGender: "male", voiceTone: "soft", voiceURI: "" };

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

function entries() {
  return Object.entries(words).sort((a, b) => (b[1].lastSeen || 0) - (a[1].lastSeen || 0));
}

function render() {
  const allRows = entries();
  const totalCount = allRows.length;

  if ($("count")) $("count").textContent = String(totalCount);
  if ($("cacheCountText")) $("cacheCountText").textContent = String(totalCount);
  if ($("confirmWordCount")) $("confirmWordCount").textContent = String(totalCount);

  const list = $("list");
  if (!list) return;
  list.textContent = "";

  if (!totalCount) {
    const emptyCard = document.createElement("div");
    emptyCard.className = "empty-words-card";
    emptyCard.innerHTML = `
      <div class="empty-icon">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
        </svg>
      </div>
      <div class="empty-title">No words saved yet</div>
      <div class="empty-desc">Click any word in video subtitles or select text on any page to translate and save.</div>
    `;
    list.appendChild(emptyCard);
    return;
  }

  // Render ONLY the 5 latest recent words for high performance & clean fit
  const recentRows = allRows.slice(0, 5);

  for (const [key, w] of recentRows) {
    const row = document.createElement("div");
    row.className = "word-row";

    const cleanText = (w.text || "")
      .replace(/::[a-z]{2,5}$/i, "")
      .replace(/[\u200B-\u200F\uFEFF\u2060]/g, "")
      .trim();

    const textCol = document.createElement("div");
    textCol.className = "word-text-col";

    const srcSpan = document.createElement("span");
    srcSpan.className = "word-src";
    srcSpan.textContent = cleanText;
    srcSpan.title = cleanText;

    const trSpan = document.createElement("span");
    trSpan.className = "word-tr";
    trSpan.textContent = w.translation || "";
    trSpan.dir = "auto";
    trSpan.title = w.translation || "";

    textCol.append(srcSpan, trSpan);

    const actions = document.createElement("div");
    actions.className = "word-actions";

    // Audio button
    const spk = document.createElement("button");
    spk.type = "button";
    spk.className = "action-icon-btn spk";
    spk.title = `Pronounce "${cleanText}"`;
    spk.setAttribute("aria-label", `Pronounce ${cleanText}`);
    spk.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
      </svg>
    `;
    spk.addEventListener("click", (e) => {
    e.stopPropagation();
    const code = (/[\u0600-\u06FF]/.test(cleanText) ? "ar" : (w.src && w.src !== "auto" ? w.src : "en")).toLowerCase().slice(0, 2);
    const fallbackRemote = async () => {
      try {
        const res = await send({ type: "tts:speak", text: cleanText, lang: code });
        if (res && res.ok && res.dataUrl) {
          const audio = new Audio(res.dataUrl);
          audio.onended = () => spk.classList.remove("speaking");
          audio.onerror = () => spk.classList.remove("speaking");
          await audio.play();
          return;
        }
      } catch (_) {}
      spk.classList.remove("speaking");
    };

    spk.classList.add("speaking");
    const onEnd = () => spk.classList.remove("speaking");
    const onFallback = () => { void fallbackRemote(); };

    if (!("speechSynthesis" in window)) {
      void fallbackRemote();
      return;
    }
    try {
      chrome.storage.sync.get(SPEECH_DEFAULTS, (stored) => {
        const prefs = {
          rate: stored && typeof stored.speechRate === "number" ? stored.speechRate : 0.92,
          gender: (stored && stored.voiceGender) || "male",
          tone: (stored && stored.voiceTone) || "soft",
          voiceURI: (stored && stored.voiceURI) || "",
        };
        withBestVoice(cleanText, code, prefs, onEnd, onFallback);
      });
    } catch (_) {
      withBestVoice(cleanText, code, { rate: 0.92, gender: "female", tone: "soft", voiceURI: "" }, onEnd, onFallback);
    }
    });

    // Delete button (reveals on hover/focus)
    const del = document.createElement("button");
    del.type = "button";
    del.className = "action-icon-btn del-btn";
    del.title = `Delete "${cleanText}"`;
    del.setAttribute("aria-label", `Delete word ${cleanText}`);
    del.innerHTML = `
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
      </svg>
    `;
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      const targetText = w.text;
      const targetSrc = w.src;
      const targetLang = w.lang;
      safeSendMessage({
        type: "word:delete",
        text: targetText,
        srcLang: targetSrc,
        targetLang: targetLang,
      }, () => {});
    });

    actions.append(spk, del);
    row.append(textCol, actions);
    list.appendChild(row);
  }
}

function loadWords() {
  chrome.storage.local.get({ words: {} }, (v) => {
    words = v.words || {};
    render();
  });
}
loadWords();

// Storage change listener
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.translationProvider && $("translationProvider")) {
    $("translationProvider").value = changes.translationProvider.newValue || "google";
  }
  if (area === "local" && changes.words) {
    words = changes.words.newValue || {};
    render();
  }
  if (area === "local" && (changes.words || changes.session)) refreshAccount();
  if (area === "sync" && changes.enabled) {
    if ($("enabled")) $("enabled").checked = changes.enabled.newValue !== false;
    updateEnabledUI(changes.enabled.newValue !== false);
  }
  if (area === "sync" && changes.translateSaveMode) {
    updateSaveModeUI(changes.translateSaveMode.newValue);
  }
});

// ---------- Device Cache Clearing with Inline Confirmation ----------
const clearBtn = $("clearBtn");
const clearConfirmBox = $("clearConfirmBox");
const cancelClearBtn = $("cancelClearBtn");
const confirmClearBtn = $("confirmClearBtn");

if (clearBtn && clearConfirmBox) {
  clearBtn.addEventListener("click", () => {
    if (!Object.keys(words).length) return;
    clearConfirmBox.hidden = false;
  });
}

if (cancelClearBtn && clearConfirmBox) {
  cancelClearBtn.addEventListener("click", () => {
    clearConfirmBox.hidden = true;
  });
}

if (confirmClearBtn && clearConfirmBox) {
  confirmClearBtn.addEventListener("click", () => {
    safeSendMessage({ type: "words:clear-local" }, () => {
      clearConfirmBox.hidden = true;
    });
  });
}

// Legacy clear button fallback
if ($("clear")) {
  $("clear").addEventListener("click", () => {
    if (clearBtn) clearBtn.click();
  });
}

// ---------- CSV Export with UTF-8 BOM ----------
if ($("export")) {
  $("export").addEventListener("click", () => {
    const rows = Object.values(words).sort((a, b) => (a.firstSeen || 0) - (b.firstSeen || 0));
    if (!rows.length) return;
    const esc = (s) => '"' + String(s ?? "").replace(/"/g, '""') + '"';
    const csv =
      "word,translation,from,to,times,first_seen,source\n" +
      rows
        .map((w) =>
          [
            w.text,
            w.translation,
            w.src,
            w.lang,
            w.count,
            w.firstSeen ? new Date(w.firstSeen).toISOString() : "",
            w.title || "",
          ]
            .map(esc)
            .join(",")
        )
        .join("\n");
    // BOM (\uFEFF) so Excel displays Arabic glyphs properly
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "saved-words.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  });
}

// ---------- Subtitle Health Telemetry Display ----------
function updateSubtitleHealthUI() {
  const badge = $("subtitleHealthStatusBadge");
  const details = $("subtitleHealthDetails");
  if (!badge || !details) return;

  safeSendMessage({ type: "telemetry:get-health" }, (res) => {
    if (!res || !res.ok || !res.health) return;
    const healthMap = res.health;
    const platforms = Object.keys(healthMap);
    if (!platforms.length) return;

    const degraded = platforms.filter(
      (p) => healthMap[p].status === "canvas_or_broken_dom"
    );

    if (degraded.length > 0) {
      badge.textContent = `${degraded.join(", ").toUpperCase()}: Alt+S Fallback`;
      badge.style.background = "rgba(234, 179, 8, 0.2)";
      badge.style.color = "#eab308";
      details.innerHTML = `Canvas/DRM subtitles detected on <strong style="color:var(--text);">${degraded.join(", ")}</strong>. Press <strong style="color:var(--text);">Alt+S</strong> or click Screen OCR to translate instantly.`;
    } else {
      badge.textContent = "DOM Active (Healthy)";
      badge.style.background = "rgba(250, 204, 59, 0.15)";
      badge.style.color = "#facc3b";
      details.textContent = "DOM subtitle selectors are operating normally across streaming platforms.";
    }
  });
}

updateSubtitleHealthUI();

// ---------- Quick Word Translation in Popup (URL ?word= or Active Selection) ----------
async function handleQuickTranslate(text) {
  if (!text) return;
  const clean = text.trim();
  if (!clean || clean.length > 250) return;

  const card = $("quickTranslateCard");
  const wordEl = $("qtWord");
  const posEl = $("qtPos");
  const trEl = $("qtTranslation");
  const audioBtn = $("qtAudioBtn");
  const saveBtn = $("qtSaveBtn");
  const statusEl = $("qtSaveStatus");

  if (!card || !wordEl || !trEl) return;
  card.style.display = "block";
  wordEl.textContent = clean;
  wordEl.title = clean;
  trEl.textContent = "Translating…";
  if (posEl) posEl.style.display = "none";
  if (statusEl) statusEl.textContent = "";
  if (saveBtn) { saveBtn.disabled = true; saveBtn.onclick = null; }

  const s = await chrome.storage.sync.get({ targetLang: "ar", translateSaveMode: "manual", saveWords: false }).catch(() => ({}));
  const target = s.targetLang || "ar";

  safeSendMessage({ type: "translate", text: clean, target, srcLang: "auto" }, (res) => {
    if (wordEl.textContent !== clean) return;
    if (!res || !res.ok) {
      trEl.textContent = "Translation unavailable";
      return;
    }
    const translated = res.text || res.translation;
    if (!translated) { trEl.textContent = "Translation unavailable — try again"; return; }
    trEl.textContent = translated;
    if (res.pos && posEl) {
      posEl.textContent = res.pos;
      posEl.style.display = "inline-block";
    }

    const srcLang = res.src || "en";

    if (audioBtn) {
      audioBtn.onclick = async () => {
        audioBtn.classList.add("speaking");
        try {
          const ttsRes = await send({ type: "tts:speak", text: clean, lang: srcLang });
          if (ttsRes && ttsRes.ok && ttsRes.dataUrl) {
            const audio = new Audio(ttsRes.dataUrl);
            audio.onended = () => audioBtn.classList.remove("speaking");
            audio.onerror = () => audioBtn.classList.remove("speaking");
            audio.play().catch(() => audioBtn.classList.remove("speaking"));
          } else {
            audioBtn.classList.remove("speaking");
          }
        } catch (_) {
          audioBtn.classList.remove("speaking");
        }
      };
    }

    const shouldAutoSave = s.translateSaveMode ? s.translateSaveMode === "auto" : s.saveWords === true;
    if (shouldAutoSave) {
      safeSendMessage({
        type: "words:save",
        entry: {
          text: clean,
          translation: translated,
          src: srcLang,
          lang: target,
          source: "selection",
        },
      });
      if (statusEl) statusEl.textContent = "✓ Saved to WordTap";
      if (saveBtn) {
        saveBtn.textContent = "✓ Saved";
        saveBtn.disabled = true;
      }
    } else {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save Word";
        saveBtn.onclick = () => {
          safeSendMessage({
            type: "words:save",
            entry: {
              text: clean,
              translation: translated,
              src: srcLang,
              lang: target,
              source: "selection",
            },
          });
          saveBtn.textContent = "✓ Saved";
          saveBtn.disabled = true;
          if (statusEl) statusEl.textContent = "✓ Saved to WordTap";
        };
      }
    }
  });
}

// Wire up the Instant Lookup search input in popup
const lookupInput = $("instantLookupInput");
const lookupBtn = $("instantLookupBtn");
if (lookupInput) {
  const triggerLookup = () => {
    const val = lookupInput.value.trim();
    if (val) handleQuickTranslate(val);
  };
  lookupInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      triggerLookup();
    }
  });
  if (lookupBtn) lookupBtn.addEventListener("click", triggerLookup);
}

// ---------- PDF Tab Detection & "Read with WordTap" Banner ----------
function checkPdfTab(tab) {
  const pdfBanner = $("pdfBanner");
  if (!pdfBanner) return;

  const url = tab && tab.url ? tab.url : "";
  const isPdf = /\.pdf($|[?#])/i.test(url) || url.includes("pdf_viewer/viewer.html");

  if (!isPdf || !tab?.id) {
    pdfBanner.style.display = "none";
    return;
  }

  pdfBanner.style.display = "flex";
  const readBtn = $("readWithWordTapBtn");
  const actionArea = $("pdfActionArea");
  const fileNotice = $("pdfFileAccessNotice");
  const enableAccessBtn = $("enableFileAccessBtn");

  // If already in WordTap reader, indicate active reader mode
  if (url.includes("pdf_viewer/viewer.html")) {
    if (readBtn) {
      readBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg><span>Currently reading in WordTap</span>`;
      readBtn.disabled = true;
      readBtn.style.opacity = "0.75";
    }
    return;
  }

  if (url.startsWith("file://") && chrome.extension && chrome.extension.isAllowedFileSchemeAccess) {
    chrome.extension.isAllowedFileSchemeAccess((isAllowed) => {
      if (!isAllowed) {
        if (actionArea) actionArea.style.display = "none";
        if (fileNotice) fileNotice.style.display = "block";
        if (enableAccessBtn) {
          enableAccessBtn.onclick = () => {
            chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
          };
        }
      } else {
        setupReadButton();
      }
    });
  } else {
    setupReadButton();
  }

  function setupReadButton() {
    if (actionArea) actionArea.style.display = "block";
    if (fileNotice) fileNotice.style.display = "none";
    if (readBtn) {
      readBtn.disabled = false;
      readBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg><span>Read with WordTap</span>`;
      readBtn.onclick = () => {
        const viewerUrl =
          chrome.runtime.getURL("pdf_viewer/viewer.html") +
          "?file=" +
          encodeURIComponent(normalizePdfUrl(tab.url));
        chrome.tabs.update(tab.id, { url: viewerUrl });
        window.close();
      };
    }
  }
}

const urlParams = new URLSearchParams(window.location.search);
const initialQuery = urlParams.get("word") || urlParams.get("q");
if (initialQuery) {
  handleQuickTranslate(initialQuery);
} else {
chrome.tabs?.query({ active: true, currentWindow: true }, async (tabs) => {
  const tab = tabs && tabs[0];
  if (tab) checkPdfTab(tab);

  if (!tab?.id || !chrome.scripting) return;
  // Don't attempt executeScript on chrome:// or chrome-extension:// tabs
  const tabUrl = (tab.url || "").toLowerCase();
  if (tabUrl.startsWith("chrome://") || tabUrl.startsWith("chrome-extension://")) return;

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection()?.toString() || "",
    });
    const selected = results && results[0] && results[0].result ? results[0].result.trim() : "";
    if (selected && selected.length > 0 && selected.length < 150) {
      handleQuickTranslate(selected);
    }
  } catch (_) {}
});
}
