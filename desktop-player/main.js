const { app, BrowserWindow, Menu, ipcMain, dialog, shell, powerMonitor, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const xmlrpc = require('xmlrpc');
const zlib = require('zlib');

function resolveFfmpegPath() {
  const exeName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  let resolved = null;
  try {
    resolved = require('@ffmpeg-installer/ffmpeg').path;
  } catch (e) {
    console.warn('ffmpeg installer error:', e);
  }

  // When packaged in Electron (.asar), binary executables are unpacked to app.asar.unpacked
  if (resolved && typeof resolved === 'string') {
    if (resolved.includes('app.asar')) {
      const unpacked = resolved.replace('app.asar', 'app.asar.unpacked');
      if (fs.existsSync(unpacked)) {
        if (process.platform !== 'win32') {
          try { fs.chmodSync(unpacked, 0o755); } catch {}
        }
        return unpacked;
      }
    }
    if (fs.existsSync(resolved)) {
      if (process.platform !== 'win32') {
        try { fs.chmodSync(resolved, 0o755); } catch {}
      }
      return resolved;
    }
  }

  const resPath = process.resourcesPath || path.join(__dirname, '..');
  const platArch = `${process.platform}-${process.arch}`;
  const platDirs = Array.from(new Set([platArch, 'darwin-arm64', 'darwin-x64', 'win32-x64', 'linux-x64']));

  const candidates = [];
  for (const dir of platDirs) {
    const bin = dir.startsWith('win32') ? 'ffmpeg.exe' : 'ffmpeg';
    candidates.push(
      path.join(resPath, 'app.asar.unpacked', 'node_modules', '@ffmpeg-installer', dir, bin),
      path.join(resPath, 'node_modules', '@ffmpeg-installer', dir, bin),
      path.join(resPath, 'app', 'node_modules', '@ffmpeg-installer', dir, bin),
      path.join(__dirname, 'node_modules', '@ffmpeg-installer', dir, bin),
      path.join(__dirname, '..', 'node_modules', '@ffmpeg-installer', dir, bin)
    );
  }
  candidates.push(
    path.join(resPath, 'app.asar.unpacked', exeName),
    path.join(resPath, exeName)
  );
  if (process.platform === 'darwin') {
    candidates.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/local/bin/ffmpeg');
  } else if (process.platform === 'win32') {
    candidates.push('C:\\ffmpeg\\bin\\ffmpeg.exe');
  } else {
    candidates.push('/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg');
  }
  candidates.push(exeName);

  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c)) {
        if (process.platform !== 'win32') {
          try { fs.chmodSync(c, 0o755); } catch {}
        }
        return c;
      }
    } catch (_) {}
  }

  return null;
}

let ffmpegPath = resolveFfmpegPath();
console.log('[WordTap Audio Engine] Resolved FFmpeg path:', ffmpegPath);

// CRITICAL AUDIO & VIDEO FIX: Allow automatic audio playback and hardware decoding
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-features', 'PreloadMediaEngagementData');
app.commandLine.appendSwitch('enable-features', 'PlatformHEVCDecoderSupport');
// Let Chromium select compatible drivers, rasterization and texture transport.

function setupApplicationMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  const template = [
    {
      label: app.name || 'WordTap',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        { role: 'close' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

setupApplicationMenu();

// Register custom deep link protocol: wordtap://
try {
  if (process.defaultApp) {
    if (process.argv.length >= 2) {
      app.setAsDefaultProtocolClient('wordtap', process.execPath, [path.resolve(process.argv[1])]);
    }
  } else {
    app.setAsDefaultProtocolClient('wordtap');
  }
} catch (e) {
  console.warn('Protocol client registration error:', e);
}

let mainWindow = null;

// Determine path for saved words and configuration
const DATA_DIR = path.join(app.getPath('userData'), 'WordTapVLC');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const SAVED_WORDS_FILE = path.join(DATA_DIR, 'saved_words.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

// Decoder selection is process-wide and must happen before Electron is ready.
const softwareFlag = path.join(DATA_DIR, 'software-decoding');
const softwareAtStartup = fs.existsSync(softwareFlag);
if (softwareAtStartup) {
  app.commandLine.appendSwitch('disable-accelerated-video-decode');
} else if (!app.commandLine.hasSwitch('disable-accelerated-video-decode')) {
  app.commandLine.appendSwitch('enable-accelerated-video-decode');
}

async function chooseVideoDecoder() {
  const softwareNext = fs.existsSync(softwareFlag);
  const gpu = app.getGPUFeatureStatus().video_decode;
  const status = app.commandLine.hasSwitch('disable-accelerated-video-decode')
    ? 'Hardware decoding is disabled.'
    : /^enabled/.test(gpu) ? 'Hardware decoding is available for supported videos.'
    : !gpu || gpu === 'undefined' ? 'GPU availability is still being checked.'
    : 'Hardware decoding is unavailable. WordTap will use software decoding.';
  const mode = softwareNext ? 'Software' : 'Automatic';
  const {response} = await dialog.showMessageBox(mainWindow, {
    type: 'info', title: 'Video Decoding', message: status,
    detail: 'Automatic uses the GPU when supported and falls back to the CPU. Choose Software if you see playback glitches.\n\n' +
      (softwareNext === softwareAtStartup ? 'Selected mode: ' : 'After restart: ') + mode,
    buttons: ['Automatic', 'Software', 'Cancel'], defaultId: softwareNext ? 1 : 0, cancelId: 2
  });
  if (response === 2 || (response === 1) === softwareNext) return;
  try {
    if (response === 1) fs.writeFileSync(softwareFlag, '1');
    else fs.rmSync(softwareFlag, {force:true});
    return (response === 1) === softwareAtStartup ? 'Pending change canceled' :
      'Video decoding will change after restarting WordTap';
  } catch {
    return 'Could not save video decoding preference';
  }
}

const offlineRuntime = app.isPackaged
  ? path.join(process.resourcesPath, 'offline-runtime')
  : path.join(__dirname, 'offline-runtime-dist', 'wordtap-offline');
const offlineTranslator = require('./offline-translation').createOfflineTranslator(
  path.join(DATA_DIR, 'offline-translation'), undefined, offlineRuntime
);

function cleanPath(p) {
  if (!p) return '';
  let cleaned = String(p).trim();
  if ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

const MEDIA_EXTENSIONS = new Set([
  '.mp4', '.mkv', '.webm', '.mov', '.avi', '.m4v', '.ts', '.flv',
  '.wmv', '.mpg', '.mpeg', '.m2ts', '.vob', '.3gp', '.ogv', '.m4a', '.mp3'
]);

function extractFilePathFromArgs(args) {
  if (!Array.isArray(args)) return null;
  const isDev = !app.isPackaged;
  const startIndex = isDev ? 2 : 1;

  // Pass 1: Look for explicit media extension
  for (let i = startIndex; i < args.length; i++) {
    const raw = args[i];
    if (!raw) continue;
    const cleaned = cleanPath(raw);
    if (!cleaned || cleaned.startsWith('--') || cleaned.startsWith('-') || cleaned.startsWith('wordtap://')) continue;

    try {
      const ext = path.extname(cleaned).toLowerCase();
      if (MEDIA_EXTENSIONS.has(ext)) {
        const resolved = path.resolve(cleaned);
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          return resolved;
        }
      }
    } catch {}
  }

  // Pass 2: Look for any valid existing file
  for (let i = startIndex; i < args.length; i++) {
    const raw = args[i];
    if (!raw) continue;
    const cleaned = cleanPath(raw);
    if (!cleaned || cleaned.startsWith('--') || cleaned.startsWith('-') || cleaned.startsWith('wordtap://')) continue;

    try {
      const resolved = path.resolve(cleaned);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return resolved;
      }
    } catch {}
  }

  return null;
}

function findAdjacentSubtitle(videoPath) {
  try {
    const dir = path.dirname(videoPath);
    const ext = path.extname(videoPath);
    const base = path.basename(videoPath, ext);

    const candidates = [
      path.join(dir, `${base}.srt`),
      path.join(dir, `${base}.en.srt`),
      path.join(dir, `${base}.vtt`),
      path.join(dir, `${base}.en.vtt`),
      path.join(dir, `${base}.ar.srt`)
    ];

    for (const c of candidates) {
      if (fs.existsSync(c)) {
        return c;
      }
    }
  } catch {}
  return null;
}

function saveSubtitleToDisk(videoPath, rawFileName, langCode, content) {
  try {
    let cleanName = (rawFileName || '').replace(/[/\\?%*:|"<>]/g, '_').trim();
    if (!cleanName.toLowerCase().endsWith('.srt') && !cleanName.toLowerCase().endsWith('.vtt')) {
      cleanName = cleanName ? `${cleanName}.srt` : `subtitle.${langCode || 'en'}.srt`;
    }

    // Option A: Save in the same folder as the video (just like VLC does)
    if (videoPath) {
      try {
        const videoDir = path.dirname(videoPath);
        if (fs.existsSync(videoDir)) {
          const targetPath = path.join(videoDir, cleanName);
          fs.writeFileSync(targetPath, content, {encoding:'utf-8', flag:'wx'});
          approvedSubtitles.add(canonicalFile(targetPath));
          console.log(`Saved subtitle next to video: ${targetPath}`);
          return targetPath;
        }
      } catch (err) {
        console.warn('Could not save subtitle next to video (permissions/readonly):', err);
      }
    }

    // Option B: Fallback to user Downloads folder
    try {
      const downloadsDir = app.getPath('downloads');
      if (fs.existsSync(downloadsDir)) {
        const targetPath = path.join(downloadsDir, cleanName);
        fs.writeFileSync(targetPath, content, {encoding:'utf-8', flag:'wx'});
          approvedSubtitles.add(canonicalFile(targetPath));
        console.log(`Saved subtitle in Downloads: ${targetPath}`);
        return targetPath;
      }
    } catch (err) {
      console.warn('Could not save subtitle in downloads:', err);
    }

    // Option C: Fallback to DATA_DIR/subtitles
    const subsDir = path.join(DATA_DIR, 'subtitles');
    if (!fs.existsSync(subsDir)) {
      fs.mkdirSync(subsDir, { recursive: true });
    }
    const targetPath = path.join(subsDir, cleanName);
    fs.writeFileSync(targetPath, content, {encoding:'utf-8', flag:'wx'});
          approvedSubtitles.add(canonicalFile(targetPath));
    console.log(`Saved subtitle in AppData: ${targetPath}`);
    return targetPath;
  } catch (err) {
    console.error('Fatal error in saveSubtitleToDisk:', err);
    return null;
  }
}

const approvedMedia = new Set();
const approvedSubtitles = new Set();
function secureHandle(channel, handler) { ipcMain.handle(channel, (event, ...args) => { if (!trustedSender(event)) throw new Error("Untrusted IPC sender"); return handler(event, ...args); }); }
function trustedSender(event) {
  return mainWindow && event.sender === mainWindow.webContents && event.senderFrame === mainWindow.webContents.mainFrame;
}
function canonicalFile(filePath) {
  try { return typeof filePath === 'string' && fs.statSync(filePath).isFile() ? fs.realpathSync(filePath) : null; } catch { return null; }
}
function approveMedia(filePath) {
  const real = canonicalFile(filePath);
  if (!real || !/\.(mp4|mkv|webm|mov|avi|m4v|ts|flv|wmv|m4a|mp3|mpg|mpeg)$/i.test(real)) return false;
  approvedMedia.add(real); return true;
}
function mediaAllowed(filePath) { return approvedMedia.has(canonicalFile(filePath)); }
function subtitleAllowed(filePath) {
  const real = canonicalFile(filePath);
  if (!real || !/\.(srt|vtt|sub)$/i.test(real)) return false;
  return approvedSubtitles.has(real) || [...approvedMedia].some(media => media.replace(/\.[^/.]+$/, '').toLowerCase() === real.replace(/\.[^/.]+$/, '').toLowerCase());
}
function prepareFilePayload(filePath) {
  if (!filePath) return null;
  try {
    const resolvedPath = path.resolve(cleanPath(filePath));
    if (!fs.existsSync(resolvedPath)) return null;
    const stat = fs.statSync(resolvedPath);
    if (!stat.isFile() || !approveMedia(resolvedPath)) return null;

    // Check media history first to see if a subtitle, sync offset, and playback position were previously saved
    const cfg = readJsonFile(CONFIG_FILE, {});
    const history = (cfg.mediaHistory && cfg.mediaHistory[resolvedPath]) || null;

    let subFile = null;
    let subContent = null;
    let subtitleDelayMs = 0;
    let savedTime = 0;

    if (history) {
      subtitleDelayMs = typeof history.subtitleDelayMs === 'number' ? history.subtitleDelayMs : 0;
      savedTime = typeof history.savedTime === 'number' ? history.savedTime : 0;
      if (history.subPath && subtitleAllowed(history.subPath)) {
        subFile = history.subPath;
        try {
          subContent = fs.readFileSync(subFile, 'utf-8');
        } catch {}
      }
    }

    // If no previous subtitle from history, look for adjacent subtitle file next to video
    if (!subContent) {
      subFile = findAdjacentSubtitle(resolvedPath);
      if (subFile) {
        try {
          subContent = fs.readFileSync(subFile, 'utf-8');
        } catch {}
      }
    }

    return {
      filePath: resolvedPath,
      fileName: path.basename(resolvedPath),
      fileUrl: pathToFileURL(resolvedPath).href,
      subFile,
      subContent,
      subtitleDelayMs,
      savedTime
    };
  } catch (err) {
    console.error('Error preparing file payload:', err);
    return null;
  }
}

// Single instance lock for Windows file association ("Open with" & second instance handling)
let pendingFilePayload = null;
const initialArgPath = extractFilePathFromArgs(process.argv);
if (initialArgPath) {
  pendingFilePayload = prepareFilePayload(initialArgPath);
}

// Deep link protocol handler for wordtap://auth
let activeOAuthResolver = null;
let activeOAuthState = null;
let activeOAuthRejecter = null;

function handleDeepLinkUrl(rawUrl) { return false; }

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();

      if (Array.isArray(commandLine)) {
        const protocolUrl = commandLine.find(arg => arg && typeof arg === 'string' && arg.startsWith('wordtap://'));
        if (protocolUrl && handleDeepLinkUrl(protocolUrl)) {
          return;
        }
      }

      const secondPath = extractFilePathFromArgs(commandLine);
      if (secondPath) {
        const payload = prepareFilePayload(secondPath);
        if (payload) {
          mainWindow.webContents.send('app:open-file', payload);
        }
      }
    }
  });
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleDeepLinkUrl(url);
});

// macOS Finder "Open With" & drag-to-Dock handler
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  const payload = prepareFilePayload(filePath);
  if (!payload) return;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isLoading()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('app:open-file', payload);
  } else {
    pendingFilePayload = payload;
    if (app.isReady() && (!mainWindow || mainWindow.isDestroyed())) {
      createWindow();
    }
  }
});

function readJsonFile(filePath, defaultValue) {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw);
      if (filePath === CONFIG_FILE && parsed.encryptedSession) {
        try { parsed.session = safeStorage.isEncryptionAvailable() ? JSON.parse(safeStorage.decryptString(Buffer.from(parsed.encryptedSession, 'base64'))) : null; } catch { parsed.session = null; }
        delete parsed.encryptedSession;
      }
      return parsed;
    }
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err);
  }
  return defaultValue;
}

