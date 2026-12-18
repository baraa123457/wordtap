import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { close, type InitialProps } from 'expo-share-extension';
import Translator from './src/Translator';
import { DEFAULT_SETTINGS, getSettings, saveTranslation, type Settings } from './src/api';
import { useColors, Txt } from './src/ui';
import { normalizeSelection } from './src/core';
import { shareClient } from './src/auth';

export default function ShareExtension(props: InitialProps) {
  const text = normalizeSelection(props.text);
  const [signedIn,setSignedIn]=useState(false);
  const [settings,setSettings]=useState<Settings>(DEFAULT_SETTINGS);
  const [ready,setReady]=useState(false);
  const colors=useColors(settings.theme);
  useEffect(()=>{
    let active=true;
    (async()=>{
      try {
        const client=shareClient();
        const {data,error}=await client.auth.getSession();
        if(error||!data.session)return;
        if(active)setSignedIn(true);
        const s=await getSettings(client).catch(()=>DEFAULT_SETTINGS);
        if(active)setSettings(s);
      } catch {} finally { if(active)setReady(true); }
    })();
    return ()=>{active=false;};
  },[]);
  return <View style={{flex:1,backgroundColor:colors.bg,borderTopLeftRadius:24,borderTopRightRadius:24,overflow:'hidden'}}>
    {!ready?<View style={{padding:24}}><Txt color={colors.muted}>Opening WordTap…</Txt></View> :
    !text?<View style={{padding:24,gap:14}}><Txt color={colors.text} weight="700">Select plain text up to 2,000 characters, then share it with WordTap.</Txt><Txt color={colors.muted} onPress={close}>Close</Txt></View> :
    <>{!signedIn&&<View style={{paddingHorizontal:18,paddingTop:12}}><Txt color={colors.muted} size={13}>To save, open WordTap, sign in, and connect Share Extension in Settings.</Txt></View>}
      <Translator colors={colors} settings={settings} initialText={text} sourceLabel="Shared text" signedIn={signedIn} onClose={close}
        onSave={async(result,meaning,context)=>{await saveTranslation(shareClient(),result,meaning,'iOS Share',context);}}/>
    </>}
  </View>;
}
