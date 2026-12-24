const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('WordTapAPI', {
  prepareNative: () => ipcRenderer.invoke('native:prepare'),
  startNative: options => ipcRenderer.invoke('native:start',options),
  nativeControl: (key,value) => ipcRenderer.invoke('native:control',key,value),
  onNativeState: callback => ipcRenderer.on('native:state',(_event,msg)=>callback(msg)),
  chooseVideoDecoder: () => ipcRenderer.invoke('app:video-decoding'),
  checkUpdates: () => ipcRenderer.invoke('app:check-updates'),
  onUpdateStatus: callback => ipcRenderer.on('app:update-status', (_event, message) => callback(message)),
  getPathForFile: (file) => {
    try {
      if (webUtils && webUtils.getPathForFile) {
        return webUtils.getPathForFile(file);
      }
    } catch {}
    return file.path || '';
  },
  approveDroppedMedia: (file) => {
    const filePath = webUtils.getPathForFile(file);
    return filePath ? ipcRenderer.invoke('media:approve-drop', filePath) : Promise.resolve(false);
  },
  openPlaylist: () => ipcRenderer.invoke("dialog:open-playlist"),
  openVideoFile: () => ipcRenderer.invoke('dialog:open-video'),
  getInitialFile: () => ipcRenderer.invoke('app:get-initial-file'),
  onOpenFile: (callback) => {
    ipcRenderer.on('app:open-file', (_event, payload) => callback(payload));
  },
  openSubtitleFile: () => ipcRenderer.invoke('dialog:open-subtitle'),
  readSubtitleFile: (filePath) => ipcRenderer.invoke('fs:read-subtitle', filePath),
  offlineStatus: (target, source) => ipcRenderer.invoke('offline:status', target, source),
  installOfflinePack: (target, source) => ipcRenderer.invoke('offline:install', target, source),
  translateOnline: request => ipcRenderer.invoke('subtitle:online', request),
  translateOffline: (text, target, source) => ipcRenderer.invoke('offline:translate', {text, target, source}),
  getSavedWords: () => ipcRenderer.invoke('storage:get-words'),
  saveWord: (entry) => ipcRenderer.invoke('storage:save-word', entry),
  updateSavedWord: (oldText, updates) => ipcRenderer.invoke('storage:update-word', { oldText, updates }),
  deleteSavedWord: (wordText) => ipcRenderer.invoke('storage:delete-word', wordText),
  getConfig: () => ipcRenderer.invoke('storage:get-config'),
  windowsCaption: process.platform === 'win32',
  setCaptionTheme: theme => ipcRenderer.invoke('window:caption-theme', theme),
  saveConfig: (config) => ipcRenderer.invoke('storage:save-config', config),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('window:is-fullscreen'),
  onFullscreenChange: (callback) => {
    ipcRenderer.on('window:fullscreen-change', (_event, isFullScreen) => callback(isFullScreen));
  },
  // Audio Fix & Transcoding APIs
  probeAudio: (filePath) => ipcRenderer.invoke('audio:probe', filePath),
  transcodeAudio: (filePath) => ipcRenderer.invoke('audio:transcode', filePath),
  getAudioStreamUrl: (params) => ipcRenderer.invoke('audio:get-stream-url', params),
  // VLsub OpenSubtitles APIs
  calculateVLSubHash: (filePath) => ipcRenderer.invoke('vlsub:calculate-hash', filePath),
  searchVLSub: (params) => ipcRenderer.invoke('vlsub:search', params),
  downloadVLSub: (params) => ipcRenderer.invoke('vlsub:download', params),
  // Session & Media History Persistence APIs
  saveMediaSession: (session) => ipcRenderer.invoke('app:save-media-session', session),
  saveMediaSessionSync: (session) => ipcRenderer.sendSync('app:save-media-session-sync', session),
  getMediaHistory: (filePath) => ipcRenderer.invoke('app:get-media-history', filePath),
  signInWithGoogle: () => ipcRenderer.invoke('auth:sign-in-google'),
  importSessionKey: (key) => ipcRenderer.invoke('auth:import-session-key', key),
  onAuthSession: (callback) => ipcRenderer.on('app:auth-session', (_event, session) => callback(session)),
  onPowerSuspendChange: (callback) => ipcRenderer.on('app:power-state', (_event, suspended) => callback(suspended)),
  quitApp: () => ipcRenderer.invoke('app:quit')
});