function writeJsonFile(filePath, data) {
  try {
    if (filePath === CONFIG_FILE) {
      data = {...data};
      if (data.session) {
        if (safeStorage.isEncryptionAvailable()) data.encryptedSession = safeStorage.encryptString(JSON.stringify(data.session)).toString('base64');
        delete data.session;
      }
    }
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), {encoding:'utf-8', mode:0o600});
    return true;
  } catch (err) {
    console.error(`Error writing ${filePath}:`, err);
    return false;
  }
}

function captionColors(light) {
  return light ? { color: '#ffffff', symbolColor: '#12152e' }
               : { color: '#141731', symbolColor: '#eef1ff' };
}

secureHandle('window:caption-theme', (_event, theme) => {
  if (process.platform === 'win32' && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitleBarOverlay(captionColors(theme === 'light'));
  }
});

function createWindow() {
  const theme = readJsonFile(CONFIG_FILE, {}).theme;
  const light = theme === 'light' || (theme === 'system' && !require('electron').nativeTheme.shouldUseDarkColors);
  mainWindow = new BrowserWindow({
    ...(process.platform === 'win32' && {
      titleBarStyle: 'hidden',
      titleBarOverlay: { ...captionColors(light), height: 32 }
    }),
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 580,
    backgroundColor: '#000000',
    title: 'WordTap Player',
    autoHideMenuBar: true,
    icon: path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      backgroundThrottling: false,
      sandbox: true
    }
  });

  if (process.platform !== 'darwin') {
    mainWindow.setMenuBarVisibility(false);
    mainWindow.setAutoHideMenuBar(true);
  }

  // Send fullscreen state changes to renderer
  mainWindow.on('enter-full-screen', () => {
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('window:fullscreen-change', true);
    }
  });

  mainWindow.on('leave-full-screen', () => {
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('window:fullscreen-change', false);
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (pendingFilePayload) {
      mainWindow.webContents.send('app:open-file', pendingFilePayload);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  mainWindow.loadFile('index.html');

  mainWindow.webContents.on('render-process-gone', stopNative);
  mainWindow.webContents.on('did-start-loading', stopNative);
  mainWindow.on('closed', () => {
    stopNative();
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  startAudioServer();
  createWindow();
  const checkUpdates = app.isPackaged && gotTheLock
    ? require('./updates').startUpdates({app, dialog, shell, getWindow: () => mainWindow})
    : null;
  secureHandle('app:check-updates', () => checkUpdates ? checkUpdates() : false);

  const sendPowerSuspendState = (suspended) => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send('app:power-state', suspended);
    }
  };

  powerMonitor.on('suspend', () => sendPowerSuspendState(true));
  powerMonitor.on('lock-screen', () => sendPowerSuspendState(true));
  powerMonitor.on('resume', () => sendPowerSuspendState(false));
  powerMonitor.on('unlock-screen', () => sendPowerSuspendState(false));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// IPC: Initial File for "Open with", File Association, or Resume Last Session
secureHandle('app:get-initial-file', async () => {
  if (pendingFilePayload) {
    const payload = pendingFilePayload;
    pendingFilePayload = null;
    return payload;
  }

  // If no CLI file was given, check for the latest session to restore video, subtitle, and sync!
  try {
    const cfg = readJsonFile(CONFIG_FILE, {});
    if (cfg.lastMedia && cfg.lastMedia.filePath && fs.existsSync(cfg.lastMedia.filePath)) {
      const last = cfg.lastMedia;
      if (!approveMedia(last.filePath)) return null;
      let subFile = last.subPath || null;
      let subContent = null;
      if (subFile && subtitleAllowed(subFile)) {
        try {
          subContent = fs.readFileSync(subFile, 'utf-8');
        } catch {}
      } else if (last.subContent) {
        subContent = last.subContent;
      }

      return {
        filePath: last.filePath,
        fileName: last.fileName || path.basename(last.filePath),
        fileUrl: pathToFileURL(last.filePath).href,
        subFile,
        subContent,
        subtitleDelayMs: typeof last.subtitleDelayMs === 'number' ? last.subtitleDelayMs : 0,
        savedTime: typeof last.savedTime === 'number' ? last.savedTime : 0,
        isRestoredSession: true
      };
    }
  } catch (err) {
    console.error('Error loading last media session:', err);
  }

  return null;
});

function persistMediaSession(sessionData) {
  if (!sessionData || !mediaAllowed(sessionData.filePath)) return false;
  if (sessionData.subPath && !subtitleAllowed(sessionData.subPath)) sessionData = {...sessionData, subPath: null};
  try {
    const cfg = readJsonFile(CONFIG_FILE, {});
    if (!cfg.mediaHistory) cfg.mediaHistory = {};

    const existing = cfg.mediaHistory[sessionData.filePath] || {};
    const updated = {
      ...existing,
      filePath: sessionData.filePath,
      fileName: sessionData.fileName || path.basename(sessionData.filePath),
      subPath: sessionData.subPath !== undefined ? sessionData.subPath : (existing.subPath || null),
      subFileName: sessionData.subFileName !== undefined ? sessionData.subFileName : (existing.subFileName || null),
      subtitleDelayMs: typeof sessionData.subtitleDelayMs === 'number' ? sessionData.subtitleDelayMs : (existing.subtitleDelayMs || 0),
      savedTime: typeof sessionData.savedTime === 'number' ? sessionData.savedTime : (existing.savedTime || 0),
      lastPlayed: Date.now()
    };

    cfg.mediaHistory[sessionData.filePath] = updated;
    cfg.lastMedia = {
      ...updated,
      subContent: sessionData.subContent || existing.subContent || null
    };

    writeJsonFile(CONFIG_FILE, cfg);
    return true;
  } catch (err) {
    console.error('Error saving media session:', err);
    return false;
  }
}

// IPC: Media Session & Subtitle Sync Persistence
secureHandle('app:save-media-session', async (_event, sessionData) => {
  const ok = persistMediaSession(sessionData);
  return { ok };
});

ipcMain.on('app:save-media-session-sync', (event, sessionData) => {
  event.returnValue = trustedSender(event) && persistMediaSession(sessionData);
});

secureHandle('app:get-media-history', async (_event, filePath) => {
  if (!mediaAllowed(filePath)) return null;
  if (!filePath) return null;
  const cfg = readJsonFile(CONFIG_FILE, {});
  return (cfg.mediaHistory && cfg.mediaHistory[filePath]) || null;
});

// IPC: Open Video File Dialog
secureHandle('media:approve-drop', async (_event, filePath) => approveMedia(filePath));
secureHandle('dialog:open-video', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Media File (WordTap VLC)',
    properties: ['openFile'],
    filters: [
      { name: 'Video / Media Files', extensions: ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'ts', 'flv', 'wmv', 'm4a', 'mp3'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });

  if (result.canceled || result.filePaths.length === 0) return null;
  return prepareFilePayload(result.filePaths[0]);
});

secureHandle('dialog:open-playlist', async (event) => {
  if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) return [];
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Add media to playlist', properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Media', extensions: ['mp4','mkv','webm','mov','avi','m4v','ts','flv','wmv','m4a','mp3'] }]
  });
  if (result.canceled) return [];
  return Promise.all(result.filePaths.slice(0, 100).map(prepareFilePayload));
});
// IPC: Open Subtitle File Dialog
secureHandle('dialog:open-subtitle', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Subtitle File (.srt or .vtt)',
    properties: ['openFile'],
    filters: [
      { name: 'Subtitles', extensions: ['srt', 'vtt', 'sub'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });

  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  if (/\.(srt|vtt|sub)$/i.test(filePath)) approvedSubtitles.add(canonicalFile(filePath));

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return {
      filePath,
      fileName: path.basename(filePath),
      content
    };
  } catch (err) {
    console.error('Failed to read subtitle:', err);
    return null;
  }
});

