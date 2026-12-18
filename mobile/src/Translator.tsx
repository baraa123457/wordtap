import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import * as Speech from 'expo-speech';
import { errorMessage, translate, type Settings } from './api';
import { LANGUAGES, languageName, type Translation } from './core';
import { Button, Card, Txt, styles, yellow, type Colors } from './ui';

export default function Translator({ colors, settings, initialText = '', onSave, onClose, sourceLabel = 'Translator', signedIn }: {
  colors: Colors; settings: Settings; initialText?: string; onSave: (r: Translation, meaning: string, context: string)=>Promise<void>;
  onClose?: ()=>void; sourceLabel?: string; signedIn: boolean;
}) {
  const [text, setText] = useState(initialText);
  const [src, setSrc] = useState('auto');
  const [target, setTarget] = useState(settings.targetLang || 'ar');
  const [context, setContext] = useState('');
  const [result, setResult] = useState<Translation | null>(null);
  const [meaning, setMeaning] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [more, setMore] = useState(false);
  const [langMenu, setLangMenu] = useState<'src'|'target'|null>(null);
  const active = useRef<AbortController | null>(null);
  const saveLock = useRef(false);

  async function lookup(value = text, from = src, to = target, selectedContext = context) {
    if (saveLock.current) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true); setError(''); setStatus(''); setResult(null); setMore(false);
    const timeout = setTimeout(() => controller.abort(), settings.translationProvider === "wordtap" ? 40000 : 20000);
    try {
      const actualTarget = (from === 'ar' || (from === 'auto' && /^[\s\u0600-\u06FF]+$/.test(value))) && to === 'ar' ? 'en' : to;
      const translated = await translate(value, from, actualTarget, settings.translationProvider, controller.signal, selectedContext);
      if (active.current !== controller) return;
      setResult(translated); setMeaning(translated.translation);
    } catch (e) {
      if (active.current === controller) setError(controller.signal.aborted ? 'Translation timed out. Try again.' : errorMessage(e));
    } finally { clearTimeout(timeout); if (active.current === controller) { active.current = null; setLoading(false); } }
  }
  useEffect(() => {
    if (initialText) { setText(initialText); void lookup(initialText); }
    return () => { const request = active.current; active.current = null; request?.abort(); Speech.stop(); };
    // Initial selection arrives once per mounted capture screen.
  }, [initialText]);
  function invalidate() {
    const request = active.current; active.current = null; request?.abort();
    setLoading(false); setResult(null); setStatus(''); setError('');
  }
  async function save() {
    if (!result || saveLock.current || status === 'Saved to your WordTap account') return;
    if (!signedIn) { setError('Sign in to WordTap to save this selection.'); return; }
    saveLock.current = true; setSaving(true); setError(''); setStatus('');
    try {
      await onSave(result, meaning, context);
      setStatus('Saved to your WordTap account');
    } catch (e) { setError(errorMessage(e)); }
    finally { saveLock.current = false; setSaving(false); }
  }
  function speak(value: string, lang: string) {
    Speech.stop();
    Speech.speak(value, { language: lang === 'auto' ? 'en' : lang, rate: 0.92, onError: () => setError('Pronunciation unavailable on this device.') });
  }
  const inputStyle = [styles.field, { color: colors.text, backgroundColor: colors.soft, borderColor: colors.border }];
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}>
      <View style={{flex:1}}>
        <Txt color={colors.text} size={25} weight="800">Translate</Txt>
        <Txt color={colors.muted} size={13}>{sourceLabel === 'Translator' ? 'Look up a word or sentence' : sourceLabel}</Txt>
      </View>
      {onClose && <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close translation"><Txt color={colors.muted} weight="700" size={17}>Done</Txt></Pressable>}
    </View>
    <Card colors={colors}>
      <View style={{...styles.row, justifyContent:'space-between'}}>
        <Pressable onPress={()=>setLangMenu(langMenu==='src'?null:'src')} disabled={saving}><Txt color={colors.text} weight="700">{languageName(src)} ▾</Txt></Pressable>
        <Pressable accessibilityLabel="Swap languages" onPress={()=>{if(saving)return;const next=src==='auto'?'en':src;setSrc(target);setTarget(next);invalidate();}}><Txt color={colors.muted} size={20}>⇄</Txt></Pressable>
        <Pressable onPress={()=>setLangMenu(langMenu==='target'?null:'target')} disabled={saving}><Txt color={colors.text} weight="700">{languageName(target)} ▾</Txt></Pressable>
      </View>
      {langMenu && <View style={{ flexDirection:'row', flexWrap:'wrap', gap:8 }}>
        {LANGUAGES.filter(l=>langMenu==='src'||l[0]!=='auto').map(([code,label])=><Pressable key={code} disabled={saving} onPress={()=>{if(langMenu==='src')setSrc(code);else setTarget(code);setLangMenu(null);invalidate();}}
          style={{padding:10,borderRadius:12,backgroundColor:(langMenu==='src'?src:target)===code?yellow:colors.soft}}>
          <Txt color={(langMenu==='src'?src:target)===code?'#1a1400':colors.text} size={13}>{label}</Txt>
        </Pressable>)}
      </View>}
      <TextInput allowFontScaling={false} style={[inputStyle,{minHeight:108,textAlignVertical:'top'}]} value={text} onChangeText={v=>{setText(v);invalidate();}} multiline editable={!saving} maxLength={2000}
        placeholder="Enter text" placeholderTextColor={colors.muted} accessibilityLabel="Text to translate"/>
      <TextInput allowFontScaling={false} style={inputStyle} value={context} onChangeText={setContext} editable={!saving} maxLength={600}
        placeholder="Context sentence (optional)" placeholderTextColor={colors.muted} accessibilityLabel="Context sentence"/>
      <Button colors={colors} label="Translate" onPress={()=>void lookup()} busy={loading} disabled={!text.trim()||saving}/>
    </Card>
    {loading && <ActivityIndicator color={yellow}/>}
    {!!error && <Txt color={colors.error} size={14} accessibilityRole="alert">{error}</Txt>}
    {result && <Card colors={colors}>
      <View style={{...styles.row,justifyContent:'space-between'}}>
        <View style={{flex:1,gap:5}}>
          <Txt color={colors.text} size={22} weight="800">{result.text}</Txt>
          <Txt color={colors.muted} size={13}>{languageName(result.detectedSrcLang)} {result.sourcePronunciation || ''}</Txt>
          {!!result.partsOfSpeech?.length && <Txt color={colors.muted} size={13}>{result.partsOfSpeech.join(' · ')}</Txt>}
        </View>
        <Pressable onPress={()=>speak(result.text,result.detectedSrcLang)} accessibilityRole="button"><Txt color={colors.text} weight="700">Listen</Txt></Pressable>
      </View>
      <View style={{backgroundColor:colors.soft,borderRadius:15,padding:14,gap:8}}>
        <Txt color={colors.muted} size={12} weight="600">{languageName(result.target)}{result.provider ? ` · via ${result.provider === "wordtap" ? "WordTap" : result.provider === "udictionary" ? "U-Dictionary" : result.provider === "google" ? "Google" : result.provider}` : ""}</Txt>
        <TextInput allowFontScaling={false} style={{color:colors.text,fontSize:23,fontWeight:'700',textAlign:result.target==='ar'?'right':'left'}} multiline value={meaning}
          onChangeText={value=>{setMeaning(value);setStatus('');}} editable={!saving} accessibilityLabel="Translation to save"/>
        <Pressable onPress={()=>speak(meaning,result.target)} accessibilityRole="button"><Txt color={colors.muted} weight="600" size={13}>Listen to translation</Txt></Pressable>
      </View>
      {result.correction?.correctedText && <Pressable disabled={saving} onPress={()=>{const corrected=result.correction!.correctedText;setText(corrected);void lookup(corrected);}}><Txt color={colors.muted}>Try “{result.correction.correctedText}”</Txt></Pressable>}
      {result.definitions?.map((d,i)=><View key={i} style={{gap:6}}>
        <Txt color={colors.muted} weight="700" size={12}>{d.partOfSpeech}</Txt>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
          {d.meanings.slice(0,more?8:3).map((m,j)=><Pressable key={j} onPress={()=>{setMeaning(m);setStatus('');}} disabled={saving}
            style={{backgroundColor:m===meaning?yellow:colors.soft,paddingHorizontal:12,paddingVertical:8,borderRadius:10}}>
            <Txt color={m===meaning?'#1a1400':colors.text} size={14}>{m}</Txt>
          </Pressable>)}
        </View>
      </View>)}
      {result.sourceDefinitions?.slice(0,more?10:1).map((d,i)=><Txt key={'d'+i} color={colors.muted} size={14}>{d.text}</Txt>)}
      {result.examples?.slice(0,more?12:1).map((e,i)=><View key={'e'+i} style={{gap:4}}><Txt color={colors.text}>“{e.sentence}”</Txt>{!!e.source&&<Txt color={colors.muted} size={12}>{e.source}</Txt>}</View>)}
      {(!!result.examples?.length && result.examples.length>1 || !!result.sourceDefinitions?.length && result.sourceDefinitions.length>1 || !!result.definitions?.some(d=>d.meanings.length>3)) &&
        <Pressable onPress={()=>setMore(!more)}><Txt color={colors.muted} weight="700">{more?'Show less':'More meanings & examples'}</Txt></Pressable>}
      <Button colors={colors} label={status?'Saved ✓':'Save to WordTap'} onPress={()=>void save()} busy={saving} disabled={!!status||!meaning.trim()}/>
      {!!status && <Txt color={colors.ok} size={14} accessibilityRole="alert">{status}</Txt>}
      {!signedIn && <Txt color={colors.muted} size={13}>Sign in to synchronize saved vocabulary.</Txt>}
    </Card>}
  </ScrollView>;
}
