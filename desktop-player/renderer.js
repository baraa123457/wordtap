Warning: truncated output (original token count: 54657)
Total output lines: 5535

// WordTap VLC Media Player - Core Renderer Script
(() => {
  const SUPABASE_URL = "https://vjjilwbhvoxfigrokqch.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_YzMg6sNWjpwwfP2T-apa-Q_c3EHVBNa";
  const WEBSITE_URL = "https://wordtap.tech";

  const ICON_STAR_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
  const ICON_CHECK_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

  // Elements
  const appContainer = document.getElementById('app-container');
  const topVlcMenu = document.getElementById('top-vlc-menu');
  const vlcBottomBar = document.getElementById('vlc-bottom-bar');
  const video = document.getElementById('main-video');
  const dropZone = document.getElementById('drop-zone');
  const subtitleContainer = document.getElementById('subtitle-container');
  const wordPopover = document.getElementById('word-popover');
  const toastEl = document.getElementById('toast');
  const audioUnmuteBanner = document.getElementById('audio-unmute-banner');
  const compatibleAudio = document.getElementById('compatible-audio');

  // VLsub OpenSubtitles Elements
  const vlsubModal = document.getElementById('vlsub-modal');
  const btnCloseVlsub = document.getElementById('btn-close-vlsub');
  const btnCloseVlsubFooter = document.getElementById('btn-vlsub-close-footer');
  const vlsubLangSelect = document.getElementById('vlsub-lang-select');
  const vlsubTitleInput = document.getElementById('vlsub-title-input');
  const vlsubSeasonInput = document.getElementById('vlsub-season-input');
  const vlsubEpisodeInput = document.getElementById('vlsub-episode-input');
  const btnVlsubSearchHash = document.getElementById('btn-vlsub-search-hash');
  const btnVlsubSearchName = document.getElementById('btn-vlsub-search-name');
  const vlsubSpinner = document.getElementById('vlsub-spinner');
  const vlsubResultsTbody = document.getElementById('vlsub-results-tbody');
  const vlsubStatusText = document.getElementById('vlsub-status-text');
  const btnVlsubDownload = document.getElementById('btn-vlsub-download');

  // Menu Dropdown Specific Actions
  const menuItemVlsub = document.getElementById('menu-item-vlsub');
  const menuItemSubVlsub = document.getElementById('menu-item-sub-vlsub');
  const menuItemAudioFix = document.getElementById('menu-item-audio-fix');

  // VLC Controls
  const btnPlayPause = document.getElementById('btn-play-pause');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');
  const btnStop = document.getElementById('btn-stop');
  const btnReplayLine = document.getElementById('btn-replay-line');
  const btnSeekBack = document.getElementById('btn-seek-back');
  const btnSeekFwd = document.getElementById('btn-seek-fwd');
  const currentTimeEl = document.getElementById('current-time');
  const totalDurationEl = document.getElementById('total-duration');
  const scrubberContainer = document.getElementById('scrubber-container');
  const scrubberPlayed = document.getElementById('scrubber-played');
  const scrubberThumb = document.getElementById('scrubber-thumb');
  const timeTooltip = document.getElementById('time-tooltip');
  const speedGroup = document.getElementById('speed-group');
  const speedSlider = document.getElementById('speed-slider');
  const btnSpeedMinus = document.getElementById('btn-speed-minus');
  const btnSpeedPlus = document.getElementById('btn-speed-plus');
  const btnSpeed = document.getElementById('btn-speed');
  const btnToggleSub = document.getElementById('btn-toggle-sub');
  const btnMute = document.getElementById('btn-mute');
  const iconVolHigh = document.getElementById('icon-vol-high');
  const iconVolMute = document.getElementById('icon-vol-mute');
  const volumeSlider = document.getElementById('volume-slider');
  const volumePercentLabel = document.getElementById('volume-percent-label');
  const btnFullscreen = document.getElementById('btn-fullscreen');
  const iconFsEnter = document.getElementById('icon-fs-enter');
  const iconFsExit = document.getElementById('icon-fs-exit');

  // Menu Bar Controls
  const btnOpenVideo = document.getElementById('btn-open-video');
  const btnOpenSub = document.getElementById('btn-open-sub');
  const btnSubFont = document.getElementById('btn-sub-font');
  const btnSubSize = document.getElementById('btn-sub-size');
  const btnHelp = document.getElementById('btn-help');
  const btnSyncMinus = document.getElementById('btn-sync-minus');
  const btnSyncPlus = document.getElementById('btn-sync-plus');
  const syncDelayText = document.getElementById('sync-delay-text');
  const btnSplashOpenVideo = document.getElementById('btn-splash-open-video');
  const btnSavedWords = document.getElementById('btn-saved-words');
  const savedWordsCount = document.getElementById('saved-words-count');
  const btnAccount = document.getElementById('btn-account');
  const accountStatusDot = document.getElementById('account-status-dot');
  const accountLabel = document.getElementById('account-label');

  // Popover elements
  const popoverWordText = document.getElementById('popover-word-text');
  const popoverWordPos = document.getElementById('popover-word-pos');
  const popoverBtnAudio = document.getElementById('popover-btn-audio');
  const popoverTranslationAr = document.getElementById('popover-translation-ar');
  const popoverContextBox = document.getElementById('popover-context-box');
  const popoverBtnSave = document.getElementById('popover-btn-save');
  const popoverFooterText = document.getElementById('popover-footer-text');

  // Extension Word Saving Mode & Options Elements
  const btnModeManual = document.getElementById('btn-mode-manual');
  const btnModeSubs = document.getElementById('btn-mode-subs');
  const btnModeAuto = document.getElementById('btn-mode-auto');
  const saveModeHelper = document.getElementById('save-mode-helper');
  const optTargetLang = document.getElementById('opt-target-lang');
  const optTranslationProvider = document.getElementById('opt-translation-provider');
  const chkPauseOnClick = document.getElementById('chk-pause-on-click');
  const menuItemOptions = document.getElementById('menu-item-options');

  // Theme Toggle Elements
  const btnThemeToggle = document.getElementById('btn-theme-toggle');
  const themeIconSun = document.getElementById('theme-icon-sun');
  const themeIconMoon = document.getElementById('theme-icon-moon');
  const themeLabel = document.getElementById('theme-label');
  const menuItemThemeToggle = document.getElementById('menu-item-theme-toggle');
  const menuThemeText = document.getElementById('menu-theme-text');
  const btnThemeDark = document.getElementById('btn-theme-dark');
  const btnThemeLight = document.getElementById('btn-theme-light');
  const btnThemeSystem = document.getElementById('btn-theme-system');
  let currentTheme = 'dark';

  // Mandatory Login Gate Elements
  const authGateScreen = document.getElementById('auth-gate-screen');
  const gateLoginForm = document.getElementById('gate-login-form');
  const gateEmail = document.getElementById('gate-email');
  const gatePassword = document.getElementById('gate-password');
  const gateAuthError = document.getElementById('gate-auth-error');
  const btnGateSignin = document.getElementById('btn-gate-signin');
  const btnGateGoogle = document.getElementById('btn-gate-google');
  const gateGoogleText = document.getElementById('gate-google-text');
  const btnGateOffline = document.getElementById('btn-gate-offline');
  const btnGatePasteKey = document.getElementById('btn-gate-paste-key');
  const btnGateCreateAcc = document.getElementById('btn-gate-create-acc');

  // Modals
  const helpModal = document.getElementById('help-modal');
  const btnCloseHelp = document.getElementById('btn-close-help');
  const accountModal = document.getElementById('account-modal');
  const btnCloseAccountModal = document.getElementById('btn-close-account-modal');
  const accountLoggedOutView = document.getElementById('account-logged-out-view');
  const accountLoggedInView = document.getElementById('account-logged-in-view');
  const accountUserEmail = document.getElementById('account-user-email');
  const accountAvatarDot = document.getElementById('account-avatar-dot');
  const accountSyncSubtitle = document.getElementById('account-sync-subtitle');
  const accountSyncIcon = document.getElementById('account-sync-icon');
  const accountSyncText = document.getElementById('account-sync-text');
  const authEmailInput = document.getElementById('auth-email');
  const authPasswordInput = document.getElementById('auth-password');
  const btnAuthSignin = document.getElementById('btn-auth-signin');
  const btnAccountGoogle = document.getElementById('btn-account-google');
  const accountGoogleText = document.getElementById('account-google-text');
  const btnAccountPasteKey = document.getElementById('btn-account-paste-key');
  const btnAuthReconnect = document.getElementById('btn-auth-reconnect');
  const btnAuthSignout = document.getElementById('btn-auth-signout');
  const btnOpenWeb = document.getElementById('btn-open-web');

  const savedWordsModal = document.getElementById('saved-words-modal');
  const btnCloseSavedModal = document.getElementById('btn-close-saved-modal');
  const savedWordsListContainer = document.getElementById('saved-words-list-container');
  const btnSavedOpenWeb = document.getElementById('btn-saved-open-web');

  // Subtitle Style & Customization Modal Elements
  const subtitleStyleModal = document.getElementById('subtitle-style-modal');
  const btnCloseSubStyle = document.getElementById('btn-close-sub-style');
  const btnSubApplyClose = document.getElementById('btn-sub-apply-close');
  const btnSubResetDefaults = document.getElementById('btn-sub-reset-defaults');
  const subSelectFont = document.getElementById('sub-select-font');
  const subSizeSlider = document.getElementById('sub-size-slider');
  const subSizeInput = document.getElementById('sub-size-input');
  const subCustomColor = document.getElementById('sub-custom-color');
  const subBgStyleControl = document.getElementById('sub-bg-style-control');
  const subWeightControl = document.getElementById('sub-weight-control');
  const subOffsetSlider = document.getElementById('sub-offset-slider');
  const subOffsetInput = document.getElementById('sub-offset-input');
  const subOffsetValue = document.getElementById('sub-offset-value');
  const subStylePreviewLine = document.getElementById('sub-style-preview-line');
  const btnOpenSubStyleFromOptions = document.getElementById('btn-open-sub-style-from-options');

  // Subtitle Appearance Customization State
  let subCustomSize = 28;
  let subFontFamily = 'Arial, "Trebuchet MS", sans-serif';
  let subTextColor = '#FFFFFF';
  let subBgStyle = 'none'; // 'none' | 'translucent' | 'solid'
  let subFontWeight = '700';
  let subBottomOffset = 46;

  // Subtitle Sizes (Presets)
  const subSizes = [
    { label: '22px', cls: 'sub-size-compact', size: 22 },
    { label: '28px', cls: 'sub-size-standard', size: 28 },
    { label: '31px', cls: 'sub-size-medium', size: 31 },
    { label: '36px', cls: 'sub-size-large', size: 36 },
    { label: '44px', cls: 'sub-size-cinema', size: 44 }
  ];
  let currentSubSizeIdx = 1;

  // State
  let cues = [];
  let currentCue = null;
  let activeCueIdx = -1;
  let subtitleDelayMs = 0;
  let subtitlesVisible = true;
  let activeWordData = null;
  let resumeVideoAfterPopover = false;
  let isScrubbing = false;
  let scrubTarget = 0;
  let sliderSeekPending = false;
  let resumeAfterScrub = false;
  let toastTimer = null;
  let userSession = null;
  let systemSuspended = false;
  let connectionIssue = null; // null | 'offline' | 'suspended' | 'auth_expired'
  let connectionCheckPromise = null;
  let lastConnectionCheckAt = 0;
  let savedWords = [];
  let translateSaveMode = 'subtitles_only'; // 'manual' | 'subtitles_only' | 'auto'
  let pauseOnClick = false; // "dont stop the film when i click on word"
  let targetLang = 'ar';
  let translationProvider = 'google';
  let sourceLang = 'en';
  const optSourceLang = document.getElementById('opt-source-lang');
  let popoverHideTimer = null;
  const offlinePackButton = document.getElementById('btn-offline-pack');
  const offlinePackStatus = document.getElementById('offline-pack-status');
  let offlinePackDownloading = false;
  let offlinePackCheck = 0;
  let offlineReadyPair = null;
  async function updateOfflinePackStatus() {
    if (!offlinePackButton || offlinePackDownloading) return;
    const check = ++offlinePackCheck;
    const language = targetLang;
    const source = sourceLang;
    offlinePackButton.disabled = true;
    if (source === 'auto') {
      offlinePackButton.textContent = 'Download pack';
      offlinePackStatus.textContent = 'Select a subtitle language to download a pack.';
      return;
    }
    offlinePackButton.textContent = 'Checking…';
    offlinePackStatus.textContent = 'Checking offline translation for this language pair.';
    const result = await window.WordTapAPI.offlineStatus(language, source).catch(() => ({ready:false}));
    if (check !== offlinePackCheck || offlinePackDownloading || language !== targetLang || source !== sourceLang) return;
    offlineReadyPair = result.ready ? [source, language] : null;
    offlinePackButton.disabled = result.ready || !navigator.onLine;
    offlinePackButton.textContent = result.ready ? 'Ready' : 'Download pack';
    offlinePackStatus.textContent = result.ready ? 'Offline translation ready for this language pair.' : 'Download once while online (Python 3.11 recommended).';
  }
  offlinePackButton?.addEventListener('click', async () => {
    if (offlinePackDownloading || !navigator.onLine) return;
    offlinePackDownloading = true;
    offlinePackButton.disabled = true; offlinePackButton.textContent = 'Downloading...';
    offlinePackStatus.textContent = 'Installing local translation engine and language model. Keep WordTap open.';
    try {
      const result = await window.WordTapAPI.installOfflinePack(targetLang, sourceLang);
      offlinePackStatus.textContent = result.ok ? 'Language pack ready.' : result.error;
      if (!result.ok) showToast(result.error);
    } catch { offlinePackStatus.textContent = 'Download failed. Please retry online.'; }
    finally { offlinePackDownloading = false; updateOfflinePackStatus(); }
  });

  // Persistent client-side translation cache
  const translationCache = new Map();
  try {
    const rawCache = localStorage.getItem('wt_translation_cache');
    if (rawCache) {
      const parsed = JSON.parse(rawCache);
      for (const [k, v] of Object.entries(parsed)) {
        if (k && v && typeof v === 'object') translationCache.set(k, v);
      }
    }
  } catch (_) {}

  const { subtitleTokens, isSubtitleWord } = window.WordTapSubtitleTranslation;
  const translationKey = (text, target, source) => `${translationProvider === 'google' ? '' : translationProvider + '|'}${source}|${target}|${text.trim()}`;
  function isOfflinePackReady() {
    return offlineReadyPair?.[0] === sourceLang && offlineReadyPair[1] === targetLang;
  }

  let persistDesktopCacheTimer = null;
  function persistDesktopTranslation(key, val) {
    if (translationCache.size > 2000) translationCache.delete(translationCache.keys().next().value);
    translationCache.set(key, val);

    if (!persistDesktopCacheTimer) {
      persistDesktopCacheTimer = setTimeout(() => {
        persistDesktopCacheTimer = null;
        try {
          const obj = Object.fromEntries(Array.from(translationCache.entries()).slice(-1000));
          localStorage.setItem('wt_translation_cache', JSON.stringify(obj));
        } catch (_) {}
      }, 2000);
    }
  }
  const speeds = [0.75, 1.0, 1.25, 1.5, 2.0];
  let currentSpeedIndex = 1;

  function setPlaybackSpeed(speed, showMessage = true) {
    if (isNaN(speed)) return;
    const clamped = Math.min(3.0, Math.max(0.25, Math.round(speed * 100) / 100));
    video.playbackRate = clamped;
    if (isAudioTranscoded && compatibleAudio && compatibleAudio.src) {
      compatibleAudio.playbackRate = clamped;
    }
    if (speedSlider) {
      speedSlider.value = clamped;
    }
    if (btnSpeed) {
      const formatted = clamped.toFixed(clamped % 1 === 0 ? 1 : (Math.round(clamped * 10) === clamped * 10 ? 1 : 2));
      btnSpeed.textContent = `${formatted}x`;
      if (clamped !== 1.0) {
        btnSpeed.style.color = 'var(--subtitle, #facc15)';
        btnSpeed.style.borderColor = 'rgba(250, 204, 59, 0.4)';
      } else {
        btnSpeed.style.color = '#FFFFFF';
        btnSpeed.style.borderColor = 'rgba(255, 255, 255, 0.15)';
      }
    }
    if (showMessage) {
      const formatted = clamped.toFixed(clamped % 1 === 0 ? 1 : (Math.round(clamped * 10) === clamped * 10 ? 1 : 2));
      showToast(`Speed: ${formatted}x`);
    }
  }

  function adjustPlaybackSpeed(delta) {
    const cur = video.playbackRate || 1.0;
    setPlaybackSpeed(cur + delta, true);
  }
  let currentMediaTitle = 'No media loaded';
  let currentFilePath = null;
  let currentSubPath = null;
  let currentSubFileName = null;
  let currentSubContent = null;
  let lastSessionSaveTime = 0;
  let activeSavedTime = 0;

  function saveCurrentMediaSession(isSync = false, includeSubtitle = isSync) {
    if (!currentFilePath || !window.WordTapAPI) return;
    
    let curTime = 0;
    if (video && !isNaN(video.currentTime) && video.currentTime > 0) {
      curTime = video.currentTime;
      activeSavedTime = curTime;
    } else if (activeSavedTime > 0) {
      curTime = activeSavedTime;
    }

    const sessionData = {
      filePath: currentFilePath,
      fileName: currentMediaTitle,
      subPath: currentSubPath,
      subFileName: currentSubFileName,
      ...(includeSubtitle && { subContent: currentSubContent }),
      subtitleDelayMs: subtitleDelayMs,
      savedTime: curTime
    };

    try {
      if (isSync && window.WordTapAPI.saveMediaSessionSync) {
        window.WordTapAPI.saveMediaSessionSync(sessionData);
      } else if (window.WordTapAPI.saveMediaSession) {
        window.WordTapAPI.saveMediaSession(sessionData);
      }
    } catch (e) {
      console.warn('Failed to save media session:', e);
    }
  }

  // Theme Management (Dark Cinema / Daylight Light Mode)
  const caption = document.getElementById('window-caption');
  if (window.WordTapAPI?.windowsCaption) caption.hidden = false;

  function applyTheme(themeName, showToastFeedback = false) {
    currentTheme = themeName || 'dark';
    let effective = currentTheme;
    if (effective === 'system') {
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      effective = prefersDark ? 'dark' : 'light';
    }

    if (window.WordTapAPI?.windowsCaption) {
      window.WordTapAPI.setCaptionTheme(effective).catch(console.warn);
    }
    if (effective === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
      document.body.classList.add('light-theme');
      document.body.classList.remove('dark-theme');
      if (themeIconSun) themeIconSun.style.display = 'block';
      if (themeIconMoon) themeIconMoon.style.display = 'none';
      if (themeLabel) themeLabel.textContent = 'Light';
      if (menuThemeText) menuThemeText.textContent = 'Switch to Dark Mode';
      if (btnThemeToggle) btnThemeToggle.title = 'Switch to Dark Mode [T]';
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.body.classList.add('dark-theme');
      document.body.classList.remove('light-theme');
      if (themeIconSun) themeIconSun.style.display = 'none';
      if (themeIconMoon) themeIconMoon.style.display = 'block';
      if (themeLabel) themeLabel.textContent = 'Dark';
      if (menuThemeText) menuThemeText.textContent = 'Switch to Light Mode';
      if (btnThemeToggle) btnThemeToggle.title = 'Switch to Light Mode [T]';
    }

    // Update segmented control buttons in options if present
    if (btnThemeDark) btnThemeDark.classList.toggle('active', currentTheme === 'dark');
    if (btnThemeLight) btnThemeLight.classList.toggle('active', currentTheme === 'light');
    if (btnThemeSystem) btnThemeSystem.classList.toggle('active', currentTheme === 'system');

    try {
      localStorage.setItem('wordtap_theme', currentTheme);
      if (window.WordTapAPI && window.WordTapAPI.saveConfig) {
        window.WordTapAPI.saveConfig({ theme: currentTheme });
      }
    } catch {}

    if (showToastFeedback && typeof saveCloudSettings === 'function') {
      saveCloudSettings({ theme: currentTheme });
    }

    if (showToastFeedback) {
      showToast(effective === 'light' ? 'Light Mode Enabled' : 'Dark Mode Enabled');
    }
  }

  function toggleTheme() {
    const isCurrentlyLight = document.body.classList.contains('light-theme');
    const nextTheme = isCurrentlyLight ? 'dark' : 'light';
    applyTheme(nextTheme, true);
  }

  let isAudioTranscoded = false;
  let audioStreamStartTime = 0;
  let liveAudioResyncing = false;
  let audioDelayMs = 0;
  let audioSyncLoop = null;
  let userVolume = 1.0;
  let userMuted = false;
  let vlsubSearchResults = [];
  let selectedVlsubIndex = -1;

  // Video Aspect Ratio Control (VLC Style with DAR & Aspect Presets)
  const aspectRatios = [
    { label: 'Default (Auto)', value: 'auto' },
    { label: '16:9 (Widescreen)', value: '16/9' },
    { label: '4:3 (Standard TV)', value: '4/3' },
    { label: '16:10', value: '16/10' },
    { label: '2.35:1 (Cinema)', value: '2.35/1' },
    { label: '1:1 (Square)', value: '1/1' },
    { label: 'Fill Window', value: 'fill' }
  ];
  let videoZoomPercent = 100;
  function adjustVideoZoom(delta) {
    videoZoomPercent = delta === 0 ? 100 : Math.min(300, Math.max(100, videoZoomPercent + delta));
    video.style.scale = String(videoZoomPercent / 100);
    showToast(`Video zoom: ${videoZoomPercent}%`);
  }

  let currentAspectIndex = 0;
  let currentAspectVal = 'auto';

  function parseAspectRatioNumber(aspectVal) {
    if (!aspectVal || aspectVal === 'auto' || aspectVal === 'fill') return null;
    const parts = String(aspectVal).split('/');
    if (parts.length !== 2) return null;
    const w = parseFloat(parts[0]);
    const h = parseFloat(parts[1]);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
    return w / h;
  }

  function applyAspectRatioLayout() {
    if (!video) return;
    video.style.backgroundColor = '#000000';
    if (currentAspectVal === 'auto') {
      video.style.aspectRatio = 'auto';
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.maxWidth = '100%';
      video.style.maxHeight = '100%';
      video.style.objectFit = 'contain';
      return;
    }
    if (currentAspectVal === 'fill') {
      video.style.aspectRatio = 'auto';
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.maxWidth = '100%';
      video.style.maxHeight = '100%';
      video.style.objectFit = 'cover';
      return;
    }

    const ratio = parseAspectRatioNumber(currentAspectVal);
    const naturalRatio = (video.videoWidth > 0 && video.videoHeight > 0)
      ? (video.videoWidth / video.videoHeight)
      : null;

    if (ratio && naturalRatio && Math.abs(ratio - naturalRatio) < 0.02) {
      video.style.aspectRatio = 'auto';
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.maxWidth = '100%';
      video.style.maxHeight = '100%';
      video.style.objectFit = 'contain';
      return;
    }

    const wrap = video.parentElement;
    if (ratio && wrap && wrap.clientWidth > 0 && wrap.clientHeight > 0) {
      const wrapW = wrap.clientWidth;
      const wrapH = wrap.clientHeight;
      if (wrapW / wrapH > ratio) {
        video.style.height = `${wrapH}px`;
        video.style.width = `${Math.round(wrapH * ratio)}px`;
      } else {
        video.style.width = `${wrapW}px`;
        video.style.height = `${Math.round(wrapW / ratio)}px`;
      }
      video.style.aspectRatio = 'auto';
      video.style.maxWidth = '100%';
      video.style.maxHeight = '100%';
      video.style.objectFit = 'fill';
    } else {
      video.style.aspectRatio = currentAspectVal;
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.maxWidth = '100%';
      video.style.maxHeight = '100%';
      video.style.objectFit = 'contain';
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', applyAspectRatioLayout);
    if (typeof ResizeObserver !== 'undefined' && video && video.parentElement) {
      const ro = new ResizeObserver(() => applyAspectRatioLayout());
      ro.observe(video.parentElement);
    }
  }

  function setAspectRatio(aspectVal, label, showMessage = true) {
    if (!video) return;
    currentAspectVal = aspectVal || 'auto';
    applyAspectRatioLayout();
    const idx = aspectRatios.findIndex(a => a.value === aspectVal);
    if (idx !== -1) currentAspectIndex = idx;
    if (showMessage) {
      showToast(`Aspect Ratio: ${label}`);
    }
  }

  function cycleAspectRatio() {
    currentAspectIndex = (currentAspectIndex + 1) % aspectRatios.length;
    const item = aspectRatios[currentAspectIndex];
    setAspectRatio(item.value, item.label, true);
  }

  // Web Audio API Gain Pipeline for true sound amplification up to 150% and 5.1/7.1 Voice Protection
  let audioContext = null;
  let videoSourceNode = null;
  let videoGainNode = null;
  let compatibleAudioSourceNode = null;
  let compatibleAudioGainNode = null;
  let outputLimiter = null;

  // 100% is unity gain; 100–150% is a dedicated 0–12 dB preamp.
  function volumePreampDb(volume) {
    return Math.max(0, Math.min(12, (volume - 1) * 24));
  }

  function volumeGain(volume) {
    return volume <= 1 ? volume : Math.pow(10, volumePreampDb(volume) / 20);
  }

  function resumeAudioContext() {
    try {
      if (audioContext && (audioContext.state === 'suspended' || audioContext.state === 'interrupted')) {
        audioContext.resume().catch(() => {});
      }
    } catch (e) {
      console.warn('resumeAudioContext notice:', e);
    }
  }

  // Auto-recovery listeners on window focus and DOM interactions (crucial after Google login or window switches)
  window.addEventListener('focus', () => {
    resumeAudioContext();
    if (isAudioTranscoded && compatibleAudio && compatibleAudio.src && video && !video.paused && compatibleAudio.paused) {
      compatibleAudio.play().catch(() => {});
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      resumeAudioContext();
      if (isAudioTranscoded && compatibleAudio && compatibleAudio.src && video && !video.paused && compatibleAudio.paused) {
        compatibleAudio.play().catch(() => {});
      }
    }
  });
  window.addEventListener('pointerdown', () => resumeAudioContext(), { passive: true });
  window.addEventListener('keydown', () => resumeAudioContext(), { passive: true });

  const isMacPlatform = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

  let equalizerNodes = [];
  function setEqualizer(values) {
    ensureAudioNodes(true);
    if (!equalizerNodes.length) return false;
    equalizerNodes.forEach((node, i) => node.gain.setTargetAtTime(Math.max(-12, Math.min(12, Number(values[i]) || 0)), audioContext.currentTime, 0.03));
    return true;
  }
  function ensureAudioNodes(forceCreate = false) {
    try {
      // On macOS CoreAudio, avoid hijacking <video>/<audio> through Web Audio API
      // unless the user explicitly boosts volume > 100% during interaction.
      if (isMacPlatform && !forceCreate && !audioContext) {
        return;
      }
      if (!audioContext) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          audioContext = new AudioCtx({ latencyHint: 'playback' });
          // Control peaks after the preamp rather than clipping boosted dialogue.
          outputLimiter = audioContext.createDynamicsCompressor();
          outputLimiter.threshold.value = 0;
          outputLimiter.knee.value = 0;
          outputLimiter.ratio.value = 20;
          outputLimiter.attack.value = 0.003;
          outputLimiter.release.value = 0.15;
          outputLimiter.connect(audioContext.destination);
          equalizerNodes = [100, 300, 1000, 3000, 10000].map(f => { const n = audioContext.createBiquadFilter(); n.type = "peaking"; n.frequency.value = f; n.Q.value = 1; return n; });
          equalizerNodes.forEach((n, i) => n.connect(equalizerNodes[i + 1] || outputLimiter));

          // CRITICAL FOR 5.1 / 7.1 DIALOGUE REPRODUCTION:
          // Ensure the audio destination is explicitly configured for stereo output with speaker downmixing.
          // This forces 5.1/7.1 center channel (speech/dialogue) to downmix into L and R channels
          // instead of disappearing into an unplugged physical Center speaker jack!
          if (audioContext.destination) {
            try {
              audioContext.destination.channelCount = 2;
              audioContext.destination.channelInterpretation = 'speakers';
              audioContext.destination.channelCountMode = 'explicit';
            } catch (destErr) {
              console.warn('Destination channel config notice:', destErr);
            }
          }

          // Auto-resume whenever AudioContext state transitions to suspended or interrupted
          audioContext.onstatechange = () => {
            if (audioContext.state === 'suspended' || audioContext.state === 'interrupted') {
              audioContext.resume().catch(() => {});
            }
          };
        }
      }

      resumeAudioContext();

      if (audioContext && !videoSourceNode && video) {
        videoSourceNode = audioContext.createMediaElementSource(video);
        videoGainNode = audioContext.createGain();

        // Explicit 2-channel downmixing on GainNode guarantees that multi-channel audio
        // distributes Center dialogue evenly across stereo left/right channels.
        videoGainNode.channelCount = 2;
        videoGainNode.channelCountMode = 'explicit';
        videoGainNode.channelInterpretation = 'speakers';

        videoSourceNode.connect(videoGainNode);
        videoGainNode.connect(equalizerNodes[0] || outputLimiter || audioContext.destination);
      }

      if (audioContext && !compatibleAudioSourceNode && compatibleAudio) {
        compatibleAudioSourceNode = audioContext.createMediaElementSource(compatibleAudio);
        compatibleAudioGainNode = audioContext.createGain();

        compatibleAudioGainNode.channelCount = 2;
        compatibleAudioGainNode.channelCountMode = 'explicit';
        compatibleAudioGainNode.channelInterpretation = 'speakers';

        compatibleAudioSourceNode.connect(compatibleAudioGainNode);
        compatibleAudioGainNode.connect(equalizerNodes[0] || outputLimiter || audioContext.destination);
      }
    } catch (e) {
      console.warn('AudioContext / GainNode setup:', e);
    }
  }

  // Volume & Sound Handling (Direct Native Hardware-Locked Audio - 100% Reliable with 150% Boost)
  function updateVolumeDisplay() {
    resumeAudioContext();
    if (typeof userVolume !== 'number' || isNaN(userVolume) || userVolume < 0) {
      userVolume = 1.0;
    }
    userVolume = Math.min(1.5, Math.max(0, userVolume));

    if (userVolume > 1) ensureAudioNodes(true);
    const pct = Math.round(userVolume * 100);
    if (volumeSlider) volumeSlider.value = userVolume;

    // Update Slider Track Fill (VLC style with boost indicator up to 150%)
    const sliderRatio = Math.min(100, Math.max(0, (userVolume / 1.5) * 100));
    const normalRatio = (1.0 / 1.5) * 100; // ~66.7% (100% mark)
    if (volumeSlider) {
      const isLight = document.body && document.body.classList.contains('light-theme');
      const emptyBg = isLight ? 'rgba(30, 37, 80, 0.12)' : 'rgba(255, 255, 255, 0.2)';
      if (userMuted || userVolume === 0) {
        volumeSlider.style.background = emptyBg;
      } else if (pct > 100) {
        // Boost portion (>100%) shown in vibrant VLC orange/amber
        volumeSlider.style.background = `linear-gradient(to right, #F36F21 0%, #F36F21 ${normalRatio}%, #ff9800 ${normalRatio}%, #ff9800 ${sliderRatio}%, ${emptyBg} ${sliderRatio}%, ${emptyBg} 100%)`;
      } else {
        volumeSlider.style.background = `linear-gradient(to right, #F36F21 0%, #F36F21 ${sliderRatio}%, ${emptyBg} ${sliderRatio}%, ${emptyBg} 100%)`;
      }
    }

    if (volumePercentLabel) {
      if (userMuted || userVolume === 0) {
        volumePercentLabel.textContent = 'Muted';
        volumePercentLabel.style.color = '#72768a';
        volumePercentLabel.style.fontWeight = '600';
        if (iconVolHigh) iconVolHigh.style.display = 'none';
        if (iconVolMute) iconVolMute.style.display = 'block';
      } else {
        volumePercentLabel.textContent = `${pct}%`;
        if (pct > 100) {
          volumePercentLabel.style.color = '#F36F21';
          volumePercentLabel.style.fontWeight = '700';
        } else {
          volumePercentLabel.style.color = '#9c9da6';
          volumePercentLabel.style.fontWeight = '600';
        }
        if (iconVolHigh) iconVolHigh.style.display = 'block';
        if (iconVolMute) iconVolMute.style.display = 'none';
      }
    }

    // Direct Native Audio Routing with Gain Amplification up to 150%
    const isMuted = userMuted || userVolume === 0;
    sendNative('volume',Math.round(userVolume*100));
    sendNative('mute',isMuted);
    const targetGain = isMuted ? 0 : volumeGain(userVolume);
    if (outputLimiter) {
      outputLimiter.threshold.value = userVolume > 1 ? -2 : 0;
    }

    if (videoGainNode) {
      video.muted = isAudioTranscoded ? true : isMuted;
      video.volume = isAudioTranscoded ? 0 : 1.0;
      videoGainNode.gain.value = isAudioTranscoded ? 0 : targetGain;
    } else if (video) {
      video.muted = isAudioTranscoded ? true : isMuted;
      video.volume = isAudioTranscoded ? 0 : Math.max(0, Math.min(1.0, userVolume));
    }

    if (compatibleAudioGainNode) {
      compatibleAudio.muted = !isAudioTranscoded ? true : isMuted;
      compatibleAudio.volume = !isAudioTranscoded ? 0 : 1.0;
      compatibleAudioGainNode.gain.value = !isAudioTranscoded ? 0 : targetGain;
    } else if (compatibleAudio) {
      compatibleAudio.muted = !isAudioTranscoded ? true : isMuted;
      compatibleAudio.volume = !isAudioTranscoded ? 0 : Math.max(0, Math.min(1.0, userVolume));
    }
  }

  function toggleMute() {
    ensureAudioNodes();
    resumeAudioContext();
    userMuted = !userMuted;
    if (!userMuted && userVolume <= 0.05) {
      userVolume = 1.0;
    }
    updateVolumeDisplay();
    showToast(userMuted ? 'Muted' : `Volume: ${Math.round(userVolume * 100)}%`);
  }

  function adjustVolume(delta) {
    userVolume = Math.max(0, Math.min(1.5, Math.round((userVolume + delta) * 100) / 100));
    if (userVolume > 0) userMuted = false;
    ensureAudioNodes(userVolume > 1.0);
    resumeAudioContext();
    updateVolumeDisplay();
    if (window.WordTapAPI && window.WordTapAPI.saveConfig) {
      window.WordTapAPI.saveConfig({ volume: userVolume });
    }
    if (typeof saveCloudSettings === 'function') {
      saveCloudSettings({ volume: userVolume });
    }
    showToast(`Volume: ${Math.round(userVolume * 100)}%`);
  }

  function setVolume(val) {
    userVolume = Math.max(0, Math.min(1.5, Math.round(val * 100) / 100));
    if (userVolume > 0) userMuted = false;
    ensureAudioNodes(userVolume > 1.0);
    resumeAudioContext();
    updateVolumeDisplay();
    if (window.WordTapAPI && window.WordTapAPI.saveConfig) {
      window.WordTapAPI.saveConfig({ volume: userVolume });
    }
    if (typeof saveCloudSettings === 'function') {
      saveCloudSettings({ volume: userVolume });
    }
  }

  // Active Precision Audio-Video Lip-Sync Engine with Auto-Recovery
  let consecutiveLargeDrift = 0;
  function syncAudioWithVideo() {
    if (!isAudioTranscoded || !compatibleAudio || !compatibleAudio.src || isScrubbing || sliderSeekPending || liveAudioResyncing || video.seeking) {
      consecutiveLargeDrift = 0;
      return;
    }

    // Auto-recovery: If video is playing but compatibleAudio paused or stalled, resume it immediately
    if (!video.paused && compatibleAudio.paused) {
      resumeAudioContext();
      compatibleAudio.play().catch(() => {});
      return;
    }

    if (compatibleAudio.paused || video.paused) {
      consecutiveLargeDrift = 0;
      return;
    }

    const audioElapsed = compatibleAudio.currentTime || 0;
    const currentAudioTime = audioStreamStartTime + audioElapsed + (audioDelayMs / 1000);
    const currentVideoTime = video.currentTime;
    const drift = currentVideoTime - currentAudioTime; // Positive: video ahead. Negative: audio ahead.

    if (Math.abs(drift) > 1.2 && currentVideoTime >= audioDelayMs / 1000) {
      consecutiveLargeDrift++;
      if (consecutiveLargeDrift >= 3) {
        consecutiveLargeDrift = 0;
        compatibleAudio.playbackRate = video.playbackRate;
        holdForSeek(true);
        startLiveAudioStream(currentVideoTime, activeAudioTrackIndex, true);
      }
    } else if (Math.abs(drift) > 0.4) {
      consecutiveLargeDrift = 0;
      compatibleAudio.playbackRate = drift > 0 ? video.playbackRate * 1.1 : video.playbackRate * 0.9;
    } else if (drift > 0.035) {
      consecutiveLargeDrift = 0;
      // Audio is lagging slightly (35ms - 400ms): nudge audio rate +4% to smoothly close gap
      compatibleAudio.playbackRate = video.playbackRate * 1.04;
    } else if (drift < -0.035) {
      consecutiveLargeDrift = 0;
      // Audio is ahead slightly (35ms - 400ms): nudge audio rate -4% to allow video to catch up
      compatibleAudio.playbackRate = video.playbackRate * 0.96;
    } else {
      consecutiveLargeDrift = 0;
      // Sample-accurate lip-sync lock (within 35ms)
      compatibleAudio.playbackRate = video.playbackRate;
    }
  }

  function adjustAudioDelay(deltaMs) {
    audioDelayMs += deltaMs;
    sendNative('audio-delay',audioDelayMs/1000);
    const sign = audioDelayMs > 0 ? '+' : '';
    showToast(`Audio delay: ${sign}${audioDelayMs} ms`);
    syncAudioWithVideo();
  }

  function togglePlay() {
    if (sliderSeekPending || (liveAudioResyncing && resumeAfterScrub)) {
      resumeAfterScrub = !resumeAfterScrub;
      if (!resumeAfterScrub && !sliderSeekPending) {
        ++liveStreamSeq;
        liveAudioResyncing = false;
        compatibleAudio.pause();
        compatibleAudio.removeAttribute('src');
      }
      return;
    }
    if (wordPopover && wordPopover.classList.contains('visible')) {
      closePopover(true);
      return;
    }
    if (!video) return;
    ensureAudioNodes();
    updateVolumeDisplay();
    if (video.paused) {
      if (!isAudioTranscoded) {
        video.muted = userMuted;
        video.play().catch(() => {});
      } else {
        if (compatibleAudio && compatibleAudio.src) {
          const audioElapsed = compatibleAudio.currentTime || 0;
          const currentAudioTime = audioStreamStartTime + audioElapsed + (audioDelayMs / 1000);
          if (Math.abs(video.currentTime - currentAudioTime) > 0.4) {
            startLiveAudioStream(video.currentTime);
          } else {
            compatibleAudio.play().catch(() => {});
            video.play().catch(() => {});
          }
        } else {
          startLiveAudioStream(video.currentTime);
        }
      }
    } else {
      video.pause();
      if (isAudioTranscoded && compatibleAudio && !compatibleAudio.paused) {
        compatibleAudio.pause();
      }
    }
  }

  function replayCurrentLine() {
    if (!video) return;
    ensureAudioNodes();
    updateVolumeDisplay();
    if (currentCue) {
      const target = Math.max(0, currentCue.start + (subtitleDelayMs / 1000));
      seekPlayback(target, true);
      showToast('Replaying line');
    } else if (cues.length > 0) {
      const cur = video.currentTime - (subtitleDelayMs / 1000);
      const prevCue = cues.findLast(c => c.start <= cur);
      if (prevCue) {
        const target = Math.max(0, prevCue.start + (subtitleDelayMs / 1000));
        seekPlayback(target, true);
        showToast('Replaying line');
      }
    }
  }

  function closeAllMenus() {
    const menuDropdowns = document.querySelectorAll('.vlc-menu-dropdown');
    menuDropdowns.forEach(d => d.classList.remove('open'));
  }

  // Explicit Audio Initialization
  function initAudio() {
    try {
      updateVolumeDisplay();
    } catch (err) {
      console.warn('initAudio notice:', err);
    }
  }

  // Auth Gate helpers
  function showLoginGate() {
    if (authGateScreen) {
      authGateScreen.classList.remove('hidden');
      authGateScreen.style.display = 'flex';
      authGateScreen.style.visibility = 'visible';
      authGateScreen.style.opacity = '1';
      authGateScreen.style.pointerEvents = 'auto';
      if (gateAuthError) gateAuthError.style.display = 'none';
      setTimeout(() => {
        if (gateEmail) gateEmail.focus();
      }, 100);
    }
  }

  function hideLoginGate() {
    if (authGateScreen) {
      authGateScreen.classList.add('hidden');
      authGateScreen.style.display = 'none';
      authGateScreen.style.visibility = 'hidden';
      authGateScreen.style.opacity = '0';
      authGateScreen.style.pointerEvents = 'none';
    }
  }

  let authGateSetupDone = false;
  function setupAuthGate() {
    if (authGateSetupDone) return;
    authGateSetupDone = true;

    // Google Sign-In on Gate
    if (btnGateGoogle) {
      btnGateGoogle.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!window.WordTapAPI || !window.WordTapAPI.signInWithGoogle) {
          if (gateAuthError) {
            gateAuthError.textContent = 'Google sign-in is not supported in this build.';
            gateAuthError.style.display = 'block';
          }
          return;
        }

        btnGateGoogle.disabled = true;
        if (gateGoogleText) gateGoogleText.textContent = 'Connecting to Google…';
        if (gateAuthError) gateAuthError.style.display = 'none';

        try {
          const session = await window.WordTapAPI.signInWithGoogle();
          if (session && session.access_token) {
            userSession = { ...session, owned: true };
            connectionIssue = null;
            if (window.WordTapAPI.saveConfig) {
              await window.WordTapAPI.saveConfig({ session: userSession });
            }
            updateAccountUI();
            hideLoginGate();
            ensureAudioNodes();
            resumeAudioContext();
            updateVolumeDisplay();
            showToast(`Welcome back, ${userSession.email}!`);
            pushPendingOfflineWords();
          }
        } catch (err) {
          if (gateAuthError) {
            gateAuthError.textContent = err.message || 'Google sign-in was cancelled or failed.';
            gateAuthError.style.display = 'block';
          }
        } finally {
          btnGateGoogle.disabled = false;
          if (gateGoogleText) gateGoogleText.textContent = 'Continue with Google';
        }
      });
    }

    // Paste Sign-In Key Handlers (Fallback for strict browser sandboxes)
    async function handlePasteKeyPrompt() {
      const raw = await new Promise(resolve => {
        const dialog = document.createElement('dialog');
        dialog.style.cssText = 'width:min(420px,90vw);padding:24px;border:1px solid #555;border-radius:14px;background:#171a2f;color:#fff;z-index:999999';
        const title = document.createElement('h2'); title.textContent = 'Paste sign-in key';
        const input = document.createElement('textarea'); input.placeholder = 'Paste your one-time key from WordTap Web'; input.rows = 4; input.style.cssText = 'width:100%;margin:12px 0;padding:10px;color:inherit;background:#242741;border:1px solid #777;border-radius:8px;resize:vertical';
        const confirm = document.createElement('button'); confirm.textContent = 'Connect'; confirm.type = 'button'; confirm.className = 'btn-google-signin';
        const cancel = document.createElement('button'); cancel.textContent = 'Cancel'; cancel.type = 'button'; cancel.style.cssText = 'margin-top:12px;color:inherit;background:transparent;border:0;cursor:pointer';
        let result = null; confirm.onclick = () => { result = input.value; dialog.close(); }; cancel.onclick = () => dialog.close();
        dialog.addEventListener('close', () => { input.value = ''; dialog.remove(); resolve(result); }, {once:true});
        dialog.append(title,input,confirm,cancel); document.body.append(dialog); dialog.showModal(); input.focus();
      });
      if (!raw || !raw.trim()) return;
      try {
        if (!window.WordTapAPI || !window.WordTapAPI.importSessionKey) {
          alert('Key import is not supported in this version.');
          return;
        }
        const session = await window.WordTapAPI.importSessionKey(raw.trim());
        if (session && session.email) {
          userSession = { ...session, owned: true };
          connectionIssue = null;
          if (window.WordTapAPI.saveConfig) {
            await window.WordTapAPI.saveConfig({ session: userSession });
          }
          updateAccountUI();
          hideLoginGate();
          if (accountModal) accountModal.classList.remove('open');
          ensureAudioNodes();
          resumeAudioContext();
          updateVolumeDisplay();
          showToast(`Connected as ${userSession.email}`);
          pushPendingOfflineWords();
        }
      } catch (err) {
        alert(`Invalid sign-in key: ${err.message}`);
      }
    }

    if (btnGatePasteKey) {
      btnGatePasteKey.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void handlePasteKeyPrompt();
      });
    }

    if (btnAccountPasteKey) {
      btnAccountPasteKey.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void handlePasteKeyPrompt();
      });
    }

    // Continue as Guest (Offline Mode)
    if (btnGateOffline) {
      btnGateOffline.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideLoginGate();
        updateAccountUI();
        localPlayback = true;
        showToast('Running in Offline Mode');
      });
    }

    // Create WordTap Account link
    if (btnGateCreateAcc) {
      btnGateCreateAcc.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (window.WordTapAPI && window.WordTapAPI.openExternal) {
          window.WordTapAPI.openExternal(WEBSITE_URL + '/signup');
        }
      });
    }

    // Gate Login Form submission
    if (gateLoginForm) {
      gateLoginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const email = gateEmail ? gateEmail.value.trim() : '';
        const password = gatePassword ? gatePassword.value : '';
        if (!email || !password) {
          if (gateAuthError) {
            gateAuthError.textContent = 'Please enter both your email address and password.';
            gateAuthError.style.display = 'block';
          }
          return;
        }

        if (btnGateSignin) {
          btnGateSignin.disabled = true;
          btnGateSignin.textContent = 'Signing in...';
        }
        if (gateAuthError) gateAuthError.style.display = 'none';

        try {
          const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: {
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ email, password })
          });

          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error_description || data.msg || data.message || 'Incorrect email or password');
          }

          userSession = {
            access_token: data.access_token,
            refresh_token: data.refresh_token,
            expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
            email: data.user ? data.user.email : email,
            user_id: data.user ? data.user.id : '',
            // Signed in inside the desktop app: never shared with the website.
            owned: true,
          };
          connectionIssue = null;

          if (window.WordTapAPI && window.WordTapAPI.saveConfig) {
            await window.WordTapAPI.saveConfig({ session: userSession });
          }
          updateAccountUI();
          hideLoginGate();
          showToast(`Welcome back, ${userSession.email}!`);
          pushPendingOfflineWords();
        } catch (err) {
          if (gateAuthError) {
            gateAuthError.textContent = err.message || 'Login failed. Please check credentials or continue as guest.';
            gateAuthError.style.display = 'block';
          }
        } finally {
          if (btnGateSignin) {
            btnGateSignin.disabled = false;
            btnGateSignin.textContent = 'Sign In & Open Player';
          }
        }
      });
    }
  }

  // Sync UI with extension word saving mode & options
  function syncOptionsUI() {
    [btnModeManual, btnModeSubs, btnModeAuto].forEach(btn => {
      if (btn) btn.classList.remove('active');
    });
    if (translateSaveMode === 'manual') {
      if (btnModeManual) btnModeManual.classList.add('active');
      if (saveModeHelper) saveModeHelper.textContent = 'Only saves when you click the save button';
    } else if (translateSaveMode === 'auto') {
      if (btnModeAuto) btnModeAuto.classList.add('active');
      if (saveModeHelper) saveModeHelper.textContent = 'Auto-saves all clicked words immediately';
    } else {
      translateSaveMode = 'subtitles_only';
      if (btnModeSubs) btnModeSubs.classList.add('active');
      if (saveModeHelper) saveModeHelper.textContent = 'Auto-saves words clicked in video subtitles';
    }

    if (optTargetLang) {
      optTargetLang.value = targetLang || 'ar';
      if (optSourceLang) optSourceLang.value = sourceLang;
      if (optTranslationProvider) optTranslationProvider.value = translationProvider;
      updateOfflinePackStatus();
    }

    if (chkPauseOnClick) {
      chkPauseOnClick.checked = !!pauseOnClick;
    }
  }

  // Initialize App
  async function init() {
    setupAuthGate();
    setupEvents();

    // Listen for incoming authenticated sessions via deep link (wordtap://auth) or loopback bridge
    if (window.WordTapAPI && window.WordTapAPI.onAuthSession) {
      window.WordTapAPI.onAuthSession(async (session) => {
        if (session && session.email) {
          userSession = { ...session, owned: true };
          connectionIssue = null;
          if (window.WordTapAPI.saveConfig) {
            await window.WordTapAPI.saveConfig({ session: userSession });
          }
          updateAccountUI();
          hideLoginGate();
          if (accountModal) accountModal.classList.remove('open');
          ensureAudioNodes();
          resumeAudioContext();
          if (video && !video.paused) {
            video.muted = isAudioTranscoded ? true : userMuted;
          }
          if (isAudioTranscoded && compatibleAudio && compatibleAudio.src && video && !video.paused) {
            compatibleAudio.muted = userMuted;
            compatibleAudio.play().catch(() => {});
          }
          updateVolumeDisplay();
          showToast(`Welcome back, ${userSession.email}!`);
          pushPendingOfflineWords();
        }
      });
    }

    try {
      initAudio();
    } catch (e) {
      console.warn('initAudio error:', e);
    }

    try {
      const config = await window.WordTapAPI.getConfig();
      if (config && config.session && config.session.access_token && config.session.owned !== true) {
       // Legacy session copied from the website by older builds: refreshing it here rotates
       // the same refresh token the website uses and can silently sign the website out.
       // Drop it and ask for a fresh, desktop-owned sign-in instead.
       config.session = null;
       if (window.WordTapAPI.saveConfig) await window.WordTapAPI.saveConfig({ session: null });
      }
      if (config && config.session && config.session.access_token) {
        userSession = config.session;
        updateAccountUI();
        hideLoginGate();
        checkConnectionHealth(true).then((state) => {
          if (state === 'connected') {
            syncSettingsFromCloud(true);
            pushPendingOfflineWords();
          }
        });
      } else {
        updateAccountUI();
        showLoginGate();
      }
      subtitleDelayMs = 0;
      updateSyncDelayUI();
      if (config) {
        if (typeof config.subCustomSize === 'number' && config.subCustomSize >= 14 && config.subCustomSize <= 72) {
          subCustomSize = config.subCustomSize;
        } else if (typeof config.subSizeIdx === 'number' && config.subSizeIdx >= 0 && config.subSizeIdx < subSizes.length) {
          subCustomSize = subSizes[config.subSizeIdx].size || 28;
        }
        if (config.subFontFamily) subFontFamily = config.subFontFamily;
        if (config.subTextColor) subTextColor = config.subTextColor;
        if (config.subBgStyle) subBgStyle = config.subBgStyle;
        if (config.subFontWeight) subFontWeight = config.subFontWeight;
        if (typeof config.subBottomOffset === 'number') subBottomOffset = config.subBottomOffset;
      }
      if (config && config.translateSaveMode) {
        translateSaveMode = config.translateSaveMode;
      }
      if (config && typeof config.pauseOnClick === 'boolean') {
        pauseOnClick = config.pauseOnClick;
      }
      if (config && typeof config.sourceLang === 'string' && Array.from(optSourceLang?.options || []).some(o => o.value === config.sourceLang)) sourceLang = config.sourceLang;
      if (config && config.targetLang) {
        targetLang = config.targetLang;
      }
      if (config && ['wordtap', 'google', 'udictionary'].includes(config.translationProvider)) {
        translationProvider = config.translationProvider;
      }
      if (config && typeof config.volume === 'number' && config.volume > 0.05 && config.volume <= 1.5) {
        userVolume = config.volume;
      } else {
        userVolume = 1.0;
      }
      userMuted = false;
      if (config && config.theme) {
        currentTheme = config.theme;
      } else {
        currentTheme = localStorage.getItem('wordtap_theme') || 'dark';
      }
      applyTheme(currentTheme, false);

      if (window.matchMedia) {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
          if (currentTheme === 'system') {
            applyTheme('system', false);
          }
        });
      }

      syncOptionsUI();
      applySubtitleAppearance();
      updateVolumeDisplay();
      refreshSavedWordsCount();

      if (window.WordTapAPI && window.WordTapAPI.isFullscreen) {
        window.WordTapAPI.isFullscreen().then(isFS => {
          if (isFS) setFullscreenState(true);
        }).catch(() => {});
      }

      // Check if launched directly with a video file (Windows Explorer "Open with" or double-click) or resume latest session
      if (window.WordTapAPI && window.WordTapAPI.getInitialFile) {
        try {
          const initFile = await window.WordTapAPI.getInitialFile();
          if (initFile && initFile.fileUrl) {
            playMediaPayload(initFile);
            hideLoginGate();
            if (initFile.isRestoredSession) {
              const timeFormatted = formatTime(initFile.savedTime || 0);
              const syncStr = (initFile.subtitleDelayMs !== 0) ? ` | Sync: ${initFile.subtitleDelayMs > 0 ? '+' : ''}${initFile.subtitleDelayMs}ms` : '';
              showToast(`Resumed at ${timeFormatted}${syncStr}`);
            }
          }
        } catch (err) {
          console.warn('Initial file launch check:', err);
        }
      }
    } catch (e) {
      console.warn('Config load error:', e);
      showLoginGate();
    }
  }

  // Formatting helpers
  function formatTime(seconds) {
    if (isNaN(seconds) || seconds < 0) return '00:00';
    const s = Math.floor(seconds);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  function showToast(msg) {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    // Authentic VLC On-Screen Display: Clean desktop typography without emoji clutter
    const cleanMsg = String(msg).replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E0}-\u{1F1FF}🔊⏹✓★↺⏪⏩]/gu, '').trim();
    toastEl.textContent = cleanMsg || msg;
    toastEl.classList.add('show');
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 1500);
  }

  // Comprehensive Subtitle Appearance & Style Management
  function applySubtitleAppearance() {
    document.documentElement.style.setProperty('--sub-font-size', `${subCustomSize}px`);
    document.documentElement.style.setProperty('--sub-font-family', subFontFamily);
    document.documentElement.style.setProperty('--sub-text-color', subTextColor);
    document.documentElement.style.setProperty('--sub-font-weight', subFontWeight);
    document.documentElement.style.setProperty('--sub-bottom-offset', `${subBottomOffset}px`);

    let bgColor = 'transparent';
    let padding = '2px 8px';
    if (subBgStyle === 'translucent') {
      bgColor = 'rgba(0, 0, 0, 0.65)';
      padding = '4px 12px';
    } else if (subBgStyle === 'solid') {
      bgColor = '#000000';
      padding = '4px 12px';
    }
    document.documentElement.style.setProperty('--sub-bg-color', bgColor);
    document.documentElement.style.setProperty('--sub-bg-padding', padding);

    const fontD…24657 tokens truncated…videoPath: currentFilePath,
        fileName: item.fileName,
        langCode: item.langCode
      });
      if (res && res.ok && res.srtContent) {
        loadSubtitles(res.srtContent, `VLsub: ${res.fileName || item.fileName}`, res.savedPath, false);
        vlsubStatusText.textContent = res.savedPath ? `Saved to disk: ${res.fileName}` : 'Subtitle loaded successfully into player';
        vlsubStatusText.className = 'vlsub-status-message success';
        setTimeout(() => {
          closeVLsubModal();
        }, 600);
        showToast(res.savedPath ? `Saved & Loaded: ${res.fileName}` : `Subtitles: ${item.fileName}`);
      } else {
        vlsubStatusText.textContent = 'Download error: ' + (res ? res.error : 'Unknown');
        btnVlsubDownload.disabled = false;
      }
    } catch (err) {
      console.error('VLsub download error:', err);
      vlsubStatusText.textContent = 'Download failed: ' + err.message;
      btnVlsubDownload.disabled = false;
    } finally {
      vlsubSpinner.style.display = 'none';
    }
  }

  // Fullscreen & Controls Auto-Hide Management (VLC Cinema Style)
  let isFullscreenActive = false;
  let controlsTimeout = null;
  const CONTROLS_HIDE_DELAY_MS = 2500;
  let isMouseOverControls = false;
  let lastMouseX = -1;
  let lastMouseY = -1;

  function showControls() {
    appContainer.classList.remove('controls-hidden');
    if (controlsTimeout) {
      clearTimeout(controlsTimeout);
      controlsTimeout = null;
    }
  }

  function hideControls() {
    if (!isFullscreenActive) return;
    if (video.paused) return;
    if (isScrubbing) return;
    if (isMouseOverControls) return;
    if (wordPopover && wordPopover.classList.contains('visible')) return;
    if (document.querySelector('.vlc-menu-dropdown.open')) return;
    if (document.querySelector('.modal-overlay.open, #login-gate-overlay:not(.hidden)')) return;

    appContainer.classList.add('controls-hidden');
  }

  function resetControlsTimeout() {
    showControls();
    if (isFullscreenActive && !video.paused) {
      if (controlsTimeout) clearTimeout(controlsTimeout);
      controlsTimeout = setTimeout(hideControls, CONTROLS_HIDE_DELAY_MS);
    }
  }

  function setFullscreenState(isFS) {
    isFullscreenActive = !!isFS;
    if (isFullscreenActive) {
      appContainer.classList.add('is-fullscreen');
      iconFsEnter.style.display = 'none';
      iconFsExit.style.display = 'block';
      showToast('Fullscreen');
      resetControlsTimeout();
    } else {
      appContainer.classList.remove('is-fullscreen');
      showControls();
      iconFsEnter.style.display = 'block';
      iconFsExit.style.display = 'none';
    }
    requestAnimationFrame(applyAspectRatioLayout);
    setTimeout(applyAspectRatioLayout, 150);
  }

  async function toggleFullscreen() {
    if (window.WordTapAPI && window.WordTapAPI.toggleFullscreen) {
      const isFS = await window.WordTapAPI.toggleFullscreen();
      setFullscreenState(isFS);
    } else if (!document.fullscreenElement) {
      document.getElementById('app-container').requestFullscreen().catch(() => {});
      setFullscreenState(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setFullscreenState(false);
    }
  }

  if (window.WordTapAPI && window.WordTapAPI.onFullscreenChange) {
    window.WordTapAPI.onFullscreenChange((isFS) => {
      setFullscreenState(isFS);
    });
  }

  document.addEventListener('fullscreenchange', () => {
    setFullscreenState(!!document.fullscreenElement);
  });

  // Setup Event Listeners
  function setupEvents() {
    // Listen for file opened via Windows Explorer "Open with" while app is already running
    if (window.WordTapAPI && window.WordTapAPI.onOpenFile) {
      window.WordTapAPI.onOpenFile((payload) => {
        if (payload && payload.fileUrl) {
          playMediaPayload(payload);
          hideLoginGate();
        }
      });
    }

    // Audio Unmute Banner
    audioUnmuteBanner.addEventListener('click', () => {
      ensureAudioNodes();
      resumeAudioContext();
      userMuted = false;
      if (userVolume <= 0.05) userVolume = 1.0;
      updateVolumeDisplay();
      if (isAudioTranscoded && compatibleAudio && compatibleAudio.src) {
        compatibleAudio.play().catch(() => {});
      } else {
        video.muted = false;
        video.play().catch(() => {});
      }
      audioUnmuteBanner.style.display = 'none';
    });

    // Auto-resume audio whenever window recovers focus (e.g. returning from Google OAuth or switching tabs)
    window.addEventListener('focus', () => {
      resumeAudioContext();
      updateVolumeDisplay();
      if (!video.paused) {
        if (isAudioTranscoded && compatibleAudio && compatibleAudio.paused) {
          compatibleAudio.play().catch(() => {});
        }
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        resumeAudioContext();
        updateVolumeDisplay();
        if (!video.paused) {
          if (isAudioTranscoded && compatibleAudio && compatibleAudio.paused) {
            compatibleAudio.play().catch(() => {});
          }
        }
      }
    });

    // User gesture activates audio engine
    window.addEventListener('click', resumeAudioContext, { passive: true });
    window.addEventListener('keydown', resumeAudioContext, { passive: true });

    // Setup Auth Gate Listeners (Immediate & Responsive)
    setupAuthGate();

    // Open Video
    btnOpenVideo.addEventListener('click', async () => {
      closeAllMenus();
      const res = await window.WordTapAPI.openVideoFile();
      if (res) playMediaPayload(res);
    });

    btnSplashOpenVideo.addEventListener('click', async () => {
      const res = await window.WordTapAPI.openVideoFile();
      if (res) playMediaPayload(res);
    });

    // Open Subtitle
    btnOpenSub.addEventListener('click', async () => {
      closeAllMenus();
      const res = await window.WordTapAPI.openSubtitleFile();
      if (res && res.content) {
        loadSubtitles(res.content, `Loaded ${res.fileName}`, res.filePath, false);
      }
    });

    // VLsub Dialog Controls
    if (btnCloseVlsub) btnCloseVlsub.addEventListener('click', closeVLsubModal);
    if (btnCloseVlsubFooter) btnCloseVlsubFooter.addEventListener('click', closeVLsubModal);
    if (btnVlsubSearchName) btnVlsubSearchName.addEventListener('click', searchVLsubByName);
    if (btnVlsubSearchHash) btnVlsubSearchHash.addEventListener('click', searchVLsubByHash);
    if (btnVlsubDownload) btnVlsubDownload.addEventListener('click', downloadSelectedVLsub);

    if (vlsubTitleInput) {
      vlsubTitleInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') searchVLsubByName();
      });
    }
    if (vlsubSeasonInput) {
      vlsubSeasonInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') searchVLsubByName();
      });
    }
    if (vlsubEpisodeInput) {
      vlsubEpisodeInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') searchVLsubByName();
      });
    }

    // Top VLC Menu Dropdown Management
    const menuDropdowns = document.querySelectorAll('.vlc-menu-dropdown');
    let isAnyMenuOpen = false;

    function closeAllMenus() {
      menuDropdowns.forEach(d => d.classList.remove('open'));
      isAnyMenuOpen = false;
      resetControlsTimeout();
    }

    menuDropdowns.forEach(dropdown => {
      const headerBtn = dropdown.querySelector('.menu-header-btn');
      if (!headerBtn) return;

      headerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = dropdown.classList.contains('open');
        closeAllMenus();
        if (!isOpen) {
          dropdown.classList.add('open');
          isAnyMenuOpen = true;
        }
      });

      dropdown.addEventListener('mouseenter', () => {
        if (isAnyMenuOpen && !dropdown.classList.contains('open')) {
          closeAllMenus();
          dropdown.classList.add('open');
          isAnyMenuOpen = true;
        }
      });
    });

    window.addEventListener('click', (e) => {
      if (!e.target.closest('.vlc-menu-dropdown')) {
        closeAllMenus();
      }
    });

    // Menu Item Actions
    const bindMenuItem = (id, fn) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          closeAllMenus();
          fn();
        });
      }
    };

    bindMenuItem('menu-item-play', togglePlay);
    bindMenuItem('menu-item-stop', () => {
      stopPlayback();
    });
    bindMenuItem('menu-item-replay', replayCurrentLine);
    bindMenuItem('menu-item-fwd', () => {
      stepPlayback(5);
      showToast('+00:05');
    });
    bindMenuItem('menu-item-back', () => {
      stepPlayback(-5);
      showToast('-00:05');
    });
    bindMenuItem('menu-item-speed', () => {
      currentSpeedIndex = (currentSpeedIndex + 1) % speeds.length;
      setPlaybackSpeed(speeds[currentSpeedIndex], true);
    });

    // Audio Menu Actions (CRITICAL FIX FOR USER: AC3 / DTS Transcode & Lip-Sync)
    bindMenuItem('menu-item-audio-fix', () => {
      if (!currentFilePath) {
        showToast('Please open a media file first');
        return;
      }
      transcodeAndAttachAudio(currentFilePath);
    });
    bindMenuItem('menu-item-audio-delay-plus', () => adjustAudioDelay(50));
    bindMenuItem('menu-item-audio-delay-minus', () => adjustAudioDelay(-50));
    bindMenuItem('menu-item-audio-delay-reset', resetAudioDelay);
    bindMenuItem('menu-item-mute', toggleMute);
    bindMenuItem('menu-item-vol-up', () => adjustVolume(0.05));
    bindMenuItem('menu-item-vol-down', () => adjustVolume(-0.05));

    // Video Menu Actions (Aspect Ratio & Fullscreen)
    bindMenuItem('menu-item-native', toggleNativePlayback);
    bindMenuItem('menu-item-decoding', async () => {
      const message = await window.WordTapAPI.chooseVideoDecoder();
      if (message) showToast(message);
    });
    bindMenuItem('menu-item-fullscreen', toggleFullscreen);
    bindMenuItem('menu-item-zoom-in', () => adjustVideoZoom(25));
    bindMenuItem('menu-item-zoom-out', () => adjustVideoZoom(-25));
    bindMenuItem('menu-item-zoom-reset', () => adjustVideoZoom(0));
    bindMenuItem('menu-item-aspect-cycle', cycleAspectRatio);
    bindMenuItem('menu-item-aspect-auto', () => setAspectRatio('auto', 'Default (Auto)'));
    bindMenuItem('menu-item-aspect-16-9', () => setAspectRatio('16/9', '16:9 (Widescreen)'));
    bindMenuItem('menu-item-aspect-4-3', () => setAspectRatio('4/3', '4:3 (Standard TV)'));
    bindMenuItem('menu-item-aspect-16-10', () => setAspectRatio('16/10', '16:10'));
    bindMenuItem('menu-item-aspect-235', () => setAspectRatio('2.35/1', '2.35:1 (Cinema)'));
    bindMenuItem('menu-item-aspect-1-1', () => setAspectRatio('1/1', '1:1 (Square)'));
    bindMenuItem('menu-item-aspect-fill', () => setAspectRatio('fill', 'Fill Window'));

    // Subtitle Menu Actions
    bindMenuItem('menu-item-add-sub', async () => {
      const res = await window.WordTapAPI.openSubtitleFile();
      if (res && res.content) {
        loadSubtitles(res.content, `Loaded ${res.fileName}`, res.filePath, false);
      }
    });
    bindMenuItem('menu-item-sub-vlsub', openVLsubModal);
    bindMenuItem('menu-item-sub-style', openSubtitleStyleModal);
    bindMenuItem('menu-item-sub-size-plus', () => adjustSubCustomSize(2));
    bindMenuItem('menu-item-sub-size-minus', () => adjustSubCustomSize(-2));
    bindMenuItem('menu-item-toggle-sub', () => {
      subtitlesVisible = !subtitlesVisible;
      btnToggleSub.classList.toggle('active', subtitlesVisible);
      renderSubtitle(currentCue);
      showToast(subtitlesVisible ? 'Subtitles: Enabled' : 'Subtitles: Disabled');
    });
    bindMenuItem('menu-item-sub-delay-plus', () => adjustSubtitleDelay(100));
    bindMenuItem('menu-item-sub-delay-minus', () => adjustSubtitleDelay(-100));
    bindMenuItem('menu-item-sub-delay-reset', resetSubtitleDelay);

    // Tools Menu Actions
    bindMenuItem('menu-item-options', () => accountModal.classList.add('open'));
    bindMenuItem('menu-item-words', openSavedWordsModal);
    bindMenuItem('menu-item-account', () => accountModal.classList.add('open'));

    // View Menu Actions (EXACT MATCH FOR USER SCREENSHOT!)
    bindMenuItem('menu-item-vlsub', openVLsubModal);
    bindMenuItem('menu-item-theme-toggle', toggleTheme);
    bindMenuItem('menu-item-fs', toggleFullscreen);

    // Theme Toggle Controls
    if (btnThemeToggle) {
      btnThemeToggle.addEventListener('click', toggleTheme);
    }
    if (btnThemeDark) {
      btnThemeDark.addEventListener('click', () => applyTheme('dark', true));
    }
    if (btnThemeLight) {
      btnThemeLight.addEventListener('click', () => applyTheme('light', true));
    }
    if (btnThemeSystem) {
      btnThemeSystem.addEventListener('click', () => applyTheme('system', true));
    }

    // Help Menu Actions
    bindMenuItem('menu-item-help-shortcuts', () => helpModal.classList.add('open'));
    window.WordTapAPI.onUpdateStatus?.(message => showToast(message));
    const updateButton = document.getElementById('btn-update');
    async function checkPlayerUpdates() {
      if (updateButton.disabled) return;
      updateButton.disabled = true;
      updateButton.querySelector('span').textContent = 'Checking…';
      try {
        if (await window.WordTapAPI.checkUpdates() === false) showToast('Updates require an installed build');
      } catch {
        showToast('Could not check for updates. Please try again.');
      } finally {
        updateButton.disabled = false;
        updateButton.querySelector('span').textContent = 'Update';
      }
    }
    bindMenuItem('btn-update', checkPlayerUpdates);
    bindMenuItem('menu-item-updates', checkPlayerUpdates);
    bindMenuItem('menu-item-help-web', () => window.WordTapAPI.openExternal(WEBSITE_URL));

    // Subtitle Sync
    btnSyncMinus.addEventListener('click', () => adjustSubtitleDelay(-100));
    btnSyncPlus.addEventListener('click', () => adjustSubtitleDelay(100));
    syncDelayText.addEventListener('click', resetSubtitleDelay);

    // Subtitle Font & Size Actions
    if (btnSubFont) {
      btnSubFont.addEventListener('click', (e) => {
        e.stopPropagation();
        closeAllMenus();
        cycleSubFont();
      });
    }
    if (btnSubSize) {
      btnSubSize.addEventListener('click', (e) => {
        e.stopPropagation();
        closeAllMenus();
        cycleSubSize();
      });
    }

    // Submenu Individual Font Family Items Click
    document.querySelectorAll('.sub-font-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeAllMenus();
        const family = btn.getAttribute('data-font');
        if (family) {
          subFontFamily = family;
          saveSubtitleAppearance(true);
        }
      });
    });

    // Submenu Individual Font Size Items Click
    document.querySelectorAll('.sub-size-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeAllMenus();
        const sz = parseInt(btn.getAttribute('data-size'), 10);
        if (!isNaN(sz)) {
          subCustomSize = sz;
          saveSubtitleAppearance(true);
        }
      });
    });

    bindMenuItem('menu-sub-size-plus-item', () => adjustSubCustomSize(2));
    bindMenuItem('menu-sub-size-minus-item', () => adjustSubCustomSize(-2));
    bindMenuItem('menu-sub-size-custom-item', openSubtitleStyleModal);

    // Bottom Bar Font & Subtitle Options Button
    const btnFontOptions = document.getElementById('btn-font-options');
    if (btnFontOptions) {
      btnFontOptions.addEventListener('click', () => {
        if (subtitleStyleModal && subtitleStyleModal.classList.contains('open')) {
          closeSubtitleStyleModal();
        } else {
          openSubtitleStyleModal();
        }
      });
    }

    // Subtitle Style & Customization Modal Controls
    if (btnOpenSubStyleFromOptions) {
      btnOpenSubStyleFromOptions.addEventListener('click', () => {
        accountModal.classList.remove('open');
        openSubtitleStyleModal();
      });
    }
    if (btnCloseSubStyle) btnCloseSubStyle.addEventListener('click', closeSubtitleStyleModal);
    if (btnSubApplyClose) btnSubApplyClose.addEventListener('click', closeSubtitleStyleModal);

    if (subSelectFont) {
      subSelectFont.addEventListener('change', (e) => {
        subFontFamily = e.target.value;
        saveSubtitleAppearance(false);
      });
    }

    if (subSizeSlider) {
      subSizeSlider.addEventListener('input', (e) => {
        subCustomSize = parseInt(e.target.value, 10) || 28;
        if (subSizeInput) subSizeInput.value = subCustomSize;
        saveSubtitleAppearance(false);
      });
    }

    if (subSizeInput) {
      subSizeInput.addEventListener('change', (e) => {
        const val = Math.max(14, Math.min(72, parseInt(e.target.value, 10) || 28));
        subCustomSize = val;
        subSizeInput.value = val;
        if (subSizeSlider) subSizeSlider.value = val;
        saveSubtitleAppearance(false);
      });
    }

    // Size preset buttons
    document.querySelectorAll('.sub-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        subCustomSize = parseInt(btn.getAttribute('data-size'), 10) || 28;
        saveSubtitleAppearance(false);
      });
    });

    // Color pills
    document.querySelectorAll('.sub-color-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        subTextColor = pill.getAttribute('data-color') || '#FFFFFF';
        saveSubtitleAppearance(false);
      });
    });

    if (subCustomColor) {
      subCustomColor.addEventListener('input', (e) => {
        subTextColor = e.target.value;
        saveSubtitleAppearance(false);
      });
    }

    // Background control
    if (subBgStyleControl) {
      subBgStyleControl.querySelectorAll('.segment-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          subBgStyle = btn.getAttribute('data-bg') || 'none';
          saveSubtitleAppearance(false);
        });
      });
    }

    // Weight control
    if (subWeightControl) {
      subWeightControl.querySelectorAll('.segment-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          subFontWeight = btn.getAttribute('data-weight') || '700';
          saveSubtitleAppearance(false);
        });
      });
    }

    // Vertical Offset slider & direct number input & presets
    if (subOffsetSlider) {
      subOffsetSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        subBottomOffset = isNaN(val) ? 46 : val;
        if (subOffsetInput) subOffsetInput.value = subBottomOffset;
        if (subOffsetValue) subOffsetValue.textContent = `${subBottomOffset}px`;
        saveSubtitleAppearance(false);
      });
    }

    if (subOffsetInput) {
      const handleOffsetInput = (e) => {
        let val = parseInt(e.target.value, 10);
        if (isNaN(val)) val = 46;
        subBottomOffset = val;
        if (subOffsetSlider) subOffsetSlider.value = Math.max(0, Math.min(600, val));
        if (subOffsetValue) subOffsetValue.textContent = `${subBottomOffset}px`;
        saveSubtitleAppearance(false);
      };
      subOffsetInput.addEventListener('change', handleOffsetInput);
      subOffsetInput.addEventListener('input', handleOffsetInput);
    }

    document.querySelectorAll('.sub-offset-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = parseInt(btn.getAttribute('data-offset'), 10);
        subBottomOffset = isNaN(val) ? 46 : val;
        saveSubtitleAppearance(false);
      });
    });

    // Reset Defaults
    if (btnSubResetDefaults) {
      btnSubResetDefaults.addEventListener('click', () => {
        subCustomSize = 28;
        subFontFamily = 'Arial, "Trebuchet MS", sans-serif';
        subTextColor = '#FFFFFF';
        subBgStyle = 'none';
        subFontWeight = '700';
        subBottomOffset = 46;
        saveSubtitleAppearance(true);
        showToast('Subtitle style reset to default');
      });
    }

    // Preview words interactive click
    const previewWords = document.querySelectorAll('#sub-style-preview-stage .wt-word');
    previewWords.forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onWordClick(el, { text: "You're my new partner. That's right!" });
      });
    });

    // Shortcuts Help Modal
    btnHelp.addEventListener('click', () => helpModal.classList.add('open'));
    btnCloseHelp.addEventListener('click', () => helpModal.classList.remove('open'));

    // Popover Audio and Save Buttons
    popoverBtnAudio.addEventListener('click', () => {
      if (activeWordData) speakWord(activeWordData.rawWord);
    });

    popoverBtnSave.addEventListener('click', () => saveActiveWord(false));

    // Popover Hover Dismiss Timing: Wait for 1 sec like extension before disappearing!
    if (!wordPopover.dataset.hoverWired) {
      wordPopover.dataset.hoverWired = '1';
      wordPopover.addEventListener('mouseenter', () => {
        wordPopover.dataset.hovered = '1';
        clearTimeout(popoverHideTimer);
      });
      wordPopover.addEventListener('mouseleave', () => {
        delete wordPopover.dataset.hovered;
        clearTimeout(popoverHideTimer);
        // If video is paused, do NOT auto-close! Keep open for studying/reading.
        if (video && video.paused) {
          updatePopoverFooter();
          return;
        }
        schedulePopoverClose(AUTO_CLOSE_DELAY_MS);
      });
    }

    // Word Saving Mode & Options Controls
    function setSaveMode(mode) {
      translateSaveMode = mode;
      syncOptionsUI();
      window.WordTapAPI.saveConfig({ translateSaveMode: mode });
      saveCloudSettings({ translateSaveMode: mode });
    }

    if (btnModeManual) btnModeManual.addEventListener('click', () => setSaveMode('manual'));
    if (btnModeSubs) btnModeSubs.addEventListener('click', () => setSaveMode('subtitles_only'));
    if (btnModeAuto) btnModeAuto.addEventListener('click', () => setSaveMode('auto'));

    optSourceLang?.addEventListener('change', () => { sourceLang = optSourceLang.value; window.WordTapAPI.saveConfig({sourceLang}); updateOfflinePackStatus(); });
    optTranslationProvider?.addEventListener('change', () => {
      if (!['wordtap', 'google', 'udictionary'].includes(optTranslationProvider.value)) return;
      translationProvider = optTranslationProvider.value;
      window.WordTapAPI.saveConfig({ translationProvider });
      saveCloudSettings({ translationProvider });
    });
    if (optTargetLang) {
      optTargetLang.addEventListener('change', (e) => {
        targetLang = e.target.value;
        updateOfflinePackStatus();
        window.WordTapAPI.saveConfig({ targetLang });
        saveCloudSettings({ targetLang });
      });
    }

    if (chkPauseOnClick) {
      chkPauseOnClick.addEventListener('change', (e) => {
        pauseOnClick = e.target.checked;
        window.WordTapAPI.saveConfig({ pauseOnClick });
        saveCloudSettings({ pauseOnClick });
      });
    }

    // Account Modal
    btnAccount.addEventListener('click', () => {
      accountModal.classList.add('open');
      checkConnectionHealth(true);
    });
    btnCloseAccountModal.addEventListener('click', () => accountModal.classList.remove('open'));
    btnAuthSignin.addEventListener('click', handleSignIn);
    if (btnAccountGoogle) {
      btnAccountGoogle.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!window.WordTapAPI || !window.WordTapAPI.signInWithGoogle) {
          alert('Google sign-in is not supported in this build.');
          return;
        }

        btnAccountGoogle.disabled = true;
        if (accountGoogleText) accountGoogleText.textContent = 'Connecting to Google…';

        try {
          const session = await window.WordTapAPI.signInWithGoogle();
          if (session && session.access_token) {
            userSession = { ...session, owned: true };
            connectionIssue = null;
            if (window.WordTapAPI.saveConfig) {
              await window.WordTapAPI.saveConfig({ session: userSession });
            }
            updateAccountUI();
            if (accountModal) accountModal.classList.remove('open');
            ensureAudioNodes();
            resumeAudioContext();
            updateVolumeDisplay();
            showToast(`Connected as ${userSession.email}`);
            pushPendingOfflineWords();
          }
        } catch (err) {
          alert(`Google sign-in failed: ${err.message || 'Cancelled'}`);
        } finally {
          btnAccountGoogle.disabled = false;
          if (accountGoogleText) accountGoogleText.textContent = 'Continue with Google';
        }
      });
    }
    if (btnAuthReconnect) {
      btnAuthReconnect.addEventListener('click', async () => {
        btnAuthReconnect.disabled = true;
        btnAuthReconnect.textContent = 'Reconnecting...';
        try {
          const state = connectionIssue === 'auth_expired' ? 'disconnected' : await checkConnectionHealth(true);
          if (state === 'connected') {
            showToast('Reconnected to WordTap Cloud');
            syncSettingsFromCloud(true);
            pushPendingOfflineWords();
            return;
          }
          if (connectionIssue === 'auth_expired') {
            btnAuthReconnect.textContent = 'Sign in in browser...';
            showToast('Complete sign-in in your browser.');
            if (window.WordTapAPI && window.WordTapAPI.signInWithGoogle) {
              try {
                const session = await window.WordTapAPI.signInWithGoogle();
                if (session && session.access_token) {
                  userSession = { ...session, owned: true };
                  connectionIssue = null;
                  if (window.WordTapAPI.saveConfig) {
                    await window.WordTapAPI.saveConfig({ session: userSession });
                  }
                  updateAccountUI();
                  showToast(`Reconnected as ${userSession.email}`);
                  syncSettingsFromCloud(true);
                  pushPendingOfflineWords();
                  return;
                }
              } catch (err) {
                showToast(err?.message || 'Sign-in failed. Please try again.');
              }
            }
            accountLoggedInView.style.display = 'none';
            accountLoggedOutView.style.display = 'block';
            showToast('Please sign in again to reconnect');
          } else {
            showToast('Still offline — check your internet connection');
          }
        } finally {
          btnAuthReconnect.disabled = false;
          btnAuthReconnect.textContent = 'Reconnect';
        }
      });
    }
    btnAuthSignout.addEventListener('click', handleSignOut);
    btnOpenWeb.addEventListener('click', () => window.WordTapAPI.openExternal(WEBSITE_URL));

    // Network, Focus & OS Power Suspend/Resume Status Listeners
    window.addEventListener('offline', () => {
      updateOfflinePackStatus();
      connectionIssue = 'offline';
      updateAccountUI();
    });
    window.addEventListener('online', async () => {
      updateOfflinePackStatus();
      connectionIssue = null;
      updateAccountUI();
      const state = await checkConnectionHealth(true);
      if (state === 'connected') {
        syncSettingsFromCloud(true);
        pushPendingOfflineWords();
      }
    });
    window.addEventListener('focus', () => {
      if (userSession && !systemSuspended) {
        checkConnectionHealth(false);
        syncSettingsFromCloud(false);
      }
    });
    if (window.WordTapAPI && window.WordTapAPI.onPowerSuspendChange) {
      window.WordTapAPI.onPowerSuspendChange(async (suspended) => {
        systemSuspended = Boolean(suspended);
        updateAccountUI();
        if (!systemSuspended && userSession) {
          const state = await checkConnectionHealth(true);
          if (state === 'connected') {
            pushPendingOfflineWords();
          }
        }
      });
    }
    setInterval(() => {
      if (userSession && !systemSuspended && navigator.onLine !== false) {
        checkConnectionHealth(false).then(state => { if (state === 'connected') pushPendingOfflineWords(); });
        syncSettingsFromCloud(false);
      }
    }, 30000);

    // Saved Words Modal
    btnSavedWords.addEventListener('click', openSavedWordsModal);
    btnCloseSavedModal.addEventListener('click', () => savedWordsModal.classList.remove('open'));
    btnSavedOpenWeb.addEventListener('click', () => window.WordTapAPI.openExternal(WEBSITE_URL));

    // Play/Pause button and actions

    btnPlayPause.addEventListener('click', togglePlay);
    btnStop.addEventListener('click', () => {
      stopPlayback();
    });

    // YouTube-Style Hold-to-2x Speed on Left Mouse Press & Hold
    const videoWrapper = document.getElementById('video-wrapper');
    const holdSpeedBadge = document.getElementById('hold-speed-badge');
    const vlcContextMenu = document.getElementById('vlc-context-menu');
    const ctxPlayIcon = document.getElementById('ctx-play-icon');
    const ctxPlayLabel = document.getElementById('ctx-play-label');
    const ctxMuteLabel = document.getElementById('ctx-mute-label');
    const ctxFsLabel = document.getElementById('ctx-fs-label');
    const ctxSubToggleLabel = document.getElementById('ctx-sub-toggle-label');

    let holdSpeedTimer = null;
    let spaceHoldTimer = null;
    let isHoldSpeedActive = false;
    let isSpaceHoldActive = false;
    let preHoldSpeed = 1.0;
    let suppressNextVideoClick = false;

    const activateHoldSpeed = () => {
      if (!video.src || video.paused) return false;
      if (!isHoldSpeedActive) {
        preHoldSpeed = video.playbackRate || 1.0;
      }
      isHoldSpeedActive = true;
      video.playbackRate = 2.0;
      if (isAudioTranscoded && compatibleAudio && compatibleAudio.src) {
        compatibleAudio.playbackRate = 2.0;
      }
      if (holdSpeedBadge) holdSpeedBadge.classList.add('visible');
      return true;
    };

    const endHoldSpeed = (fromMouse = false) => {
      if (holdSpeedTimer) {
        clearTimeout(holdSpeedTimer);
        holdSpeedTimer = null;
      }
      if (spaceHoldTimer) {
        clearTimeout(spaceHoldTimer);
        spaceHoldTimer = null;
      }
      isSpaceHoldActive = false;
      if (isHoldSpeedActive) {
        isHoldSpeedActive = false;
        video.playbackRate = preHoldSpeed;
        if (isAudioTranscoded && compatibleAudio && compatibleAudio.src) {
          compatibleAudio.playbackRate = preHoldSpeed;
        }
        if (holdSpeedBadge) holdSpeedBadge.classList.remove('visible');
        if (fromMouse) {
          suppressNextVideoClick = true;
          setTimeout(() => { suppressNextVideoClick = false; }, 120);
        }
      }
    };

    video.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.ctrlKey) return;
      if (wordPopover && wordPopover.classList.contains('visible')) return;
      if (vlcContextMenu && vlcContextMenu.classList.contains('open')) return;
      if (!video.src || video.paused) return;

      if (holdSpeedTimer) clearTimeout(holdSpeedTimer);
      holdSpeedTimer = setTimeout(() => {
        holdSpeedTimer = null;
        activateHoldSpeed();
      }, 240);
    });

    const endMouseHoldSpeed = () => endHoldSpeed(true);
    video.addEventListener('mouseup', endMouseHoldSpeed);
    video.addEventListener('mouseleave', endMouseHoldSpeed);
    video.addEventListener('dblclick', endMouseHoldSpeed);
    window.addEventListener('blur', () => endHoldSpeed(false));

    video.addEventListener('click', () => {
      if (vlcContextMenu && vlcContextMenu.classList.contains('open')) {
        closeVlcContextMenu();
        return;
      }
      if (suppressNextVideoClick) {
        suppressNextVideoClick = false;
        return;
      }
      if (wordPopover.classList.contains('visible')) {
        closePopover(false);
      } else {
        togglePlay();
      }
    });

    // VLC-Style Right-Click Context Menu
    if (vlcContextMenu && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '')) {
      vlcContextMenu.querySelectorAll('.ctx-shortcut').forEach(el => {
        if (el.textContent) el.textContent = el.textContent.replace(/Ctrl\+/g, 'Cmd+');
      });
    }

    function closeVlcContextMenu() {
      if (!vlcContextMenu) return;
      vlcContextMenu.classList.remove('open');
      vlcContextMenu.setAttribute('aria-hidden', 'true');
    }

    function updateVlcContextMenuState() {
      if (!vlcContextMenu) return;
      const isPaused = video.paused;
      if (ctxPlayLabel) ctxPlayLabel.textContent = isPaused ? 'Play' : 'Pause';
      if (ctxPlayIcon) {
        ctxPlayIcon.innerHTML = isPaused
          ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>'
          : '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>';
      }
      if (ctxMuteLabel) ctxMuteLabel.textContent = userMuted ? 'Unmute' : 'Mute';
      if (ctxFsLabel) ctxFsLabel.textContent = appContainer.classList.contains('is-fullscreen') ? 'Exit Fullscreen' : 'Fullscreen';
      if (ctxSubToggleLabel) ctxSubToggleLabel.textContent = subtitlesVisible ? 'Hide Subtitles' : 'Show Subtitles';

      const curSpeed = Number(video.playbackRate || 1);
      vlcContextMenu.querySelectorAll('.ctx-check[data-ctx-speed]').forEach(el => {
        const s = Number(el.getAttribute('data-ctx-speed'));
        el.classList.toggle('active', Math.abs(curSpeed - s) < 0.05);
      });
      vlcContextMenu.querySelectorAll('.ctx-check[data-ctx-aspect]').forEach(el => {
        const a = el.getAttribute('data-ctx-aspect');
        el.classList.toggle('active', a === currentAspectVal);
      });
    }

    if (videoWrapper && vlcContextMenu) {
      videoWrapper.addEventListener('contextmenu', (e) => {
        if (e.target && e.target.closest && e.target.closest('#word-popover')) return;
        e.preventDefault();
        e.stopPropagation();
        endHoldSpeed();
        closeAllMenus();
        updateVlcContextMenuState();

        vlcContextMenu.classList.add('open');
        vlcContextMenu.setAttribute('aria-hidden', 'false');

        const menuRect = vlcContextMenu.getBoundingClientRect();
        const pad = 8;
        let left = e.clientX;
        let top = e.clientY;
        if (left + menuRect.width > window.innerWidth - pad) {
          left = Math.max(pad, window.innerWidth - menuRect.width - pad);
        }
        if (top + menuRect.height > window.innerHeight - pad) {
          top = Math.max(pad, window.innerHeight - menuRect.height - pad);
        }
        vlcContextMenu.style.left = `${left}px`;
        vlcContextMenu.style.top = `${top}px`;

        vlcContextMenu.querySelectorAll('.ctx-has-sub').forEach(subWrap => {
          subWrap.classList.remove('flip-left', 'flip-up');
          const sub = subWrap.querySelector('.ctx-submenu');
          if (!sub) return;
          const wrapRect = subWrap.getBoundingClientRect();
          if (wrapRect.right + 220 > window.innerWidth - pad) {
            subWrap.classList.add('flip-left');
          }
          if (wrapRect.top + 230 > window.innerHeight - pad) {
            subWrap.classList.add('flip-up');
          }
        });
      });

      vlcContextMenu.addEventListener('click', async (e) => {
        const btn = e.target.closest('.ctx-item[data-ctx-action]');
        if (!btn) return;
        e.stopPropagation();
        const action = btn.getAttribute('data-ctx-action');
        closeVlcContextMenu();

        switch (action) {
          case 'play-pause': togglePlay(); break;
          case 'stop':
            stopPlayback();
            break;
          case 'prev':
            stepPlayback(-5);
            showToast('-00:05');
            break;
          case 'next':
            stepPlayback(5);
            showToast('+00:05');
            break;
          case 'mute': toggleMute(); break;
          case 'vol-up': adjustVolume(0.05); break;
          case 'vol-down': adjustVolume(-0.05); break;
          case 'audio-fix':
            if (!currentFilePath) showToast('Please open a media file first');
            else transcodeAndAttachAudio(currentFilePath);
            break;
          case 'audio-delay-plus': adjustAudioDelay(50); break;
          case 'audio-delay-minus': adjustAudioDelay(-50); break;
          case 'fullscreen': toggleFullscreen(); break;
          case 'zoom-in': adjustVideoZoom(25); break;
          case 'zoom-out': adjustVideoZoom(-25); break;
          case 'zoom-reset': adjustVideoZoom(0); break;
          case 'aspect-cycle': cycleAspectRatio(); break;
          case 'aspect-auto': setAspectRatio('auto', 'Default (Auto)'); break;
          case 'aspect-16-9': setAspectRatio('16/9', '16:9 (Widescreen)'); break;
          case 'aspect-4-3': setAspectRatio('4/3', '4:3 (Standard TV)'); break;
          case 'aspect-16-10': setAspectRatio('16/10', '16:10'); break;
          case 'aspect-235': setAspectRatio('2.35/1', '2.35:1 (Cinema)'); break;
          case 'aspect-1-1': setAspectRatio('1/1', '1:1 (Square)'); break;
          case 'aspect-fill': setAspectRatio('fill', 'Fill Window'); break;
          case 'add-sub': {
            const res = await window.WordTapAPI.openSubtitleFile();
            if (res && res.content) loadSubtitles(res.content, `Loaded ${res.fileName}`, res.filePath, false);
            break;
          }
          case 'sub-vlsub': openVLsubModal(); break;
          case 'toggle-sub':
            subtitlesVisible = !subtitlesVisible;
            btnToggleSub.classList.toggle('active', subtitlesVisible);
            renderSubtitle(currentCue);
            showToast(subtitlesVisible ? 'Subtitles: Enabled' : 'Subtitles: Disabled');
            break;
          case 'sub-style': openSubtitleStyleModal(); break;
          case 'sub-delay-plus': adjustSubtitleDelay(100); break;
          case 'sub-delay-minus': adjustSubtitleDelay(-100); break;
          case 'speed-075': setPlaybackSpeed(0.75, true); break;
          case 'speed-100': setPlaybackSpeed(1.0, true); break;
          case 'speed-125': setPlaybackSpeed(1.25, true); break;
          case 'speed-150': setPlaybackSpeed(1.5, true); break;
          case 'speed-200': setPlaybackSpeed(2.0, true); break;
          case 'replay': replayCurrentLine(); break;
          case 'theme-toggle': toggleTheme(); break;
          case 'saved-words': openSavedWordsModal(); break;
          case 'options': if (accountModal) accountModal.classList.add('open'); break;
          case 'open-file': {
            const res = await window.WordTapAPI.openVideoFile();
            if (res) playMediaPayload(res);
            break;
          }
          case 'quit':
            if (window.WordTapAPI && window.WordTapAPI.quitApp) window.WordTapAPI.quitApp();
            break;
        }
      });

      document.addEventListener('mousedown', (e) => {
        if (vlcContextMenu.classList.contains('open') && !vlcContextMenu.contains(e.target)) {
          closeVlcContextMenu();
        }
      });
      window.addEventListener('blur', closeVlcContextMenu);
    }

    video.addEventListener('play', () => {
      iconPlay.style.display = 'none';
      iconPause.style.display = 'block';
      audioUnmuteBanner.style.display = 'none';
      resumeAudioContext();
      updateVolumeDisplay();
      if (isAudioTranscoded && compatibleAudio && compatibleAudio.src) {
        if (compatibleAudio.paused) {
          compatibleAudio.play().catch(() => {});
        }
        syncAudioWithVideo();
      }
      if (wordPopover && wordPopover.classList.contains('visible') && !wordPopover.dataset.hovered) {
        updatePopoverFooter();
        schedulePopoverClose(AUTO_CLOSE_DELAY_MS);
      }
      resetControlsTimeout();
    });

    video.addEventListener('pause', () => {
      iconPlay.style.display = 'block';
      iconPause.style.display = 'none';
      if (isAudioTranscoded && compatibleAudio && !compatibleAudio.paused) {
        compatibleAudio.pause();
      }
      clearTimeout(popoverHideTimer);
      if (wordPopover && wordPopover.classList.contains('visible')) {
        updatePopoverFooter();
      }
      showControls();
    });

    video.addEventListener('ended', () => {
      iconPlay.style.display = 'block';
      iconPause.style.display = 'none';
      subtitleDelayMs = 0;
      audioDelayMs = 0;
      updateSyncDelayUI();
      if (isAudioTranscoded && compatibleAudio && !compatibleAudio.paused) {
        compatibleAudio.pause();
      }
      showControls();
      showToast('Playback finished (Sync reset to 0ms)');
    });

    video.addEventListener('seeked', () => {
      if (isScrubbing || video.seeking) return;
      if (sliderSeekPending) {
        sliderSeekPending = false;
        if (isAudioTranscoded && currentFilePath) {
          startLiveAudioStream(video.currentTime, activeAudioTrackIndex, resumeAfterScrub);
        } else if (resumeAfterScrub) {
          resumeAfterScrub = false;
          video.play().catch(() => {});
        }
        return;
      }
      if (!isScrubbing && !liveAudioResyncing && isAudioTranscoded && currentFilePath) {
        const audioElapsed = compatibleAudio ? (compatibleAudio.currentTime || 0) : 0;
        const currentAudioTime = audioStreamStartTime + audioElapsed + (audioDelayMs / 1000);
        if (Math.abs(video.currentTime - currentAudioTime) > 0.4) {
          holdForSeek(!video.paused);
          startLiveAudioStream(video.currentTime, activeAudioTrackIndex, resumeAfterScrub);
        } else {
          syncAudioWithVideo();
        }
      }
    });

    video.addEventListener('ratechange', () => {
      if (isAudioTranscoded && compatibleAudio && compatibleAudio.src) {
        compatibleAudio.playbackRate = video.playbackRate;
      }
    });

    // Video Time Updates & Subtitle Matching
    video.addEventListener('timeupdate', () => {
      if (isScrubbing) return;
      const cur = video.currentTime;
      const dur = video.duration || 0;

      currentTimeEl.textContent = formatTime(cur);
      totalDurationEl.textContent = formatTime(dur);

      if (dur > 0) {
        const pct = (cur / dur) * 100;
        scrubberPlayed.style.width = `${pct}%`;
        scrubberThumb.style.left = `${pct}%`;
      }

      // Continuous sample-accurate audio sync
      syncAudioWithVideo();

      // Periodic media session persistence (every 2s)
      const now = Date.now();
      if (now - lastSessionSaveTime > 2000) {
        lastSessionSaveTime = now;
        saveCurrentMediaSession(false);
      }

      // Check Subtitles
      if (cues.length > 0) {
        const adjustedTime = cur - (subtitleDelayMs / 1000);
        let foundIdx = -1;
        for (let i = 0; i < cues.length; i++) {
          if (adjustedTime >= cues[i].start && adjustedTime <= cues[i].end) {
            foundIdx = i;
            break;
          }
        }

        if (foundIdx !== -1 && foundIdx !== activeCueIdx) {
          activeCueIdx = foundIdx;
          currentCue = cues[foundIdx];
          renderSubtitle(currentCue);
        } else if (foundIdx === -1 && currentCue !== null) {
          activeCueIdx = -1;
          currentCue = null;
          renderSubtitle(null);
        }
      }
    });

    // Scrubber Seeking
    function previewScrub(e) {
      const rect = scrubberContainer.getBoundingClientRect();
      if (!rect.width) return;
      const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const pct = pos * 100;
      scrubberPlayed.style.width = `${pct}%`;
      scrubberThumb.style.left = `${pct}%`;

      if (video.duration) {
        const targetTime = pos * video.duration;
        currentTimeEl.textContent = formatTime(targetTime);
        timeTooltip.style.left = `${pos * rect.width}px`;
        timeTooltip.textContent = formatTime(targetTime);
        timeTooltip.style.opacity = '1';
        scrubTarget = targetTime;
      }
    }

    scrubberContainer.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !Number.isFinite(video.duration) || !video.duration) return;
      cancelSteps();
      scrubTarget = video.currentTime;
      holdForSeek(resumeAfterScrub || !video.paused);
      e.preventDefault();
      isScrubbing = true;
      scrubberContainer.classList.add('scrubbing');
      previewScrub(e);
    });

    window.addEventListener('mousemove', (e) => {
      if (isScrubbing) {
        previewScrub(e);
      }
    });

    function finishScrub(e) {
      if (isScrubbing) {
        if (e.type === 'mouseup') previewScrub(e);
        isScrubbing = false;
        scrubberContainer.classList.remove('scrubbing');
        const rect = scrubberContainer.getBoundingClientRect();
        const overScrubber = e && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
        if (!overScrubber) {
          timeTooltip.style.opacity = '0';
        }
        sliderSeekPending = true;
        video.currentTime = scrubTarget;
        resetControlsTimeout();
      }
    }
    window.addEventListener('mouseup', finishScrub);
    window.addEventListener('blur', finishScrub);

    // Scrubber Tooltip Hover
    scrubberContainer.addEventListener('mousemove', (e) => {
      if (isScrubbing || !video.duration) return;
      const rect = scrubberContainer.getBoundingClientRect();
      const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const previewTime = pos * video.duration;
      timeTooltip.style.left = `${e.clientX - rect.left}px`;
      timeTooltip.textContent = formatTime(previewTime);
      timeTooltip.style.opacity = '1';
    });

    scrubberContainer.addEventListener('mouseleave', () => {
      if (!isScrubbing) {
        timeTooltip.style.opacity = '0';
      }
    });

    // Replay Line (S key or button)
    function replayCurrentLine() {
      if (currentCue) {
        const target = Math.max(0, currentCue.start + (subtitleDelayMs / 1000));
        seekPlayback(target, true);
        showToast('Replaying line');
      } else if (cues.length > 0) {
        const cur = video.currentTime - (subtitleDelayMs / 1000);
        const prevCue = cues.findLast(c => c.start <= cur);
        if (prevCue) {
          const target = Math.max(0, prevCue.start + (subtitleDelayMs / 1000));
          seekPlayback(target, true);
          showToast('Replaying line');
        }
      }
    }
    btnReplayLine.addEventListener('click', replayCurrentLine);

    // Seek buttons (-5s, +5s)
    btnSeekBack.addEventListener('click', () => {
      const target = Math.max(0, video.currentTime - 5);
      seekPlayback(target);
      showToast('-00:05');
    });
    btnSeekFwd.addEventListener('click', () => {
      const target = Math.min(video.duration || 0, video.currentTime + 5);
      seekPlayback(target);
      showToast('+00:05');
    });

    // Speed Bar Controls (Slider, Steps, Wheel, Click-to-Reset)
    if (speedSlider) {
      speedSlider.addEventListener('input', (e) => {
        setPlaybackSpeed(parseFloat(e.target.value), true);
      });
    }

    if (btnSpeedMinus) {
      btnSpeedMinus.addEventListener('click', (e) => {
        e.stopPropagation();
        adjustPlaybackSpeed(-0.1);
      });
    }

    if (btnSpeedPlus) {
      btnSpeedPlus.addEventListener('click', (e) => {
        e.stopPropagation();
        adjustPlaybackSpeed(0.1);
      });
    }

    if (speedGroup) {
      speedGroup.addEventListener('wheel', (e) => {
        e.preventDefault();
        adjustPlaybackSpeed(e.deltaY < 0 ? 0.1 : -0.1);
      }, { passive: false });
    }

    if (btnSpeed) {
      btnSpeed.addEventListener('click', (e) => {
        e.stopPropagation();
        // If not at normal 1.0x, clicking the badge resets to 1.0x (=)
        if (Math.abs((video.playbackRate || 1.0) - 1.0) > 0.04) {
          setPlaybackSpeed(1.0, true);
        } else {
          // If already 1.0x, cycle through presets
          currentSpeedIndex = (currentSpeedIndex + 1) % speeds.length;
          setPlaybackSpeed(speeds[currentSpeedIndex], true);
        }
      });
    }

    // Subtitle Toggle (CC)
    btnToggleSub.addEventListener('click', () => {
      subtitlesVisible = !subtitlesVisible;
      btnToggleSub.classList.toggle('active', subtitlesVisible);
      renderSubtitle(currentCue);
      showToast(subtitlesVisible ? 'Subtitles: Enabled' : 'Subtitles: Disabled');
    });

    // Volume & Sound Handling Listeners (uses outer scoped functions)
    btnMute.addEventListener('click', toggleMute);
    if (volumePercentLabel) {
      volumePercentLabel.style.cursor = 'pointer';
      volumePercentLabel.title = 'Click to mute/unmute';
      volumePercentLabel.addEventListener('click', toggleMute);
    }

    volumeSlider.addEventListener('input', (e) => {
      setVolume(parseFloat(e.target.value));
    });

    // Mouse wheel support on volume controls (VLC style)
    const volumeGroup = document.querySelector('.volume-group');
    if (volumeGroup) {
      volumeGroup.addEventListener('wheel', (e) => {
        e.preventDefault();
        adjustVolume(e.deltaY < 0 ? 0.05 : -0.05);
      }, { passive: false });
    }

    btnFullscreen.addEventListener('click', toggleFullscreen);
    video.addEventListener('dblclick', toggleFullscreen);

    // Mouse & Keyboard Activity Tracking for Fullscreen Auto-Hide Controls
    appContainer.addEventListener('mousemove', (e) => {
      if (e.clientX === lastMouseX && e.clientY === lastMouseY) return;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      resetControlsTimeout();
    });

    appContainer.addEventListener('mousedown', resetControlsTimeout);
    document.addEventListener('keydown', resetControlsTimeout);

    topVlcMenu.addEventListener('mouseenter', () => {
      isMouseOverControls = true;
      showControls();
    });
    topVlcMenu.addEventListener('mouseleave', () => {
      isMouseOverControls = false;
      resetControlsTimeout();
    });

    vlcBottomBar.addEventListener('mouseenter', () => {
      isMouseOverControls = true;
      showControls();
    });
    vlcBottomBar.addEventListener('mouseleave', () => {
      isMouseOverControls = false;
      resetControlsTimeout();
    });

    // Drag & Drop Handling
    appContainer.addEventListener('dragover', (e) => {
      e.preventDefault();
    });

    appContainer.addEventListener('drop', async (e) => {
      e.preventDefault();

      if (e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        const ext = file.name.split('.').pop().toLowerCase();

        if (['srt', 'vtt', 'sub'].includes(ext)) {
          const droppedSubPath = (window.WordTapAPI && window.WordTapAPI.getPathForFile) ? window.WordTapAPI.getPathForFile(file) : (file.path || '');
          const reader = new FileReader();
          reader.onload = (re) => {
            loadSubtitles(re.target.result, `Loaded ${file.name}`, droppedSubPath, false);
          };
          reader.readAsText(file);
        } else if (['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'ts', 'flv'].includes(ext)) {
          const payload = await window.WordTapAPI.openDroppedMedia(file).catch(() => null);
          if (payload) playMediaPayload(payload);
          else playVideoFile(URL.createObjectURL(file), file.name);
        }
      }
    });

    // Session Persistence on Unload, Pause, and Seek
    window.addEventListener('beforeunload', () => {
      saveCurrentMediaSession(true);
    });
    window.addEventListener('unload', () => {
      saveCurrentMediaSession(true);
    });
    video.addEventListener('pause', () => {
      saveCurrentMediaSession(false);
    });
    video.addEventListener('seeked', () => {
      saveCurrentMediaSession(false);
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
        if (e.code === 'Escape') {
          if (subtitleStyleModal && subtitleStyleModal.classList.contains('open')) {
            closeSubtitleStyleModal();
          } else if (vlsubModal && vlsubModal.classList.contains('open')) {
            closeVLsubModal();
          }
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyO') {
        e.preventDefault();
        window.WordTapAPI.openVideoFile().then(res => {
          if (res) playMediaPayload(res);
        });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyQ') {
        e.preventDefault();
        if (window.WordTapAPI && window.WordTapAPI.quitApp) {
          window.WordTapAPI.quitApp();
        }
        return;
      }

      if (e.code === 'Escape' && typeof closeVlcContextMenu === 'function') {
        closeVlcContextMenu();
      }

      if (e.altKey && (e.code === 'KeyS' || e.code === 'KeyF')) {
        e.preventDefault();
        if (subtitleStyleModal && subtitleStyleModal.classList.contains('open')) {
          closeSubtitleStyleModal();
        } else {
          openSubtitleStyleModal();
        }
        return;
      }

      if (e.altKey && e.code === 'KeyA') {
        e.preventDefault();
        cycleSubSize();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        adjustSubCustomSize(2);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        adjustSubCustomSize(-2);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (wordPopover.classList.contains('visible') && activeWordData) {
          speakWord(activeWordData.rawWord);
          return;
        }
        if (!video.src || video.paused) {
          togglePlay();
          return;
        }
        if (spaceHoldTimer) clearTimeout(spaceHoldTimer);
        spaceHoldTimer = setTimeout(() => {
          spaceHoldTimer = null;
          if (activateHoldSpeed()) {
            isSpaceHoldActive = true;
          }
        }, 220);
      } else if (e.code === 'Escape') {
        closeAllMenus();
        if (subtitleStyleModal && subtitleStyleModal.classList.contains('open')) {
          closeSubtitleStyleModal();
        } else if (vlsubModal && vlsubModal.classList.contains('open')) {
          closeVLsubModal();
        } else if (wordPopover.classList.contains('visible')) {
          closePopover(true);
        } else if (helpModal.classList.contains('open')) {
          helpModal.classList.remove('open');
        } else if (accountModal.classList.contains('open')) {
          accountModal.classList.remove('open');
        } else if (savedWordsModal.classList.contains('open')) {
          savedWordsModal.classList.remove('open');
        } else {
          if (window.WordTapAPI && window.WordTapAPI.isFullscreen) {
            window.WordTapAPI.isFullscreen().then(isFS => {
              if (isFS) toggleFullscreen();
            });
          }
        }
      } else if (e.code === 'KeyF') {
        toggleFullscreen();
      } else if (e.code === 'KeyM') {
        toggleMute();
      } else if (e.code === 'KeyT') {
        toggleTheme();
      } else if (e.code === 'KeyS') {
        replayCurrentLine();
      } else if (e.code === 'KeyC') {
        subtitlesVisible = !subtitlesVisible;
        btnToggleSub.classList.toggle('active', subtitlesVisible);
        renderSubtitle(currentCue);
      } else if (e.code === 'KeyA') {
        cycleAspectRatio();
      } else if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) {
        helpModal.classList.toggle('open');
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        e.preventDefault();
        const delta = e.code === 'ArrowRight' ? 5 : -5;
        stepPlayback(delta, e.repeat);
        showToast(delta > 0 ? '+00:05' : '-00:05');
      } else if (e.code === 'ArrowUp') {
        adjustVolume(0.05);
      } else if (e.code === 'ArrowDown') {
        adjustVolume(-0.05);
      } else if (e.code === 'KeyJ') {
        adjustAudioDelay(-50);
      } else if (e.code === 'KeyK') {
        adjustAudioDelay(50);
      } else if (e.code === 'KeyG') {
        adjustSubtitleDelay(-50);
      } else if (e.code === 'KeyH') {
        adjustSubtitleDelay(50);
      } else if (e.code === 'BracketLeft') {
        e.preventDefault();
        adjustPlaybackSpeed(-0.1);
      } else if (e.code === 'BracketRight') {
        e.preventDefault();
        adjustPlaybackSpeed(0.1);
      } else if (!e.ctrlKey && !e.metaKey && (e.key === '=' || (e.code === 'Equal' && !e.shiftKey))) {
        e.preventDefault();
        setPlaybackSpeed(1.0, true);
      } else if (!e.ctrlKey && !e.metaKey && (e.key === '+' || e.code === 'NumpadAdd' || (e.code === 'Equal' && e.shiftKey))) {
        e.preventDefault();
        adjustPlaybackSpeed(0.5);
      } else if (!e.ctrlKey && !e.metaKey && (e.key === '-' || e.code === 'Minus' || e.code === 'NumpadSubtract')) {
        e.preventDefault();
        adjustPlaybackSpeed(-0.5);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code !== 'Space') return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      e.preventDefault();
      if (spaceHoldTimer) {
        clearTimeout(spaceHoldTimer);
        spaceHoldTimer = null;
        togglePlay();
      } else if (isSpaceHoldActive) {
        endHoldSpeed(false);
      }
    });
  }

  setupAuthGate();
  init();
  window.WordTapPlaybackTools.mount({video, getFileKey: () => currentFilePath, getCue: () => currentCue && ({start: currentCue.start + subtitleDelayMs / 1000, end: currentCue.end + subtitleDelayMs / 1000}), seek: t => seekPlayback(t), setSpeed: setPlaybackSpeed, setEqualizer, pickFiles: () => window.WordTapAPI.openPlaylist(), playFile: playMediaPayload, formatTime, toast: showToast, closeMenus: closeAllMenus});
})();