// IPC: Read Subtitle from Path (e.g. from drag & drop)
secureHandle('fs:read-subtitle', async (_event, filePath) => {
  if (!subtitleAllowed(filePath)) return null;
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8');
      return {
        filePath,
        fileName: path.basename(filePath),
        content
      };
    }
  } catch (err) {
    console.error('Failed to read subtitle file:', err);
  }
  return null;
});

// The file:// renderer cannot submit cross-origin JSON to WordTap directly.
// Keep the destination and request shape fixed in the trusted main process.
secureHandle('subtitle:online', async (_event, input = {}) => {
  const { text, src, target, provider, context = '', preview = false } = input;
  if (typeof text !== 'string' || !text.trim() || text.length > 2000 ||
      typeof context !== 'string' || context.length > 2000 ||
      ![src, target].every(code => typeof code === 'string' && /^[a-z-]{2,12}$/i.test(code)) ||
      !['wordtap', 'google', 'udictionary'].includes(provider)) return null;
  const response = await fetch('https://wordtap.tech/api/translate', {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, src, target, provider, context, forceExact: preview === true }),
    signal: AbortSignal.timeout(preview ? 6500 : 8000),
  });
  if (!response.ok) return null;
  const data = await response.json();
  return typeof data?.translation === 'string' && data.translation.trim() ? data : null;
});

secureHandle('offline:status', (_event, target, source) => offlineTranslator.status(target, source));
secureHandle('offline:install', (_event, target, source) => offlineTranslator.install(target, source));
secureHandle('offline:translate', (_event, {text, target, source} = {}) => offlineTranslator.translate(text, target, source));

// IPC: Saved Words Management
secureHandle('storage:get-words', async () => {
  return readJsonFile(SAVED_WORDS_FILE, []);
});

secureHandle('storage:save-word', async (_event, wordEntry) => {
  const words = readJsonFile(SAVED_WORDS_FILE, []);
  const existingIndex = words.findIndex(
    w => w.text.toLowerCase() === wordEntry.text.toLowerCase()
  );

  const now = Date.now();
  if (existingIndex >= 0) {
    words[existingIndex] = {
      ...words[existingIndex],
      ...wordEntry,
      count: (words[existingIndex].count || 1) + 1,
      lastSeen: now
    };
  } else {
    words.unshift({
      ...wordEntry,
      count: 1,
      firstSeen: now,
      lastSeen: now
    });
  }

  const ok = writeJsonFile(SAVED_WORDS_FILE, words);
  return { ok, total: words.length };
});

secureHandle('storage:update-word', async (_event, { oldText, updates }) => {
  const words = readJsonFile(SAVED_WORDS_FILE, []);
  const prevLower = String(oldText || '').trim().toLowerCase();
  const idx = words.findIndex(w => (w.text || '').trim().toLowerCase() === prevLower);
  if (idx < 0) return { ok: false };

  const current = words[idx];
  const nextText = updates && typeof updates.text === 'string' && updates.text.trim()
    ? updates.text.trim()
    : current.text;
  const nextTrans = updates && typeof updates.translation === 'string'
    ? updates.translation.trim()
    : current.translation;
  const nextSentence = updates && typeof updates.sentence === 'string'
    ? updates.sentence.trim()
    : (current.sentence || '');

  words[idx] = {
    ...current,
    text: nextText,
    translation: nextTrans,
    sentence: nextSentence,
    synced: updates && typeof updates.synced === 'boolean' ? updates.synced : current.synced,
    lastSeen: Date.now()
  };

  // Deduplicate if renamed to match another saved word
  const nextLower = nextText.toLowerCase();
  const deduped = words.filter((w, i) => i === idx || (w.text || '').trim().toLowerCase() !== nextLower);

  const ok = writeJsonFile(SAVED_WORDS_FILE, deduped);
  return { ok, word: words[idx], total: deduped.length };
});

secureHandle('storage:delete-word', async (_event, wordText) => {
  if (!wordText || typeof wordText !== 'string') return { ok: false, error: 'Invalid word' };
  const target = wordText.trim().toLowerCase();
  const words = readJsonFile(SAVED_WORDS_FILE, []);
  const filtered = words.filter(w => (w.text || '').trim().toLowerCase() !== target);
  writeJsonFile(SAVED_WORDS_FILE, filtered);
  return { ok: true, total: filtered.length };
});

// IPC: User Account Configuration
secureHandle('storage:get-config', async () => {
  const cfg = readJsonFile(CONFIG_FILE, {
    session: null,
    targetLang: 'ar',
    translateSaveMode: 'subtitles_only',
    pauseOnClick: false,
    playbackSpeed: 1,
    subtitleDelayMs: 0,
    volume: 1.0,
    subSizeIdx: 1,
    subCustomSize: 28,
    subFontFamily: 'Arial, "Trebuchet MS", sans-serif',
    subTextColor: '#FFFFFF',
    subBgStyle: 'none',
    subFontWeight: '700',
    subBottomOffset: 46
  });
  if (cfg.session) writeJsonFile(CONFIG_FILE, cfg);
  cfg.subtitleDelayMs = 0; // Always initialize subtitle sync at 0ms
  return cfg;
});

secureHandle('storage:save-config', async (_event, newConfig) => {
  const current = readJsonFile(CONFIG_FILE, {});
  const {mediaHistory, lastMedia, encryptedSession, ...settings} = newConfig || {};
  const merged = { ...current, ...settings };
  delete merged.subtitleDelayMs; // Subtitle delay is strictly per-video and always resets to 0ms
  writeJsonFile(CONFIG_FILE, merged);
  return merged;
});

// IPC: Shell
secureHandle('shell:open-external', async (_event, url) => {
  if (url && (url.startsWith('https://') || url.startsWith('http://'))) {
    shell.openExternal(url);
  }
});

// IPC: Google OAuth via Loopback Server & Web Bridge
let activeOAuthServer = null;
const SUPABASE_AUTH_URL = 'https://vjjilwbhvoxfigrokqch.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_YzMg6sNWjpwwfP2T-apa-Q_c3EHVBNa';

