'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const TARGETS = new Set(['ar','fr','es','de','it','pt','tr','ru','zh','ja']);
const SCRIPT = String.raw`
import json, sys
sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")
from argostranslate import package, translate
mode, target, source = sys.argv[1:4]
pairs = [(source, target)] if 'en' in (source, target) else [(source, 'en'), ('en', target)]
installed = lambda: all(any(p.from_code == a and p.to_code == b for p in package.get_installed_packages()) for a,b in pairs)
if mode == 'install' and not installed():
    package.update_package_index()
    model = next((p for p in package.get_available_packages() if p.from_code == 'en' and p.to_code == target), None)
    if model is None: raise RuntimeError('No offline model for this language')
    package.install_from_path(model.download())
if mode == 'translate' or mode == 'install':
    if not installed(): raise RuntimeError('Download the language pack first')
    text = json.load(sys.stdin)['text'] if mode == 'translate' else 'Hello world.'
    result = text
    for a,b in pairs: result = translate.translate(result, a, b)
    if not result.strip(): raise RuntimeError('Empty translation')
    print(json.dumps({'ready': True, 'translation': result}, ensure_ascii=False))
else:
    print(json.dumps({'ready': installed()}))
`;
function run(exe, args, env, timeout, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {env, shell:false, windowsHide:true, stdio:['pipe','pipe','pipe']});
    let out='', err='';
    const timer=setTimeout(()=>{child.kill(); reject(new Error('Offline translation operation timed out'));}, timeout);
    child.stdout.setEncoding('utf8'); child.stdout.on('data', d=>{out+=d; if(out.length>1024*1024) child.kill();});
    child.stderr.on('data', d=>{err=(err+d.toString()).slice(-2000);});
    child.on('error', e=>{clearTimeout(timer); reject(e);});
    child.on('close', code=>{clearTimeout(timer); if(code===0) resolve(out); else reject(new Error(err.trim()||'Offline engine failed'));});
    child.stdin.on('error',()=>{}); child.stdin.end(input || '');
  });
}
function createOfflineTranslator(root, runCommand=run) {
  const venv=path.join(root,'venv');
  const python=path.join(venv,process.platform==='win32'?'Scripts/python.exe':'bin/python');
  const env={...process.env,PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8',ARGOS_PACKAGES_DIR:path.join(root,'models'),ARGOS_MODEL_PROVIDER:'OPENNMT',ARGOS_CHUNK_TYPE:'NONE',ARGOS_DEVICE_TYPE:'cpu'};
  let installing=null, busy=false;
  const valid=t=>typeof t==='string'&&(t==='en'||TARGETS.has(t));
  const call=async(mode,target,text,timeout,source='en')=>{
    const raw=await runCommand(python,['-I','-c',SCRIPT,mode,target,source],env,timeout,JSON.stringify({text}));
    return JSON.parse(raw.trim().split(/\r?\n/).pop());
  };
  return {
    async status(target,source='en'){if(valid(target)&&target===source)return {ready:true};if(!valid(source)||!valid(target)||!fs.existsSync(python))return {ready:false};try{return await call('status',target,'',15000,source);}catch{return {ready:false};}},
    async install(target,source='en'){
      if(!valid(source)||!valid(target)||source===target)return {ok:false,error:'Choose two different supported languages.'};
      if(installing)return {ok:false,error:'A language pack is already downloading.'};
      installing=(async()=>{
        fs.mkdirSync(root,{recursive:true});
        if(!fs.existsSync(python)){
          const candidates=process.platform==='win32'?[['py',['-3.11']],['py',['-3']],['python',[]]]:[['python3',[]],['python',[]]];
          let created=false;
          for(const [exe,args] of candidates){try{await runCommand(exe,[...args,'-m','venv',venv],env,120000);created=true;break;}catch{}}
          if(!created)throw new Error('Install Python 3.11 from python.org and try again.');
        }
        if(!(await this.status(target,source)).ready){
          await runCommand(python,['-m','pip','install','--disable-pip-version-check','argostranslate==1.11.0'],env,600000);
        }
        await call('install',target,'',600000,source);
        return {ok:true};
      })();
      try{return await installing;}catch(e){return {ok:false,error:String(e.message).slice(-350)};}finally{installing=null;}
    },
    async translate(text,target,source='en'){
      if(typeof text!=='string'||!text.trim()||text.length>2000)return {ok:false,error:'Invalid text'};
      if(valid(target)&&target===source)return {ok:true,translation:text};
      if(!valid(source)||!valid(target)||!fs.existsSync(python)||installing)return {ok:false,error:'Offline language pack unavailable'};
      if(busy)return {ok:false,error:'Offline translator is busy'};
      busy=true;
      try{const r=await call('translate',target,text,45000,source);return {ok:true,translation:r.translation};}catch{return {ok:false,error:'Offline language pack unavailable. Download it in Options.'};}finally{busy=false;}
    }
  };
}
module.exports={createOfflineTranslator};

