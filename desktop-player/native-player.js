'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const {spawn,execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {verified,download} = require('./updates');
const archive = {
  browser_download_url: 'https://github.com/shinchiro/mpv-winbuild-cmake/releases/download/20261210/mpv-x86_64-20261210-git-afd386480c.7z',
  size: 34578079, digest:'sha256:f91b579ecbbf620c7dcd4de100e5a79589fb5ea224e9d2e95c78c792d5eea63a'
};
const binary = {size:123271680,digest:'sha256:96339a3869bdbaeb4dde87bd38bada73dfdd7ac36a9b8b3139a27d947e5dc1f0'};

async function resolvePlayer(dir, dialog, parent) {
  if (process.platform !== 'win32') {
    const installed = ['/Applications/mpv.app/Contents/MacOS/mpv','/opt/homebrew/bin/mpv','/usr/local/bin/mpv','/usr/bin/mpv'].find(p=>fs.existsSync(p));
    if (!installed) throw Error('Install mpv from mpv.io first, then try again.');
    return installed;
  }
  const folder = path.join(dir,'mpv','20261210');
  const player = path.join(folder,'mpv.exe');
  if (verified(player,binary)) return player;
  const {response} = await dialog.showMessageBox(parent,{
    type:'question',title:'Native Playback',message:'Download mpv for native playback?',
    detail:'Download 35 MB from the shinchiro Windows builds on GitHub. WordTap verifies the download and keeps mpv in its application data folder.',
    buttons:['Download','Cancel'],defaultId:0,cancelId:1
  });
  if (response !== 0) return null;
  const file = await download(folder,archive,fetch,'mpv.7z');
  await promisify(execFile)(path.join(process.env.SystemRoot,'System32','tar.exe'),
    ['-xf',file,'-C',folder,'mpv.exe'],{windowsHide:true,timeout:90000});
  if (!verified(player,binary)) throw Error('mpv verification failed');
  fs.unlinkSync(file);
  return player;
}

// Only allow playback controls from the renderer.
function control(key,value) {
  if (['pause','mute'].includes(key) && typeof value === 'boolean') return ['set_property',key,value];
  if (!Number.isFinite(value)) return null;
  if (key === 'seek' && value >= 0 && value <= 1e7) return ['seek',value,'absolute+exact'];
  const ranges = {volume:[0,150],speed:[0.1,8],'audio-delay':[-600,600],'sub-delay':[-600,600]};
  if (typeof key==='string' && Object.hasOwn(ranges,key) && value >= ranges[key][0] && value <= ranges[key][1]) return ['set_property',key,value];
  return null;
}

function launch(player,file,options,notify,headless=false) {
  const win = process.platform === 'win32';
  const tmp = win ? null : fs.mkdtempSync('/tmp/wordtap-');
  const endpoint = win ? '\\\\.\\pipe\\wordtap-'+crypto.randomUUID() : path.join(tmp,'s');
  const args = ['--no-config','--load-scripts=no','--ytdl=no','--no-terminal','--no-resume-playback',
    '--no-save-position-on-quit','--sub-auto=no','--audio-file-auto=no',
    '--hwdec='+(options.software?'no':'auto-safe'),'--volume-max=150','--pause','--keep-open=yes',
    '--input-ipc-server='+endpoint,'--title=WordTap · mpv','--start='+options.start,
    ...(options.subtitle?['--sub-file='+options.subtitle]:[]),
    ...(headless?['--vo=null','--ao=null']:[]),'--',file];
  const child = spawn(player,args,{windowsHide:headless,stdio:'ignore'});
  let socket, timer, done=false, ready=false, buffer='';
  const pending = new Map();
  const timeout=setTimeout(()=>end('mpv did not load this file'),18000);
  function write(command) {
    if (socket?.writable && !done) socket.write(JSON.stringify({command})+'\n');
  }
  function end(error) {
    if (done) return;
    done=true;
    clearTimeout(timer);
    clearTimeout(timeout);
    socket?.destroy();
    if (child.exitCode===null && !child.killed) child.kill();
    if (tmp) {
      fs.unlink(endpoint,()=>fs.rmdir(tmp,()=>{}));
    }
    notify({type:'closed',error});
  }
  function receive(line) {
    let msg;
    try { msg=JSON.parse(line); } catch { return; }
    if (msg.event==='playback-restart') notify({type:'seeked'});
    if (msg.event!=='property-change' || !['time-pos','pause','duration','eof-reached','speed'].includes(msg.name)) return;
    if (typeof msg.data!=='boolean' && !Number.isFinite(msg.data)) return;
    if (!ready && msg.name==='time-pos') {
      ready=true;
      clearTimeout(timeout);
      notify({type:'ready'});
      if (!pending.has('pause')) write(['set_property','pause',options.paused]);
      for (const command of pending.values()) write(command);
      pending.clear();
    }
    notify({type:msg.name,value:msg.data});
  }
  function connect() {
    if (done) return;
    const client=net.connect(endpoint);
    client.once('error',()=>{
      if (socket) end('mpv disconnected');
      else if (!done) timer=setTimeout(connect,100);
    });
    client.once('connect',()=>{
      if (done) return client.destroy();
      socket=client;
      for (const key of ['volume','mute','speed','sub-delay','audio-delay']) {
        const command=control(key,options[key]);
        if (command) write(command);
      }
      ['duration','pause','time-pos','eof-reached','speed'].forEach((key,i)=>write(['observe_property',i+1,key]));
      client.setEncoding('utf8');
      client.on('data',data=>{
        buffer+=data;
        const lines=buffer.split('\n');
        buffer=lines.pop();
        lines.forEach(receive);
      });
    });
  }
  child.once('error',()=>end('Could not start mpv'));
  child.once('exit',code=>end(code || !ready ? 'mpv could not play this file' : null));
  connect();
  return {
    close:()=>end(null),
    send(key,value) {
      const command = control(key,value);
      if (!command || done) return;
      if (ready) write(command);
      else pending.set(key,command);
    }
  };
}

module.exports={launch,resolvePlayer,control};