let oauthInFlight = null;
let completeManualOAuth = null;
secureHandle('auth:sign-in-google', async () => {
  if (oauthInFlight) return oauthInFlight;
  oauthInFlight = new Promise((resolve, reject) => {
    if (activeOAuthServer) {
      try { activeOAuthServer.close(); } catch {}
      activeOAuthServer = null;
    }

    activeOAuthState = crypto.randomBytes(32).toString("hex");
    const oauthState = activeOAuthState;
    activeOAuthResolver = resolve;
    activeOAuthRejecter = reject;

    const candidatePorts = [54321, 54322, 54323, 54324, 54325];

    let timer = null;
    let resolved = false;
    let claimed = false;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (activeOAuthServer) {
        try { activeOAuthServer.close(); } catch {}
        activeOAuthServer = null;
      }
      activeOAuthResolver = null;
      activeOAuthRejecter = null;
      activeOAuthState = null;
      completeManualOAuth = null;
    };
    completeManualOAuth = session => {
      if (resolved) return;
      resolved = true; cleanup(); resolve(session);
    };

    const handler = async (req, res) => {
      try {
        // Handle CORS & Private Network Access for Web App Handoff
        res.setHeader('Access-Control-Allow-Origin', 'http://127.0.0.1:' + req.socket.localPort);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Private-Network', 'true');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const reqUrl = new URL(req.url, 'http://127.0.0.1');

        if (reqUrl.pathname === '/auth/callback') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>WordTap Authentication</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", Roboto, sans-serif; background: #0b0d1e; color: #eef1ff; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; -webkit-font-smoothing: antialiased; }
    .card { background: #151833; border: 1px solid rgba(255,255,255,0.1); padding: 40px 32px; border-radius: 20px; text-align: center; max-width: 400px; width: 90%; box-shadow: 0 24px 64px rgba(0,0,0,0.6); }
    .icon-wrap { display: flex; justify-content: center; align-items: center; margin-bottom: 18px; }
    .brand-logo { filter: drop-shadow(0 4px 12px rgba(250, 204, 59, 0.25)); }
    h1 { font-size: 22px; font-weight: 700; margin: 0 0 10px; color: #facc3b; letter-spacing: -0.02em; }
    p { font-size: 13.5px; color: #9aa2c8; margin: 0 0 22px; line-height: 1.55; }
    .badge { display: inline-flex; align-items: center; gap: 7px; background: rgba(250,204,59,0.12); border: 1px solid rgba(250,204,59,0.35); color: #facc3b; padding: 8px 18px; border-radius: 99px; font-size: 13px; font-weight: 600; letter-spacing: -0.01em; }
    .badge svg { width: 14px; height: 14px; stroke: #facc3b; stroke-width: 2.5; }
  </style>
</head>
<body>
  <div class="card" id="card">
    <div class="icon-wrap">
      <svg class="brand-logo" width="52" height="38" viewBox="0 0 30 22" fill="none">
        <rect x="0.5" y="0.5" width="29" height="21" rx="5" fill="#0b0d1e" stroke="#262a52"/>
        <rect x="6" y="8" width="18" height="3" rx="1.5" fill="#ffffff"/>
        <rect x="9" y="14" width="12" height="2.5" rx="1.25" fill="#facc3b"/>
      </svg>
    </div>
    <h1>Connecting to WordTap…</h1>
    <p id="msg">Verifying your Google session with WordTap VLC Player…</p>
  </div>
  <script>
    (async function() {
      try {
        const hash = window.location.hash.replace(/^#/, '');
        const search = window.location.search.replace(/^\\?/, '');
        const payload = { hash, search };
        const res = await fetch('/auth-exchange', {
          method: 'POST',
 signal: AbortSignal.timeout(15000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.ok) {
          document.getElementById('card').innerHTML = '<div class="icon-wrap"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#facc3b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" stroke="rgba(250,204,59,0.3)"/><polyline points="8 12 11 15 16 9"/></svg></div><h1>Welcome back!</h1><p>Successfully signed in with Google. You can now return to WordTap Player.</p><div class="badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>Connected to WordTap</div>';
          setTimeout(() => { window.close(); }, 2500);
        } else {
          document.getElementById('msg').innerText = 'Authentication error: ' + (data.error || 'Failed to authenticate');
        }
      } catch (err) {
        document.getElementById('msg').innerText = 'Connection error: ' + err.message;
      }
    })();
  </script>
</body>
</html>`);
          return;
        }

        if (reqUrl.pathname === '/auth-exchange' && req.method === 'POST') {
          let bodyStr = '';
          req.on('data', chunk => { bodyStr += chunk; if (bodyStr.length > 16384) req.destroy(); });
          req.on('end', async () => {
            try {
              const body = JSON.parse(bodyStr || '{}');

              const params = new URLSearchParams(body.hash || body.search || '');
              if (!activeOAuthState || params.get('state') !== oauthState || activeOAuthState !== oauthState || resolved || claimed) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ok:false,error:'Invalid authentication state'}));
              }

              claimed = true;
              const errorDesc = params.get('error_description') || params.get('error');
              if (errorDesc) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: errorDesc }));
                cleanup();
                if (!resolved) {
                  resolved = true;
                  reject(new Error(errorDesc));
                }
                return;
              }

              let accessToken = params.get('access_token') || body.access_token;
              let refreshToken = params.get('refresh_token') || body.refresh_token;
              let expiresIn = parseInt(params.get('expires_in') || body.expires_in || '3600', 10);
              const code = params.get('code') || body.code;

 const tokenHash = params.get('token_hash') || body.token_hash;
 if (!accessToken && tokenHash) {
 const verifyRes = await fetch(`${SUPABASE_AUTH_URL}/auth/v1/verify`, {
 method: 'POST',
 signal: AbortSignal.timeout(15000),
 headers: {
 apikey: SUPABASE_ANON_KEY,
 'Content-Type': 'application/json'
 },
 body: JSON.stringify({ type: params.get('type') || body.type || 'magiclink', token_hash: tokenHash })
 });
 const verifyData = await verifyRes.json();
 if (!verifyRes.ok) {
 throw new Error(verifyData.error_description || verifyData.msg || 'Sign-in token is invalid or expired');
 }
 accessToken = verifyData.access_token;
 refreshToken = verifyData.refresh_token;
 expiresIn = verifyData.expires_in || 3600;
 }

              if (!accessToken && code) {
                const tokenRes = await fetch(`${SUPABASE_AUTH_URL}/auth/v1/token?grant_type=authorization_code`, {
                  method: 'POST',
 signal: AbortSignal.timeout(15000),
                  headers: {
                    apikey: SUPABASE_ANON_KEY,
                    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({ auth_code: code })
                });
                const tokenData = await tokenRes.json();
                if (!tokenRes.ok) {
                  throw new Error(tokenData.error_description || tokenData.msg || 'Token exchange failed');
                }
                accessToken = tokenData.access_token;
                refreshToken = tokenData.refresh_token;
                expiresIn = tokenData.expires_in || 3600;
              }

              if (!accessToken) {
                throw new Error('No access token received from authentication provider');
              }

              const userRes = await fetch(`${SUPABASE_AUTH_URL}/auth/v1/user`, {
                signal: AbortSignal.timeout(15000),
                headers: {
                  apikey: SUPABASE_ANON_KEY,
                  Authorization: `Bearer ${accessToken}`
                }
              });
              const userData = await userRes.json();
              if (!userRes.ok) {
                throw new Error(userData.msg || userData.message || 'Could not verify user profile');
              }

              const session = {
                access_token: accessToken,
                refresh_token: refreshToken,
                expires_at: Math.floor(Date.now() / 1000) + expiresIn,
                email: userData.email,
                user_id: userData.id,
                // Loopback/token_hash exchange: a fresh desktop session, not the website's.
                owned: true,
              };

              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: true, email: session.email }));

              cleanup();

              if (mainWindow && !mainWindow.isDestroyed()) {
                if (mainWindow.isMinimized()) mainWindow.restore();
                mainWindow.focus();
                mainWindow.webContents.send('app:auth-session', session);
              }

              if (!resolved) {
                resolved = true;
                resolve(session);
              }
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: false, error: err.message }));
              cleanup();
              if (!resolved) {
                resolved = true;
                reject(err);
              }
            }
          });
          return;
        }

        res.writeHead(404);
        res.end('Not Found');
      } catch (err) {
        res.writeHead(500);
        res.end('Internal Server Error');
      }
    };

    let portIndex = 0;
    function tryPort() {
      if (portIndex >= candidatePorts.length) {
        return reject(new Error('Unable to bind local authentication port.'));
      }
      const port = candidatePorts[portIndex++];
      const server = http.createServer(handler);

      server.once('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          tryPort();
        } else {
          cleanup();
          reject(err);
        }
      });

      server.listen(port, '127.0.0.1', () => {
        activeOAuthServer = server;

        // Auto timeout after 5 minutes
        timer = setTimeout(() => {
          cleanup();
          if (!resolved) {
            resolved = true;
            reject(new Error('Google sign-in timed out. Return to the WordTap browser page, copy a fresh Sign-In Key, then use Paste Sign-In Key in the player.'));
          }
        }, 300000);

        // Open official Web App Desktop Auth bridge (100% permitted by Supabase redirect whitelist)
        const authUrl = `https://wordtap.tech/auth/desktop?port=${port}&state=${oauthState}`;
        shell.openExternal(authUrl).catch(err => {
          if (resolved) return;
          resolved = true; cleanup(); reject(new Error('Could not open the sign-in browser: ' + err.message));
        });
      });
    }

    tryPort();
  }).finally(() => { oauthInFlight = null; });
  return oauthInFlight;
});

secureHandle('auth:import-session-key', async (_event, keyString) => {
 if (!keyString || typeof keyString !== 'string' || keyString.length > 16384) {
 throw new Error('Please enter a valid sign-in key.');
 }
 try {
 const jsonStr = Buffer.from(keyString.trim(), 'base64').toString('utf-8');
 const data = JSON.parse(jsonStr);

 if (!data.access_token && data.token_hash) {
 const verifyRes = await fetch(`${SUPABASE_AUTH_URL}/auth/v1/verify`, {
 method: 'POST',
 signal: AbortSignal.timeout(15000),
 headers: {
 apikey: SUPABASE_ANON_KEY,
 'Content-Type': 'application/json'
 },
 body: JSON.stringify({ type: data.type || 'magiclink', token_hash: data.token_hash })
 });
 const verifyData = await verifyRes.json();
 if (!verifyRes.ok) {
 throw new Error(verifyData.error_description || verifyData.msg || 'Sign-in key is invalid or expired.');
 }
 if (!verifyData.access_token || !verifyData.refresh_token || !verifyData.user?.id) throw new Error("Could not verify the desktop session.");
 const session = {
 access_token: verifyData.access_token,
 refresh_token: verifyData.refresh_token || '',
 expires_at: verifyData.expires_at || (Math.floor(Date.now() / 1000) + (verifyData.expires_in || 3600)),
 email: verifyData.user ? verifyData.user.email : (data.email || ''),
 user_id: verifyData.user ? verifyData.user.id : (data.user_id || ''),
 // Minted independently for this device; safe to refresh here.
 owned: true,
 };
 completeManualOAuth?.(session);
 return session;
 }

 throw new Error('Use a fresh one-time sign-in key from WordTap.');
 } catch (err) {
 throw new Error('Could not parse sign-in key: ' + (err.message || 'Invalid format'));
 }
 });

// Native playback only accepts files already approved by the desktop file picker.
const nativePlayer = require('./native-player');
let nativeSession, installingPlayer, nativeBinary;
function stopNative() {
  const prior = nativeSession;
  nativeSession = null;
  prior?.close();
}
app.on('before-quit', stopNative);
secureHandle('native:prepare', async () => {
  installingPlayer ||= nativePlayer.resolvePlayer(DATA_DIR, dialog, mainWindow)
    .finally(() => { installingPlayer = null; });
  try {
    nativeBinary = await installingPlayer;
    return {ok: !!nativeBinary};
  } catch (error) {
    console.warn('mpv setup:', error.message);
    return {error: process.platform === 'win32' ? 'mpv download or verification failed. Please retry.' : 'Install mpv from mpv.io first.'};
  }
});
secureHandle('native:start', (event, options) => {
  const file = canonicalFile(options.file);
  if (!nativeBinary || !file || !mediaAllowed(file) || !Number.isSafeInteger(options.id)) return false;
  stopNative();
  const id = options.id;
  const subtitle = options.subtitle && subtitleAllowed(options.subtitle) ? canonicalFile(options.subtitle) : null;
  const session = nativePlayer.launch(nativeBinary, file, {
    start: Number.isFinite(options.start) ? Math.max(0, options.start) : 0,
    paused: !!options.paused, software: app.commandLine.hasSwitch('disable-accelerated-video-decode'),
    volume: options.volume, speed: options.speed, mute: options.mute, subtitle,
    'sub-delay': options.subtitleDelay, 'audio-delay': options.audioDelay
  }, msg => {
    if (nativeSession !== session || event.sender.isDestroyed()) return;
    if (msg.type === 'closed') nativeSession = null;
    event.sender.send('native:state', {...msg,id});
  });
  nativeSession = session;
  return true;
});
secureHandle('native:control', (_event, key, value) => {
  if (key === 'close') stopNative();
  else nativeSession?.send(key,value);
});

secureHandle('app:video-decoding', chooseVideoDecoder);
secureHandle('app:quit', async () => {
  app.quit();
});

// IPC: Native Fullscreen Window Management
secureHandle('window:toggle-fullscreen', async () => {
  if (!mainWindow) return false;
  const isFS = mainWindow.isFullScreen();
  mainWindow.setFullScreen(!isFS);
  return !isFS;
});

secureHandle('window:is-fullscreen', async () => {
  return mainWindow ? mainWindow.isFullScreen() : false;
});

// ==========================================
// AUDIO TRANSCODING & PROBING ENGINE (FFmpeg)
// ==========================================

function probeAudio(filePath) {
  return new Promise((resolve) => {
    if (!ffmpegPath || !fs.existsSync(filePath)) {
      return resolve({ hasAudio: false, needsTranscode: false, codecs: [], audioStreams: [], audioTracks: [], primaryAudioTrackIndex: 0 });
    }

    let resolved = false;
    let claimed = false;
    const safeResolve = (data) => {
      if (!resolved) {
        resolved = true;
        resolve(data);
      }
    };

    // Fast probing with buffer limits and safe 4-second timeout to avoid UI stalls
    const child = spawn(ffmpegPath, ['-analyzeduration', '2M', '-probesize', '2M', '-i', filePath]);
    let output = '';

    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      safeResolve({ hasAudio: false, needsTranscode: false, codecs: [], audioStreams: [], audioTracks: [], primaryAudioTrackIndex: 0 });
    }, 4000);

    child.stderr.on('data', d => output += d.toString());
    child.on('error', (err) => {
      clearTimeout(timer);
      console.warn('probeAudio spawn error:', err);
      safeResolve({ hasAudio: false, needsTranscode: false, codecs: [], audioStreams: [], audioTracks: [], primaryAudioTrackIndex: 0 });
    });

    child.on('close', () => {
      clearTimeout(timer);
      const audioStreams = [];
      const codecs = [];
      const audioTracks = [];
      let needsTranscode = false;
      let primaryCodec = null;
      let primaryAudioTrackIndex = 0;
      let bestScore = -999;

      const lines = output.split('\n');
      let dar = null;
      let sar = null;

      // Comprehensive unsupported codecs in Chromium native HTML5 video engine:
      // - Dolby Digital / AC-3 (ac3, ac-3, a52)
      // - Dolby Digital Plus / Atmos (eac3, eac-3, ec-3)
      // - DTS, DTS-HD, DTS:X (dca, dts, dts-hd, dtsx)
      // - Dolby TrueHD, MLP (truehd, mlp)
      // - Windows Media Audio (wma, wmav1, wmav2, wmapro)
      // - High-bitrate / Blu-ray PCM (pcm_s24le, pcm_s32le, pcm_bluray, pcm_dvd)
      // - MPEG Audio Layer 2 (mp2)
      const unsupportedRegex = /\b(?:ac3|ac-3|a52|eac3|eac-3|ec-3|dca|dts|dts-hd|dtsx|truehd|mlp|wma|wmav\d|pcm_s24|pcm_s32|pcm_bluray|mp2)\b/i;

      let currentAudioIndex = 0;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.includes('Video:')) {
          const darMatch = line.match(/DAR\s+([0-9]+:[0-9]+)/i);
          if (darMatch) {
            dar = darMatch[1].replace(':', '/');
          }
          const sarMatch = line.match(/SAR\s+([0-9]+:[0-9]+)/i);
          if (sarMatch) {
            sar = sarMatch[1].replace(':', '/');
          }
        }
        if (line.includes('Audio:')) {
          audioStreams.push(line.trim());
          const match = line.match(/Audio:\s*([^,]+)/);
          const rawCodec = match ? match[1].trim() : 'unknown';
          const codec = rawCodec.toLowerCase();
          codecs.push(codec);

          const isDefault = line.includes('(default)');
          const langMatch = line.match(/Stream #0:\d+\(([^)]+)\): Audio/i);
          const lang = langMatch ? langMatch[1] : '';
          const chanMatch = line.match(/,\s*(stereo|mono|5\.1(?:\(side\))?|7\.1|5 channels|6 channels|8 channels)/i);
          const channels = chanMatch ? chanMatch[1] : '';
          const isMultiChannel = /5\.1|7\.1|5 channels|6 channels|8 channels/i.test(channels);
          const isUnsupported = unsupportedRegex.test(line) || unsupportedRegex.test(codec) || isMultiChannel;

          // Check if this stream is commentary or descriptive audio
          let isCommentary = /commentary|description|descriptive|visual impaired/i.test(line);
          let title = '';
          for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
            if (lines[j].includes('Stream #')) break;
            const titleMatch = lines[j].match(/title\s*:\s*(.+)/i);
            if (titleMatch) {
              title = titleMatch[1].trim();
              if (/commentary|description|descriptive|visual impaired/i.test(title)) {
                isCommentary = true;
              }
              break;
            }
          }

          const trackIdx = currentAudioIndex++;
          // Scoring algorithm to pick primary dialogue stream:
          // Favor default tracks, multi-channel (5.1/7.1) main film tracks, penalize commentary
          let score = 0;
          if (isDefault) score += 50;
          if (!isCommentary) score += 100; else score -= 500;
          if (/5\.1|7\.1|6 channels|8 channels/i.test(channels)) score += 30;
          else if (/stereo|2 channels/i.test(channels)) score += 20;

          if (score > bestScore) {
            bestScore = score;
            primaryAudioTrackIndex = trackIdx;
            primaryCodec = codec;
          }

          audioTracks.push({
            index: trackIdx,
            codec,
            channels,
            lang,
            title,
            isDefault,
            isCommentary,
            isUnsupported
          });
        }
      }

      // Check if primary track needs transcode (Dolby, DTS, or multi-channel surround requiring voice protection)
      const selectedTrack = audioTracks[primaryAudioTrackIndex] || audioTracks[0];
      const isMulti = selectedTrack && /5\.1|7\.1|5 channels|6 channels|8 channels/i.test(selectedTrack.channels);
      if (selectedTrack && (selectedTrack.isUnsupported || unsupportedRegex.test(selectedTrack.codec) || isMulti)) {
        needsTranscode = true;
      } else if (primaryCodec && (unsupportedRegex.test(primaryCodec) || /5\.1|7\.1|6 channels|8 channels/i.test(output))) {
        needsTranscode = true;
      }

      const hasAudio = audioStreams.length > 0;
      const hasSafeCodec = codecs.some(c => /^(?:aac|mp3|opus|vorbis|flac)/i.test(c));
      if (hasAudio && !hasSafeCodec) {
        needsTranscode = true;
      }

      safeResolve({
        hasAudio,
        codecs,
        needsTranscode,
        audioStreams,
        audioTracks,
        primaryAudioTrackIndex,
        dar,
        sar,
        primaryCodec
      });
    });
  });
}

function transcodeAudio(filePath) {
  return new Promise((resolve) => {
    if (!ffmpegPath || !fs.existsSync(filePath)) {
      return resolve({ success: false, error: 'FFmpeg not available or video file not found' });
    }

    try {
      const stats = fs.statSync(filePath);
      const hash = crypto.createHash('md5').update(`${filePath}_${stats.size}_${stats.mtimeMs}`).digest('hex');
      const tempAudioPath = path.join(os.tmpdir(), `wt_vlc_${hash}.mp3`);

      // Check if already transcoded in cache
      if (fs.existsSync(tempAudioPath) && fs.statSync(tempAudioPath).size > 1024) {
        return resolve({
          success: true,
          cached: true,
          audioPath: tempAudioPath,
          audioUrl: `file://${tempAudioPath.replace(/\\/g, '/')}`
        });
      }

      // Voice-preserving downmix filter that guarantees Center channel (dialogue) is prioritized and never cancelled or dropped
      const voicePreservingFilter = 'pan=stereo|FL<1.0*FL+0.85*FC+0.5*BL+0.5*SL|FR<1.0*FR+0.85*FC+0.5*BR+0.5*SR';

      // Transcode audio stream to standard 192k MP3 (100% playable & instantaneous seeking in Chromium)
      const args = [
        '-y',
        '-i', filePath,
        '-vn',
        '-af', voicePreservingFilter,
        '-c:a', 'mp3',
        '-b:a', '192k',
        '-ac', '2',
        tempAudioPath
      ];

      const child = spawn(ffmpegPath, args);
      let stderr = '';
      child.stderr.on('data', d => stderr += d.toString());
      child.on('error', (err) => {
        console.warn('transcodeAudio spawn error:', err);
        resolve({ success: false, error: err.message });
      });

      child.on('close', (code) => {
        if (code === 0 && fs.existsSync(tempAudioPath) && fs.statSync(tempAudioPath).size > 512) {
          resolve({
            success: true,
            cached: false,
            audioPath: tempAudioPath,
            audioUrl: `file://${tempAudioPath.replace(/\\/g, '/')}`
          });
        } else {
          console.error('Audio transcode error:', stderr);
          resolve({
            success: false,
            error: `Transcode failed with exit code ${code}`
          });
        }
      });
    } catch (err) {
      resolve({ success: false, error: err.message });
    }
  });
}

secureHandle('audio:probe', async (_event, filePath) => {
  return mediaAllowed(filePath) ? probeAudio(filePath) : null;
});

secureHandle('audio:transcode', async (_event, filePath) => {
  return mediaAllowed(filePath) ? transcodeAudio(filePath) : null;
});

// ==========================================
// REAL-TIME ON-DEMAND AUDIO STREAMING SERVER
// (Starts sound in <60ms for DDP 5.1, EAC3, AC3, DTS)
// ==========================================
let audioServer = null;
let audioServerPort = 0;
let currentAudioProc = null;
const audioCapability = crypto.randomBytes(32).toString("hex");

function startAudioServer() {
  if (audioServer) return;

  audioServer = http.createServer((req, res) => {
    try {
      const parsedUrl = new URL(req.url, 'http://127.0.0.1');
      if (req.method !== 'GET' || parsedUrl.pathname !== '/audio' || parsedUrl.searchParams.get('cap') !== audioCapability) {
        res.writeHead(404);
        return res.end();
      }

      const filePath = parsedUrl.searchParams.get('file');
      const startTime = parseFloat(parsedUrl.searchParams.get('t') || '0');
      const trackParam = parsedUrl.searchParams.get('track');
      const trackIndex = (trackParam !== null && trackParam !== '') ? parseInt(trackParam, 10) : 0;
      const safeTrackIndex = (!isNaN(trackIndex) && trackIndex >= 0) ? trackIndex : 0;

      if (!mediaAllowed(filePath) || !Number.isFinite(startTime) || startTime < 0 || safeTrackIndex > 100) {
        res.writeHead(404);
        return res.end('File not found');
      }

      // Kill previous stream process if running
      if (currentAudioProc && !currentAudioProc.killed) {
        try { currentAudioProc.kill(); } catch {}
      }

      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-cache, no-store',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      });

      // Voice-preserving downmix filter that ensures Center channel (dialogue) is prioritized and never cancelled or dropped
      const voicePreservingFilter = 'pan=stereo|FL<1.0*FL+0.85*FC+0.5*BL+0.5*SL|FR<1.0*FR+0.85*FC+0.5*BR+0.5*SR';

      // Sample-accurate seek, clean stereo downmixing, instant packet flushing, zero negative PTS
      const args = [
        '-ss', String(Math.max(0, startTime)),
        '-i', filePath,
        '-vn',
        '-map', `0:a:${safeTrackIndex}?`,
        '-af', voicePreservingFilter,
        '-c:a', 'mp3',
        '-b:a', '192k',
        '-ac', '2',
        '-flush_packets', '1',
        '-avoid_negative_ts', 'make_zero',
        '-f', 'mp3',
        'pipe:1'
      ];

      const child = spawn(ffmpegPath, args, { windowsHide: true });
      currentAudioProc = child;

      child.on('error', (err) => {
        console.warn('audioServer stream spawn error:', err);
        if (!res.headersSent) {
          try { res.writeHead(500); } catch {}
        }
        if (!res.writableEnded) {
          try { res.end('Audio stream failed'); } catch {}
        }
      });

      child.stdout.pipe(res);
      child.stderr.on('data', () => {});

      const cleanup = () => {
        try { if (!child.killed) child.kill(); } catch {}
      };

      req.on('close', cleanup);
      res.on('close', cleanup);
      child.on('close', () => {
        if (!res.writableEnded) res.end();
      });
    } catch (err) {
      console.error('Audio stream server error:', err);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });

  audioServer.listen(0, '127.0.0.1', () => {
    audioServerPort = audioServer.address().port;
    console.log(`Live audio stream server ready on 127.0.0.1:${audioServerPort}`);
  });
}

secureHandle('audio:get-stream-url', async (_event, { filePath, startTime, trackIndex }) => {
  if (!mediaAllowed(filePath) || !Number.isFinite(Number(startTime || 0))) return null;
  if (!audioServerPort) {
    startAudioServer();
    for (let i = 0; i < 20 && !audioServerPort; i++) {
      await new Promise(r => setTimeout(r, 50));
    }
  }
  if (!audioServerPort) return null;
  const track = (typeof trackIndex === 'number' && trackIndex >= 0) ? `&track=${trackIndex}` : '';
  return `http://127.0.0.1:${audioServerPort}/audio?cap=${audioCapability}&file=${encodeURIComponent(filePath)}&t=${startTime || 0}${track}&_=${Date.now()}`;
});

// ==========================================
// VLSUB OPENSUBTITLES ENGINE (XML-RPC)
// ==========================================

function computeOpenSubtitlesHash(filePath) {
  try {
    const stats = fs.statSync(filePath);
    const fileSize = stats.size;
    if (fileSize < 131072) return null;

    const chunkSize = 65536;
    const buf = Buffer.alloc(chunkSize);
    const fd = fs.openSync(filePath, 'r');

    let hash = BigInt(fileSize);

    // Read first 64KB
    fs.readSync(fd, buf, 0, chunkSize, 0);
    for (let i = 0; i < chunkSize; i += 8) {
      hash = (hash + buf.readBigUInt64LE(i)) & BigInt('0xFFFFFFFFFFFFFFFF');
    }

    // Read last 64KB
    fs.readSync(fd, buf, 0, chunkSize, fileSize - chunkSize);
    for (let i = 0; i < chunkSize; i += 8) {
      hash = (hash + buf.readBigUInt64LE(i)) & BigInt('0xFFFFFFFFFFFFFFFF');
    }

    fs.closeSync(fd);
    let hex = hash.toString(16);
    while (hex.length < 16) hex = '0' + hex;
    return { movieHash: hex, movieByteSize: fileSize };
  } catch (err) {
    console.error('Hash calculation error:', err);
    return null;
  }
}

let osToken = null;
let osTokenTime = 0;

function getOpenSubtitlesClient() {
  return xmlrpc.createClient({
    host: 'api.opensubtitles.org',
    port: 80,
    path: '/xml-rpc',
    headers: {
      'User-Agent': 'VLSub 0.10.2'
    }
  });
}

function getValidToken() {
  return new Promise((resolve, reject) => {
    const now = Date.now();
    if (osToken && (now - osTokenTime) < 10 * 60 * 1000) {
      return resolve(osToken);
    }
    const client = getOpenSubtitlesClient();
    client.methodCall('LogIn', ['', '', 'en', 'VLSub 0.10.2'], (err, val) => {
      if (err) return reject(err);
      if (val && val.token) {
        osToken = val.token;
        osTokenTime = Date.now();
        resolve(osToken);
      } else {
        reject(new Error((val && val.status) || 'OpenSubtitles login failed'));
      }
    });
  });
}

secureHandle('vlsub:calculate-hash', async (_event, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return null;
  return mediaAllowed(filePath) ? computeOpenSubtitlesHash(filePath) : null;
});

secureHandle('vlsub:search', async (_event, params) => {
  try {
    const token = await getValidToken();
    const client = getOpenSubtitlesClient();

    const queryObj = {};
    if (params.langCode && params.langCode !== 'all') {
      queryObj.sublanguageid = params.langCode;
    }
    if (params.movieHash && params.movieByteSize) {
      queryObj.moviehash = params.movieHash;
      queryObj.moviebytesize = params.movieByteSize;
    } else if (params.query) {
      queryObj.query = params.query.trim();
      if (params.season) queryObj.season = params.season;
      if (params.episode) queryObj.episode = params.episode;
    }

    return new Promise((resolve) => {
      client.methodCall('SearchSubtitles', [token, [queryObj]], (err, res) => {
        if (err) {
          console.error('VLsub search error:', err);
          return resolve({ ok: false, error: err.message, data: [] });
        }
        if (!res || !res.data) {
          return resolve({ ok: true, data: [] });
        }
        const list = res.data.map(item => ({
          id: item.IDSubtitleFile,
          fileName: item.SubFileName || item.MovieReleaseName || 'subtitle.srt',
          movieName: item.MovieName || '',
          movieYear: item.MovieYear || '',
          langName: item.LanguageName || item.SubLanguageID || 'Unknown',
          langCode: item.SubLanguageID || '',
          rating: item.SubRating || '0.0',
          downloads: item.SubDownloadsCnt || '0',
          format: item.SubFormat || 'srt'
        }));
        resolve({ ok: true, data: list });
      });
    });
  } catch (err) {
    console.error('VLsub search exception:', err);
    return { ok: false, error: err.message, data: [] };
  }
});

secureHandle('vlsub:download', async (_event, params) => {
  try {
    let subId;
    let videoPath = null;
    let fileName = 'subtitle.srt';
    let langCode = 'en';

    if (typeof params === 'object' && params !== null) {
      subId = params.subId;
      videoPath = params.videoPath || null;
      if (videoPath && !mediaAllowed(videoPath)) return {ok:false,error:"Unapproved media path"};
      fileName = params.fileName || fileName;
      langCode = String(params.langCode || langCode).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 12);
    } else {
      subId = params;
    }

    const token = await getValidToken();
    const client = getOpenSubtitlesClient();

    return new Promise((resolve) => {
      client.methodCall('DownloadSubtitles', [token, [subId]], (err, res) => {
        if (err) {
          console.error('VLsub download error:', err);
          return resolve({ ok: false, error: err.message });
        }
        if (!res || !res.data || res.data.length === 0) {
          return resolve({ ok: false, error: 'Empty subtitle data returned' });
        }
        try {
          const rawBase64 = res.data[0].data;
          const gzBuf = Buffer.from(rawBase64, 'base64');
          const unzipped = zlib.gunzipSync(gzBuf, {maxOutputLength: 8 * 1024 * 1024}).toString('utf-8');

          // Download & save the .srt file directly to disk (matching VLC behavior)
          const savedPath = saveSubtitleToDisk(videoPath, fileName, langCode, unzipped);

          resolve({
            ok: true,
            srtContent: unzipped,
            savedPath,
            fileName: savedPath ? path.basename(savedPath) : fileName
          });
        } catch (unzipErr) {
          resolve({ ok: false, error: 'Failed to decompress subtitle: ' + unzipErr.message });
        }
      });
    });
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

