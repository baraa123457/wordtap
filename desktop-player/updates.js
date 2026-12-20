const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const repo = 'baraa123457/wordtap';
const releases = 'https://github.com/' + repo + '/releases';
const installer = 'WordTap-Setup-x64.exe';
const limit = 512 * 1024 * 1024;

function newerRelease(release, current) {
  const match = /^v(\d{1,5}\.\d{1,5}\.\d{1,5})$/.exec(release.tag_name);
  if (!match || release.draft || release.prerelease) return false;
  const installed = current.split('.').map(Number);
  for (const [i, part] of match[1].split('.').entries()) {
    if (+part !== installed[i]) return +part > installed[i];
  }
  return false;
}

function assetFor(release) {
  const url = releases + '/download/' + release.tag_name + '/' + installer;
  const asset = release.assets.find(a => a.name === installer && a.state === 'uploaded');
  if (asset?.browser_download_url !== url || !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
      !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > limit) {
    throw Error('Missing or invalid installer metadata');
  }
  return asset;
}

function verified(file, asset) {
  try {
    if (fs.lstatSync(file).size !== asset.size || !fs.lstatSync(file).isFile()) return false;
    const hash = crypto.createHash('sha256');
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    const fd = fs.openSync(file, 'r');
    try {
      let length;
      while ((length = fs.readSync(fd, buffer)) > 0) hash.update(buffer.subarray(0, length));
    } finally { fs.closeSync(fd); }
    return 'sha256:' + hash.digest('hex') === asset.digest;
  } catch { return false; }
}

async function download(dir, asset, request, filename = installer) {
  fs.mkdirSync(dir, {recursive:true});
  const file = path.join(dir, filename);
  if (verified(file, asset)) return file;
  const tmp = file + '.part';
  fs.rmSync(tmp, {force:true});
  let size = 0;
  let hash = crypto.createHash('sha256');
  const signal = AbortSignal.timeout(900000);
  const output = await fs.promises.open(tmp, 'wx');
  try {
    try {
      for (let attempt = 0; ; attempt++) {
        const headers = size ? {Range:'bytes=' + size + '-'} : {};
        const response = await request(asset.browser_download_url, {signal, headers});
        if (response.status === 200) {
          size = 0;
          hash = crypto.createHash('sha256');
          await output.truncate(0);
        } else if (response.status !== 206 ||
                   !response.headers.get('content-range')?.startsWith('bytes ' + size + '-')) {
          throw Error('Installer unavailable');
        }
        try {
          for await (const chunk of response.body) {
            if (size + chunk.length > asset.size) throw Error('Oversized update');
            let offset = 0;
            while (offset < chunk.length) {
              const {bytesWritten} = await output.write(chunk, offset, chunk.length-offset, size + offset);
              if (!bytesWritten) throw Error('Unable to write update');
              offset += bytesWritten;
            }
            size += chunk.length;
            hash.update(chunk);
          }
          break;
        } catch (error) {
          if (signal.aborted || attempt >= 4 || error.cause?.code !== 'UND_ERR_SOCKET') throw error;
        }
      }
    } finally { await output.close(); }
    if (size !== asset.size || 'sha256:' + hash.digest('hex') !== asset.digest) {
      throw Error('Installer verification failed');
    }
    fs.renameSync(tmp, file);
    return file;
  } finally { fs.rmSync(tmp, {force:true}); }
}

function startUpdates({app, dialog, shell, getWindow, request = fetch}) {
  const current = app.getVersion();
  const automatic = process.platform === 'win32' && process.arch === 'x64' &&
    fs.existsSync(path.join(process.resourcesPath, 'wordtap-nsis'));
  const dir = path.join(app.getPath('userData'), 'updates');
  let pending, checking, announced, prompting = false;
  async function check() {
    const response = await request('https://api.github.com/repos/' + repo + '/releases/latest', {
      signal:AbortSignal.timeout(20000), headers:{'User-Agent':'WordTap-Player/' + current}
    });
    if (!response.ok) throw Error('Update service unavailable');
    const release = await response.json();
    if (!newerRelease(release, current)) {
      if (!pending) fs.rmSync(path.join(dir, installer), {force:true});
      return;
    }
    const tag = release.tag_name;
    if (!automatic) return {tag};
    const asset = assetFor(release);
    const file = await download(dir, asset, request);
    pending = {tag, file, asset};
    return pending;
  }
  async function run(manual = false) {
    if (prompting) return;
    const win = getWindow();
    const notify = msg => {
      if (win && !win.isDestroyed()) win.webContents.send('app:update-status', msg);
    };
    if (manual) notify('Checking for updates…');
    try {
      checking ||= check().finally(() => { checking = null; });
      const result = await checking;
      if (!result) {
        if (manual) notify('WordTap ' + current + ' is up to date');
        return;
      }
      if (!win || win.isDestroyed()) return;
      const title = 'WordTap ' + result.tag;
      if (!manual) {
        if (announced !== result.tag) notify(title + (result.file ?
          ' will install when you quit' : ' available · Help → Check for Updates'));
        announced = result.tag;
        return;
      }
      if (prompting) return;
      prompting = true;
      const choice = await dialog.showMessageBox(win, {
        type:'info', title:'WordTap Updates', cancelId:1, defaultId:1,
        message:title + (result.file ? ' is ready to install' : ' is available'),
        detail:result.file ? 'Quit now or keep watching. The update installs on exit.' :
          'Open GitHub Releases to download the update for your device.',
        buttons:result.file ? ['Quit and Install','Keep Watching'] : ['Open Downloads','Later']
      });
      if (choice.response === 0) {
        if (result.file) app.quit();
        else await shell.openExternal(releases + '/tag/' + result.tag);
      }
    } catch (error) {
      console.warn('Update check failed:', error.message);
      if (manual) notify('Update unavailable. Please try again later.');
    } finally { if (manual) prompting = false; }
  }
  setTimeout(() => run(), 15000).unref();
  setInterval(() => run(), 6 * 3600000).unref();
  app.once('quit', (_event, code) => {
    if (code !== 0 || !pending || !verified(pending.file, pending.asset)) return;
    const child = spawn(pending.file, ['--updated','/S'], {
      detached:true, stdio:'ignore', windowsHide:true
    });
    child.on('error', error => console.warn('Update failed:', error.message));
    child.unref();
  });
  return () => run(true);
}

module.exports = {startUpdates, newerRelease, assetFor, verified, download};
