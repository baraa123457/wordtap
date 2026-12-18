import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, FlatList, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, TextInput, View, Alert } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import * as Speech from 'expo-speech';
import type { Session } from '@supabase/supabase-js';
import { mainClient, connectShare, disconnectShare, temporaryClient } from './src/auth';
import { AUTH_REDIRECT, SITE, IOS_SHARE_ENABLED } from './src/config';
import { DEFAULT_SETTINGS, errorMessage, fetchStats, fetchWords, getSettings, setSettings, saveTranslation, type Settings, type Word } from './src/api';
import { languageName, parseSelectionUrl, LANGUAGES } from './src/core';
import Translator from './src/Translator';
import WebLearning from './src/WebLearning';
import { Brand, Button, Card, Txt, styles, useColors, yellow, type Colors } from './src/ui';

const client = mainClient();
type Tab = 'Home'|'Translate'|'Words'|'Practice'|'Settings';
const tabs: {name:Tab; icon:string}[] = [{name:'Home',icon:'⌂'},{name:'Translate',icon:'Aa'},{name:'Words',icon:'▤'},{name:'Practice',icon:'▷'},{name:'Settings',icon:'⚙'}];

function Login({ colors, dismiss }: {colors:Colors; dismiss:()=>void}) {
  const [email,setEmail]=useState(''), [password,setPassword]=useState(''), [signup,setSignup]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  async function submit() {
    setBusy(true);setError('');setNotice('');
    try {
      if(signup) {
        const {data,error}=await temporaryClient().auth.signUp({email:email.trim(),password,options:{emailRedirectTo:SITE+'/auth/callback'}});
        if(error)throw error;
        if(!data.session){setNotice('Check your email to confirm your account, then sign in.');setSignup(false);} else { const {error:sessionError}=await client.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});if(sessionError)throw sessionError; }
      } else {
        const {error}=await client.auth.signInWithPassword({email:email.trim(),password});
        if(error)throw error;
      }
    } catch(e){setError(errorMessage(e));} finally{setBusy(false);}
  }
  async function google() {
    setBusy(true);setError('');
    try {
      const {data,error}=await client.auth.signInWithOAuth({provider:'google',
        options:{redirectTo:AUTH_REDIRECT,skipBrowserRedirect:true}});
      if(error||!data.url)throw error||new Error('Google sign-in unavailable.');
      if(new URL(data.url).searchParams.get('code_challenge_method')?.toLowerCase()!=='s256')throw new Error('Secure OAuth is not available on this device. Use email sign-in.');
      const result=await WebBrowser.openAuthSessionAsync(data.url,AUTH_REDIRECT);
      if(result.type==='success'){
        const callback=new URL(result.url);
        if(callback.protocol!=='wordtap:'||callback.host!=='auth'||callback.pathname!=='/callback')throw new Error('Unexpected sign-in callback.');
        const code=callback.searchParams.get('code');
        if(!code)throw new Error(callback.searchParams.get('error_description')||'Sign-in code missing. Check the Supabase redirect allowlist.');
        const flowId=callback.searchParams.get('sb_flow_id');
        const {error:exchange}=await client.auth.exchangeCodeForSession(code,flowId?{flowId}:undefined);
        if(exchange)throw exchange;
      }
    } catch(e){setError(errorMessage(e));}finally{setBusy(false);}
  }
  async function reset(){
    if(!email.trim()){setError('Enter your email first.');return;}
    setBusy(true);setError('');
    try{const{error}=await temporaryClient().auth.resetPasswordForEmail(email.trim(),{redirectTo:SITE+'/auth/callback'});if(error)throw error;setNotice('Password reset email sent.');}
    catch(e){setError(errorMessage(e));}finally{setBusy(false);}
  }
  return <ScrollView contentContainerStyle={[styles.page,{flexGrow:1,justifyContent:'center'}]} keyboardShouldPersistTaps="handled">
    <Brand colors={colors}/>
    <Card colors={colors}>
      <Txt color={colors.text} weight="800" size={27}>{signup?'Create your account':'Welcome back'}</Txt>
      <Txt color={colors.muted}>Use the same account as WordTap on your computer.</Txt>
      <Button colors={colors} label="Continue with Google" onPress={()=>void google()} quiet disabled={busy}/>
      <Txt color={colors.muted} size={13}>Email</Txt>
      <TextInput autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} style={[styles.field,{borderColor:colors.border,color:colors.text}]} placeholder="you@example.com" placeholderTextColor={colors.muted}/>
      <Txt color={colors.muted} size={13}>Password</Txt>
      <TextInput secureTextEntry autoComplete={signup?'new-password':'current-password'} value={password} onChangeText={setPassword} style={[styles.field,{borderColor:colors.border,color:colors.text}]} placeholder="Password" placeholderTextColor={colors.muted}/>
      {!!error&&<Txt color={colors.error}>{error}</Txt>}
      {!!notice&&<Txt color={colors.ok}>{notice}</Txt>}
      <Button colors={colors} label={signup?'Create account':'Sign in'} busy={busy} disabled={!email.trim()||password.length<6} onPress={()=>void submit()}/>
      <Pressable onPress={()=>{setSignup(!signup);setError('');}} disabled={busy}><Txt color={colors.text} weight="600">{signup?'Already have an account? Sign in':'New to WordTap? Create account'}</Txt></Pressable>
      {!signup&&<Pressable onPress={()=>void reset()} disabled={busy}><Txt color={colors.muted}>Forgot password?</Txt></Pressable>}
    </Card>
    <Button colors={colors} label="Continue as guest" quiet onPress={dismiss}/>
  </ScrollView>;
}

