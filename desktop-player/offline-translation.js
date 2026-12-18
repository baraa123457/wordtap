'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const LANGUAGES = new Set(['en','ar','fr','es','de','it','pt','tr','ru','zh','ja']);
const valid = t => LANGUAGES.has(t);
const fail = (code, error) => ({ok:false, ready:false, code, error});
const executableName = process.platform === 'win32' ? 'wordtap-offline.exe' : 'wordtap-offline';

function run(exe, args, env, timeout, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {env, shell:false, windowsHide:true, stdio:['pipe','pipe','pipe']});
    let out = '', err = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Offline translation operation timed out'));
    }, timeout);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', d => { out += d; if (out.length > 1024 * 1024) child.kill(); });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', d => { err = (err + d).slice(-2000); });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      if (err.trim()) console.warn('[offline translation]', err.trim());
      if (code === 0) resolve(out);
      else reject(new Error(err.trim() || 'Offline engine failed'));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input || '');
  });
}

function createOfflineTranslator(root, runCommand = run, runtimeDir = path.join(__dirname, 'offline-runtime-dist', 'wordtap-offline')) {
  const executable = path.join(runtimeDir, executableName);
  const env = {...process.env, PYTHONUTF8:'1', PYTHONIOENCODING:'utf-8', WORDTAP_OFFLINE_MODELS:path.join(root,'models')};
  // Isolate from arbitrary Python installations and user site packages.
  delete env.PYTHONHOME;
  delete env.PYTHONPATH;
  let queue = Promise.resolve();
  let pending = 0;
  let installing = null;
  const checks = new Map();

  function enqueue(task) {
    if (pending >= 24) return Promise.resolve(fail('busy', 'Too many translation requests. Please retry.'));
    pending++;
    const next = queue.then(task, task);
    queue = next.then(() => {}, () => {});
    return next.finally(() => { pending--; });
  }

  async function call(mode, target, text, timeout, source) {
    if (!fs.existsSync(executable)) {
      return fail('runtime_missing', 'Offline engine is missing. Update or reinstall WordTap Player.');
    }
    try {
      const raw = await runCommand(executable, [mode, target, source], env, timeout, JSON.stringify({text}));
      const result = JSON.parse(raw.trim().split(/\r?\n/).pop());
      if (result?.ok === true && result.ready === true && typeof result.translation === 'string' && result.translation.trim()) {
        return result;
      }
      if (result?.ok === false && typeof result.error === 'string') return result;
      throw new Error('Invalid offline engine response');
    } catch (error) {
      console.warn('Offline engine request failed:', error.message);
      return fail('engine_failed', 'Offline engine failed. Test or repair it in Options, then retry.');
    }
  }

  const invalidLanguage = () => fail('invalid_language','Choose a specific supported subtitle and translation language in Options.');

  return {
    status(target,source='en') {
      if (!valid(source) || !valid(target)) return Promise.resolve(invalidLanguage());
      if (target === source) return Promise.resolve({ok:true,ready:true});
      const key = source + '|' + target;
      if (checks.has(key)) return checks.get(key);
      const check = enqueue(() => call('status',target,'',60000,source)).finally(() => checks.delete(key));
      checks.set(key, check);
      return check;
    },
    install(target,source='en') {
      if (!valid(source) || !valid(target) || source === target) return Promise.resolve(invalidLanguage());
      if (installing) return Promise.resolve(fail('installing','A language pack is already downloading.'));
      installing = enqueue(() => call('install',target,'',900000,source)).finally(() => { installing = null; });
      return installing;
    },
    translate(text,target,source='en') {
      if (typeof text !== 'string' || !text.trim() || text.length > 2000) return Promise.resolve(fail('invalid_text','Invalid text'));
      if (!valid(source) || !valid(target)) return Promise.resolve(invalidLanguage());
      if (target === source) return Promise.resolve({ok:true,translation:text});
      // Serialize concurrent clicks rather than misreporting busy as a missing pack.
      if (installing) return Promise.resolve(fail('installing','Offline models are being installed. Try again when setup finishes.'));
      return enqueue(async () => {
        let result = await call('translate',target,text,60000,source);
        // Retry transient child-process/initialization failure once, never a known missing pack.
        if (result.code === 'engine_failed') result = await call('translate',target,text,60000,source);
        return result;
      });
    }
  };
}
module.exports = {createOfflineTranslator};
