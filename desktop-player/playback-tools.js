(function () {
  'use strict';
  function parseTime(value) {
    const parts = String(value).trim().split(':');
    if (parts.length > 3 || parts.some(p => !/^\d+(\.\d+)?$/.test(p))) return null;
    if (parts.length > 1 && parts.slice(1).some(p => Number(p) >= 60)) return null;
    const seconds = parts.reduce((a, p) => a * 60 + Number(p), 0);
    return Number.isFinite(seconds) ? seconds : null;
  }
  function validRange(a, b, duration) {
    return Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b - a >= .25 && b <= duration;
  }
  function mount({video, getFileKey, getCue, seek, setSpeed, setEqualizer, pickFiles, playFile, formatTime, toast, closeMenus}) {
    const panel = document.getElementById('advanced-playback');
    const $ = id => document.getElementById('ap-' + id);
    let a = null, b = null, looping = false, repeat = false, sleepUntil = 0;
    const mediaReady = () => Number.isFinite(video.duration) && video.duration > 0;
    const status = message => { $('status').textContent = message; };
    const refresh = () => {
      $('range').textContent = 'A: ' + (a === null ? '—' : formatTime(a)) + ' · B: ' + (b === null ? '—' : formatTime(b));
      $('loop').setAttribute('aria-pressed', String(looping));
      $('loop').textContent = looping ? 'Stop A–B repeat' : 'Start A–B repeat';
      $('repeat').checked = repeat;
      video.loop = repeat && !looping;
    };
    const jump = t => {
      if (!mediaReady() || !Number.isFinite(t)) return false;
      seek(Math.max(0, Math.min(video.duration, t)));
      return true;
    };
    const startLoop = () => {
      if (!validRange(a, b, video.duration)) return status('Set A and B at least 0.25 seconds apart.');
      looping = true; refresh(); jump(a);
      video.play().catch(() => status('Press Play to start repeating.'));
    };
    const bind = (id, fn) => $(id).addEventListener('click', fn);
    const open = () => { closeMenus(); panel.hidden = false; $('close').focus(); renderBookmarks(); updateInfo(); };
    document.getElementById('menu-item-advanced-playback').addEventListener('click', open);
    bind('close', () => { panel.hidden = true; });
    panel.addEventListener('keydown', e => {
      if (e.key === 'Escape') { panel.hidden = true; e.preventDefault(); }
      e.stopPropagation();
    });
    panel.addEventListener('keyup', e => e.stopPropagation());
    bind('jump', () => { const t = parseTime($('time').value); status(t !== null && t <= video.duration && jump(t) ? 'Jumped to ' + formatTime(t) : 'Enter seconds or HH:MM:SS within the video.'); });
    bind('a', () => { if (!mediaReady()) return; a = video.currentTime; b = null; looping = false; refresh(); });
    bind('b', () => { if (!mediaReady()) return; if (!validRange(a, video.currentTime, video.duration)) return status('Set A first, then choose a later B.'); b = video.currentTime; refresh(); });
    bind('loop', () => { if (looping) { looping = false; refresh(); } else startLoop(); });
    bind('clear', () => { a = b = null; looping = false; refresh(); });
    bind('line', () => { const cue = getCue(); if (!cue || !mediaReady()) return status('No active subtitle line.'); a = Math.max(0, cue.start); b = Math.min(video.duration, cue.end); startLoop(); });
    $('repeat').addEventListener('change', () => { repeat = $('repeat').checked; refresh(); });
    video.addEventListener('timeupdate', () => { if (looping && !video.seeking && video.currentTime >= b) jump(a); });
    video.addEventListener('ended', () => { if (looping) { jump(a); video.play().catch(() => {}); } });
    video.addEventListener('loadstart', () => { a = b = null; looping = false; refresh(); renderBookmarks(); });
    for (const [id, direction] of [['frame-back', -1], ['frame-next', 1]]) bind(id, () => { if (!mediaReady()) return; video.pause(); jump(video.currentTime + direction / Number($('fps').value)); });
    $('speed').addEventListener('change', () => setSpeed(Number($('speed').value)));
    video.addEventListener('ratechange', () => { $('speed').value = String(video.playbackRate); });
    const key = 'wordtap.player.bookmarks.v1';
    function read() { try { const data = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(data) ? data.filter(x => x && typeof x.file === 'string' && Number.isFinite(x.time) && typeof x.name === 'string') : []; } catch { return []; } }
    function write(items) { try { localStorage.setItem(key, JSON.stringify(items.slice(-500))); return true; } catch { status('Could not save bookmarks.'); return false; } }
    function renderBookmarks() {
      const list = $('bookmarks'); list.replaceChildren();
      const file = getFileKey();
      for (const item of read().filter(x => x.file === file)) {
        const row = document.createElement('div'); row.className = 'ap-row';
        const btn = document.createElement('button'); btn.textContent = formatTime(item.time) + ' · ' + item.name; btn.onclick = () => jump(item.time);
        const del = document.createElement('button'); del.textContent = 'Remove'; del.onclick = () => { write(read().filter(x => !(x.file === item.file && x.time === item.time && x.name === item.name))); renderBookmarks(); };
        row.append(btn, del); list.append(row);
      }
    }
    bind('bookmark', () => { const file = getFileKey(); if (!file || !mediaReady()) return status('Open a local video first.'); const items = read(); if (items.filter(x => x.file === file).length >= 50) return status('Maximum 50 bookmarks per video.'); if (write([...items, {file, time: video.currentTime, name: $('name').value.trim().slice(0, 80) || 'Bookmark'}])) { $('name').value = ''; renderBookmarks(); status('Bookmark saved.'); } });
    let playlist = [];
    function renderPlaylist() {
      const list = $('files'); list.replaceChildren();
      playlist.forEach((file, i) => {
        const row = document.createElement('div'); row.className = 'ap-row';
        const btn = document.createElement('button'); btn.textContent = (getFileKey() === file.filePath ? 'Playing: ' : '') + file.fileName;
        btn.addEventListener('click', () => playFile(file));
        const del = document.createElement('button'); del.textContent = 'Remove';
        del.addEventListener('click', () => { playlist.splice(i, 1); renderPlaylist(); });
        row.append(btn, del); list.append(row);
      });
    }
    bind('add-files', async () => {
      try {
        const files = await pickFiles();
        for (const file of files.filter(Boolean)) {
          if (playlist.length < 100 && !playlist.some(x => x.filePath === file.filePath)) playlist.push(file);
        }
        renderPlaylist();
        if (!mediaReady() && playlist.length) await playFile(playlist[0]);
      } catch { status('Could not open playlist files.'); }
    });
    function moveFile(direction) {
      const i = playlist.findIndex(x => x.filePath === getFileKey());
      const next = playlist[i + direction];
      if (next) playFile(next);
      else status('No more files in the playlist.');
    }
    bind('prev-file', () => moveFile(-1));
    bind('next-file', () => moveFile(1));
    bind('clear-files', () => { playlist = []; renderPlaylist(); });
    video.addEventListener('loadstart', renderPlaylist);
    video.addEventListener('ended', () => {
      if (!looping && !repeat && $('auto-next').checked && playlist.some(x => x.filePath === getFileKey())) moveFile(1);
    });
    const bands = [100, 300, 1000, 3000, 10000].map(f => {
      const label = document.createElement('label');
      label.textContent = f + ' Hz';
      const slider = document.createElement('input');
      slider.type = 'range'; slider.min = '-12'; slider.max = '12'; slider.value = '0';
      const value = document.createElement('span'); value.textContent = '0 dB';
      label.append(slider, value); $('eq-bands').append(label);
      slider.addEventListener('input', () => applyEq());
      return {slider, value};
    });
    function applyEq() {
      const values = bands.map(({slider, value}) => { value.textContent = slider.value + ' dB'; return Number(slider.value); });
      if (!setEqualizer(values)) status('Equalizer unavailable on this playback device.');
    }
    $('eq-preset').addEventListener('change', () => {
      const values = {flat:[0,0,0,0,0], speech:[-5,-3,3,5,1], bass:[6,3,0,-1,-2], treble:[-2,-1,0,3,5]}[$('eq-preset').value];
      bands.forEach(({slider}, i) => slider.value = String(values[i])); applyEq();
    });
    const effects = ['brightness', 'contrast', 'saturation', 'zoom', 'rotation'];
    const applyEffects = () => { video.style.filter = 'brightness(' + $('brightness').value + '%) contrast(' + $('contrast').value + '%) saturate(' + $('saturation').value + '%)'; video.style.scale = String(Number($('zoom').value) / 100); video.style.rotate = $('rotation').value + 'deg'; };
    effects.forEach(id => $(id).addEventListener('input', applyEffects));
    bind('reset', () => { effects.forEach(id => $(id).value = id === 'rotation' ? '0' : '100'); applyEffects(); });
    bind('snapshot', () => {
      if (!video.videoWidth || !video.videoHeight) return status('Open a video first.');
      try {
        const canvas = document.createElement('canvas'); canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        canvas.toBlob(blob => { if (!blob) return status('Snapshot unavailable.'); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'WordTap-' + Math.floor(video.currentTime * 1000) + '.png'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); status('Snapshot requested.'); }, 'image/png');
      } catch { status('This video does not allow snapshots.'); }
    });
    bind('sleep', () => { sleepUntil = Date.now() + Number($('minutes').value) * 60000; status('Sleep timer started.'); });
    bind('cancel-sleep', () => { sleepUntil = 0; $('timer').textContent = 'Off'; });
    function updateInfo() {
      const q = video.getVideoPlaybackQuality?.();
      $('info').textContent = mediaReady() ? video.videoWidth + ' × ' + video.videoHeight + ' · ' + formatTime(video.duration) + (q ? ' · ' + q.droppedVideoFrames + ' dropped frames' : '') : 'No video loaded';
    }
    setInterval(() => { if (sleepUntil && Date.now() >= sleepUntil) { sleepUntil = 0; video.pause(); toast('Sleep timer: playback paused'); } $('timer').textContent = sleepUntil ? formatTime(Math.ceil((sleepUntil - Date.now()) / 1000)) : 'Off'; if (!panel.hidden) updateInfo(); }, 1000);
    refresh();
  }
  if (typeof module !== 'undefined') module.exports = {parseTime, validRange};
  else window.WordTapPlaybackTools = {mount};
})();