function Home({colors,session,version,openWeb,openPractice,openWords,openTranslate,signIn}:{colors:Colors;session:Session|null;version:number;openWeb:(p:string)=>void;openPractice:()=>void;openWords:()=>void;openTranslate:()=>void;signIn:()=>void}) {
  const [data,setData]=useState<Awaited<ReturnType<typeof fetchStats>>|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const loadGeneration=useRef(0);
  const load=useCallback(async()=>{
    const generation=++loadGeneration.current;
    if(!session){setData(null);setBusy(false);return;}
    setBusy(true);setError('');
    try {
      const stats=await fetchStats(client);
      if(generation===loadGeneration.current)setData(stats);
    } catch(e) {
      if(generation===loadGeneration.current)setError(errorMessage(e));
    } finally {
      if(generation===loadGeneration.current)setBusy(false);
    }
  },[session?.user.id,version]);
  useEffect(()=>{void load();return()=>{loadGeneration.current++;};},[load]);
  return <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={busy} onRefresh={()=>void load()} tintColor={yellow}/>}>
    <View style={styles.heading}>
      <Txt color={colors.text} weight="800" size={28}>Keep learning.</Txt>
      <Txt color={colors.muted} size={15}>{session?'Your vocabulary, wherever you go.':'Translate anything. Save what matters.'}</Txt>
    </View>
    <View style={{backgroundColor:colors.dark?'#1b1f42':'#151833',borderRadius:24,padding:22,gap:15}}>
      <Txt color="#facc3b" weight="700" size={13}>DAILY PRACTICE</Txt>
      <Txt color="#fff" weight="800" size={28}>{session?dateLabel():'Learn a little every day'}</Txt>
      {session&&data?<><Txt color="#b9bfdc" size={14}>{data.stats.today_xp} / {data.stats.daily_goal} XP</Txt>
        <View style={{height:8,backgroundColor:'#40466e',borderRadius:20,overflow:'hidden'}}><View style={{width:(Math.min(100,data.stats.today_xp/Math.max(1,data.stats.daily_goal)*100)+'%') as `${number}%`,height:8,backgroundColor:yellow}}/></View></>:<Txt color="#b9bfdc">Build your vocabulary with your own saved words.</Txt>}
      <Button colors={colors} label={session?'Start practice':'Sign in to sync progress'} onPress={session?openPractice:signIn}/>
    </View>
    {!!error&&<Txt color={colors.error}>{error}</Txt>}
    {session&&<View style={{flexDirection:'row',gap:10}}>
      {[[data?.total,'Saved words'],[data?.due,'Due for review'],[data?.stats.streak,'Day streak']].map(([value,label])=><View key={String(label)} style={{flex:1,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card,padding:13,borderRadius:18,gap:6}}><Txt color={colors.text} weight="800" size={22}>{value??'—'}</Txt><Txt color={colors.muted} size={12}>{label}</Txt></View>)}
    </View>}
    <Card colors={colors}>
      <Txt color={colors.text} weight="800" size={20}>Translate instantly</Txt>
      <Txt color={colors.muted}>{Platform.OS==='android'?'Select text in another app and choose Translate with WordTap.':IOS_SHARE_ENABLED?'Select text, tap Share, then choose WordTap.':'Select text and run your Translate with WordTap shortcut, or paste it here.'}</Txt>
      <Button colors={colors} label="Open translator" onPress={openTranslate}/>
    </Card>
    {session&&<Card colors={colors}><Txt color={colors.text} weight="800" size={19}>Your learning</Txt>
      <Button colors={colors} label="Saved vocabulary" onPress={openWords} quiet/>
      <Button colors={colors} label="Browse decks" onPress={()=>openWeb('/decks')} quiet/>
      <Button colors={colors} label="Practice history" onPress={()=>openWeb('/history')} quiet/>
      <Button colors={colors} label="Full dashboard & OCR" onPress={()=>openWeb('/dashboard')} quiet/>
    </Card>}
  </ScrollView>;
}
function dateLabel(){return new Date().toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});}

function Words({colors,session,version,signIn,openWeb}:{colors:Colors;session:Session|null;version:number;signIn:()=>void;openWeb:(p:string)=>void}) {
  const [words,setWords]=useState<Word[]>([]),[query,setQuery]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[hasMore,setHasMore]=useState(true);
  const [editing,setEditing]=useState<Word|null>(null),[value,setValue]=useState('');
  const page=useRef(0), serial=useRef(0), loading=useRef(false);
  const load=useCallback(async(reset:boolean)=>{
    if(!session)return;
    if(!reset&&(loading.current||!hasMore))return;
    const generation=reset?++serial.current:serial.current;
    const next=reset?0:page.current+1;
    loading.current=true;setBusy(true);setError('');
    try{const batch=await fetchWords(client,next,query);if(generation!==serial.current)return;page.current=next;setHasMore(batch.length===40);setWords(prev=>reset?batch:[...prev,...batch.filter(w=>!prev.some(p=>p.id===w.id))]);}
    catch(e){if(generation===serial.current)setError(errorMessage(e));}
    finally{if(generation===serial.current){loading.current=false;setBusy(false);}}
  },[session?.user.id,query,hasMore]);
  useEffect(()=>{
    // Invalidate immediately on search changes, not only after the debounce.
    serial.current++;
    loading.current=true;
    const t=setTimeout(()=>void load(true),200);
    return()=>{clearTimeout(t);serial.current++;loading.current=false;};
  },[session?.user.id,query,version]);
  if(!session)return <View style={styles.page}><Txt color={colors.text} weight="800" size={26}>Your words</Txt><Button colors={colors} label="Sign in to view vocabulary" onPress={signIn}/></View>;
  async function edit(){if(!editing||!value.trim()||value.length>500)return;const {error}=await client.from('words').update({translation:value.trim()}).eq('id',editing.id);if(error){setError(error.message);return;}setEditing(null);void load(true);}
  function remove(w:Word){Alert.alert('Delete word?',w.text,[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:async()=>{const {error}=await client.rpc('delete_word',{p_word_id:w.id});if(error)setError(error.message);else void load(true);}}]);}
  return <View style={{flex:1,paddingHorizontal:18,paddingTop:16,gap:12}}>
    <Txt color={colors.text} weight="800" size={28}>Your words</Txt>
    <TextInput placeholder="Search vocabulary" placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} autoCorrect={false} style={[styles.field,{borderColor:colors.border,backgroundColor:colors.card,color:colors.text}]}/>
    {!!error&&<Txt color={colors.error}>{error}</Txt>}
    {editing&&<Card colors={colors}><Txt color={colors.text} weight="700">Edit {editing.text}</Txt><TextInput value={value} onChangeText={setValue} style={[styles.field,{borderColor:colors.border,color:colors.text}]}/><Button colors={colors} label="Save changes" onPress={()=>void edit()}/><Button colors={colors} quiet label="Cancel" onPress={()=>setEditing(null)}/></Card>}
    <FlatList data={words} keyExtractor={w=>w.id} onEndReached={()=>void load(false)} onEndReachedThreshold={0.4} refreshControl={<RefreshControl refreshing={busy} onRefresh={()=>void load(true)} tintColor={yellow}/>}
      contentContainerStyle={{gap:10,paddingBottom:24}} ListEmptyComponent={!busy?<Txt color={colors.muted}>{query?'No matching words.':'Save words to start learning.'}</Txt>:null}
      ListFooterComponent={busy?<ActivityIndicator color={yellow}/>:null}
      renderItem={({item:w})=><Card colors={colors}><View style={{...styles.row,justifyContent:'space-between'}}><View style={{flex:1,gap:5}}><Txt color={colors.text} size={20} weight="800">{w.text}</Txt><Txt color={colors.muted} size={12}>{languageName(w.src_lang)} {w.part_of_speech?' · '+w.part_of_speech:''}</Txt><Txt color={colors.text} size={17}>{w.translation}</Txt></View><Pressable onPress={()=>{Speech.stop();Speech.speak(w.text,{language:w.src_lang});}}><Txt color={colors.muted} weight="600">Listen</Txt></Pressable></View>
        {!!w.sentence&&<Txt color={colors.muted} size={13}>{w.sentence}</Txt>}
        <View style={{flexDirection:'row',gap:18}}><Pressable onPress={()=>{setEditing(w);setValue(w.translation);}}><Txt color={colors.text} weight="600" size={13}>Edit</Txt></Pressable><Pressable onPress={()=>remove(w)}><Txt color={colors.error} weight="600" size={13}>Delete</Txt></Pressable></View></Card>}/>
    <Button colors={colors} label="Full vocabulary manager" quiet onPress={()=>openWeb('/words')}/>
  </View>;
}

function Main() {
  const [session,setSession]=useState<Session|null>(null), [ready,setReady]=useState(false),[tab,setTab]=useState<Tab>('Home');
  const [login,setLogin]=useState(false),[settings,setSettingsState]=useState(DEFAULT_SETTINGS),[error,setError]=useState('');
  const [selection,setSelection]=useState<{text:string;fromSelection:boolean;id:number}|null>(null),[web,setWeb]=useState<string|null>(null),[version,setVersion]=useState(0),[shareBusy,setShareBusy]=useState(false),[shareNotice,setShareNotice]=useState('');
  const colors=useColors(settings.theme);
  const shareTask=useRef<Promise<void>|null>(null);
  const pendingSelection=useRef<typeof selection>(null);
  const signIn=()=>setLogin(true);
  useEffect(()=>{
    let active=true;
    let authEventReceived=false;
    void client.auth.getSession().then(({data,error})=>{
      if(active&&!authEventReceived){setSession(data.session);setReady(true);if(error)setError(error.message);}
    }).catch(e=>{if(active&&!authEventReceived){setReady(true);setError(errorMessage(e));}});
    const{data:{subscription}}=client.auth.onAuthStateChange((_event,next)=>{if(active){authEventReceived=true;setSession(next);setReady(true);if(next){setLogin(false);if(pendingSelection.current){setSelection(pendingSelection.current);pendingSelection.current=null;}}}});
    client.auth.startAutoRefresh();
    const app=AppState.addEventListener('change',state=>{
      if(state==='active'){client.auth.startAutoRefresh();setVersion(v=>v+1);}
      else client.auth.stopAutoRefresh();
    });
    function incoming(url:string|null){const parsed=parseSelectionUrl(url);if(parsed){setWeb(null);setSelection({...parsed,id:Date.now()});}}
    void Linking.getInitialURL().then(incoming);
    const link=Linking.addEventListener('url',event=>incoming(event.url));
    return()=>{active=false;subscription.unsubscribe();app.remove();link.remove();client.auth.stopAutoRefresh();};
  },[]);
  useEffect(()=>{
    if(!session){setSettingsState(DEFAULT_SETTINGS);return;}
    let active=true;
    void getSettings(client).then(s=>{if(active)setSettingsState(s);}).catch(()=>undefined);
    return()=>{active=false;};
  },[session?.user.id,version]);
  const closeSelection=()=>{const was=selection?.fromSelection;setSelection(null);if(was&&Platform.OS==='android')BackHandler.exitApp();};
  function openWeb(path:string){if(!session){signIn();return;}setWeb(path);}
  async function save(result:Parameters<typeof saveTranslation>[1],meaning:string,context:string,source='Mobile translator'){
    if(!session){setSelection(null);signIn();throw new Error('Sign in to save.');}
    await saveTranslation(client,result,meaning,source,context);setVersion(v=>v+1);
  }
  async function patch(p:Partial<Settings>){
    if(!session){setSettingsState(s=>({...s,...p}));return;}
    try {await setSettings(client,p);setSettingsState(s=>({...s,...p}));setError('');} catch(e){setError(errorMessage(e));}
  }
  async function enableShare(){
    if(!IOS_SHARE_ENABLED||!session||shareTask.current)return;
    setShareBusy(true);setShareNotice('');
    const task=connectShare(session,true);shareTask.current=task;
    try{await task;setShareNotice('Share Extension connected. Select text in another app and choose WordTap.');}
    catch(e){setShareNotice(errorMessage(e));}finally{shareTask.current=null;setShareBusy(false);}
  }
  async function logout(){
    try{await shareTask.current?.catch(()=>{});await disconnectShare();const{error}=await client.auth.signOut({scope:'local'});if(error)throw error;setWeb(null);setSelection(null);setTab('Home');setShareNotice('');}
    catch(e){setError(errorMessage(e));}
  }
  return <SafeAreaView style={{flex:1,backgroundColor:colors.bg}} edges={['top','left','right','bottom']}>
    <StatusBar style={colors.dark?'light':'dark'}/>
    {!ready?<View style={{flex:1,justifyContent:'center',alignItems:'center',gap:16}}><Brand colors={colors}/><ActivityIndicator color={yellow}/></View>:
    login&&!session?<Login colors={colors} dismiss={()=>{setLogin(false);if(pendingSelection.current){setSelection(pendingSelection.current);pendingSelection.current=null;}}}/>:
    <>
      <View style={{paddingHorizontal:18,paddingVertical:13,flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderBottomWidth:1,borderColor:colors.border}}>
        <Brand colors={colors}/>
        {!session&&<Pressable onPress={signIn}><Txt color={colors.text} weight="700">Sign in</Txt></Pressable>}
        {session&&<Pressable onPress={()=>setTab('Settings')} accessibilityLabel="Account"><View style={{width:35,height:35,borderRadius:18,backgroundColor:colors.soft,alignItems:'center',justifyContent:'center'}}><Txt color={colors.text} weight="800">{session.user.email?.[0]?.toUpperCase()||'W'}</Txt></View></Pressable>}
      </View>
      {!!error&&<View style={{paddingHorizontal:18,paddingTop:8}}><Txt color={colors.error}>{error}</Txt></View>}
      <View style={{flex:1}}>
        {tab==='Home'&&<Home key={session?.user.id||'guest'} colors={colors} session={session} version={version} openWeb={openWeb} openPractice={()=>setTab('Practice')} openWords={()=>setTab('Words')} openTranslate={()=>setTab('Translate')} signIn={signIn}/>}
        {tab==='Translate'&&<Translator colors={colors} settings={settings} signedIn={!!session} onSave={save}/>}
        {tab==='Words'&&<Words key={session?.user.id||'guest'} colors={colors} session={session} version={version} signIn={signIn} openWeb={openWeb}/>}
        {tab==='Practice'&&<ScrollView contentContainerStyle={styles.page}>
          <Txt color={colors.text} weight="800" size={28}>Practice</Txt>
          <Card colors={colors}><Txt color={colors.text} size={22} weight="800">Hard practice</Txt><Txt color={colors.muted}>Understand → Real video context → Create → Spaced review. Continue where you left off.</Txt><Button colors={colors} label="Start hard practice" onPress={()=>openWeb('/practice?mode=learn')}/></Card>
          <Card colors={colors}><Txt color={colors.text} size={22} weight="800">Easy practice</Txt><Txt color={colors.muted}>Quickly refresh your saved words.</Txt><Button colors={colors} label="Start easy practice" onPress={()=>openWeb('/practice?easy=1')} quiet/></Card>
          <Card colors={colors}><Txt color={colors.text} size={20} weight="800">Review & history</Txt><Button colors={colors} label="Review due words" onPress={()=>openWeb('/review')} quiet/><Button colors={colors} label="Learning history" onPress={()=>openWeb('/history')} quiet/></Card>
        </ScrollView>}
        {tab==='Settings'&&<ScrollView contentContainerStyle={styles.page}>
          <Txt color={colors.text} weight="800" size={28}>Settings</Txt>
          <Card colors={colors}><Txt color={colors.text} size={18} weight="800">Account</Txt><Txt color={colors.muted}>{session?.user.email||'Guest mode'}</Txt><Button colors={colors} label={session?'Sign out':'Sign in'} onPress={session?()=>void logout():signIn} quiet/></Card>
          <Card colors={colors}><Txt color={colors.text} size={18} weight="800">Appearance</Txt><View style={{flexDirection:'row',gap:8}}>{(['system','light','dark'] as const).map(t=><Pressable key={t} onPress={()=>void patch({theme:t})} style={{padding:12,borderRadius:12,backgroundColor:t===settings.theme?yellow:colors.soft}}><Txt color={t===settings.theme?'#1a1400':colors.text}>{t}</Txt></Pressable>)}</View></Card>
          <Card colors={colors}><Txt color={colors.text} size={18} weight="800">Translation language</Txt><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{LANGUAGES.filter(l=>l[0]!=='auto').map(([code,label])=><Pressable key={code} onPress={()=>void patch({targetLang:code})} style={{padding:10,borderRadius:10,backgroundColor:code===settings.targetLang?yellow:colors.soft}}><Txt color={code===settings.targetLang?'#1a1400':colors.text} size={13}>{label}</Txt></Pressable>)}</View><Txt color={colors.muted} size={13}>Dictionary provider</Txt><View style={{flexDirection:'row',gap:8}}>{(['wordtap','google','udictionary']as const).map(p=><Pressable key={p} onPress={()=>void patch({translationProvider:p})} style={{padding:10,borderRadius:10,backgroundColor:p===settings.translationProvider?yellow:colors.soft}}><Txt color={p===settings.translationProvider?'#1a1400':colors.text}>{p==='wordtap'?'WordTap':p==='google'?'Google':'U-Dictionary'}</Txt></Pressable>)}</View></Card>
          <Card colors={colors}><Txt color={colors.text} weight="800" size={18}>Translate from other apps</Txt>
            <Txt color={colors.muted}>{Platform.OS==='android'?'Select a word → menu → Translate with WordTap. If the option is not visible, try Share.':IOS_SHARE_ENABLED?'Select text → Share → WordTap. Connect your account below to save directly in the share sheet.':'Free test build: create a Translate with WordTap shortcut (see the GitHub setup guide), then select text → Share → shortcut to open the translator.'}</Txt>
            {Platform.OS==='ios'&&IOS_SHARE_ENABLED&&<Button colors={colors} label="Connect Share Extension" onPress={session?()=>void enableShare():signIn} busy={shareBusy}/>}
            {!!shareNotice&&<Txt color={colors.muted}>{shareNotice}</Txt>}
          </Card>
          <Card colors={colors}><Txt color={colors.text} weight="800" size={18}>More settings</Txt><Button colors={colors} label="Learning goals & account settings" onPress={()=>openWeb('/settings')} quiet/><Button colors={colors} label="Privacy policy" onPress={()=>void Linking.openURL(SITE+'/privacy')} quiet/></Card>
        </ScrollView>}
      </View>
      <View style={{flexDirection:'row',borderTopWidth:1,borderColor:colors.border,backgroundColor:colors.card,paddingVertical:8,paddingHorizontal:4}}>
        {tabs.map(t=><Pressable key={t.name} accessibilityRole="tab" accessibilityState={{selected:tab===t.name}} onPress={()=>setTab(t.name)} style={{flex:1,alignItems:'center',gap:3}}>
          <View style={{backgroundColor:tab===t.name?yellow:'transparent',paddingHorizontal:15,paddingVertical:5,borderRadius:12}}><Txt color={tab===t.name?'#1a1400':colors.muted} weight="700" size={19}>{t.icon}</Txt></View><Txt color={tab===t.name?colors.text:colors.muted} size={11} weight={tab===t.name?'700':'400'}>{t.name}</Txt>
        </Pressable>)}
      </View>
    </>}
    <Modal visible={!!selection} animationType="slide" onRequestClose={closeSelection}>
      <SafeAreaView style={{flex:1,backgroundColor:colors.bg}}>
        {selection&&<><Translator key={selection.id} colors={colors} settings={settings} initialText={selection.text} sourceLabel="Selected text" signedIn={!!session} onClose={closeSelection} onSave={(r,m,c)=>save(r,m,c,Platform.OS==='ios'?'iOS text shortcut':'Android text selection')}/>
        {!session&&<View style={{padding:18}}><Button colors={colors} label="Sign in to save" onPress={()=>{pendingSelection.current=selection;setSelection(null);signIn();}}/></View>}</>}
      </SafeAreaView>
    </Modal>
    <Modal visible={!!web&&!!session} animationType="slide" onRequestClose={()=>{setWeb(null);setVersion(v=>v+1);}}>
      <SafeAreaView style={{flex:1,backgroundColor:colors.bg}}>{web&&session&&<WebLearning key={session.user.id+':'+web} session={session} path={web} colors={colors} onClose={()=>{setWeb(null);setVersion(v=>v+1);}}/>}</SafeAreaView>
    </Modal>
  </SafeAreaView>;
}
export default function App(){return <SafeAreaProvider><Main/></SafeAreaProvider>;}
