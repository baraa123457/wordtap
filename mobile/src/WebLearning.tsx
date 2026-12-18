import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import WebView from 'react-native-webview';
import type { Session } from '@supabase/supabase-js';
import { independentSession } from './auth';
import { SITE } from './config';
import { isTrustedWebUrl, safeWebPath } from './core';
import { Button, Txt, type Colors, yellow } from './ui';
import { errorMessage } from './api';

export default function WebLearning({ session, path, colors, onClose }: {
  session: Session; path: string; colors: Colors; onClose: ()=>void;
}) {
  const [uri,setUri] = useState<string>();
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  useEffect(()=>{
    let active=true;
    async function connect() {
      setError(''); setUri(undefined);
      try {
        const web = await independentSession(session.access_token);
        if (!active) return;
        if(web.user.id !== session.user.id) throw new Error('Account mismatch.');
        // Frag-only credentials are not sent as HTTP URL query parameters. This is a separate
        // ephemeral web session; never reuse the native or extension refresh token.
        const hash = new URLSearchParams({ access_token:web.access_token, refresh_token:web.refresh_token,
          token_type:'bearer',expires_in:String(web.expires_in),type:'magiclink' });
        setUri(SITE + '/auth/callback?next=' + encodeURIComponent(safeWebPath(path)) + '#' + hash.toString());
      } catch(e) { if(active)setError(errorMessage(e)); }
    }
    void connect();
    return ()=>{active=false;};
  },[session.user.id,path,attempt]);
  return <View style={{flex:1,backgroundColor:colors.bg}}>
    <View style={{padding:12,borderBottomWidth:1,borderColor:colors.border,flexDirection:'row',alignItems:'center',gap:12}}>
      <Button colors={colors} label="‹ Back" onPress={onClose} quiet/>
      <Txt color={colors.text} weight="700" size={17}>WordTap learning</Txt>
    </View>
    {error ? <View style={{padding:20,gap:12}}><Txt color={colors.error}>{error}</Txt><Button colors={colors} label="Retry" onPress={()=>setAttempt(a=>a+1)}/></View> :
      uri ? <WebView source={{uri}} incognito sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
        style={{backgroundColor:colors.bg}} originWhitelist={['https://*']}
        allowsInlineMediaPlayback allowsFullscreenVideo mediaPlaybackRequiresUserAction
        javaScriptEnabled domStorageEnabled setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={req=>{
          if(req.isTopFrame === false) return req.url.startsWith('https://') || req.url === 'about:blank';
          if(isTrustedWebUrl(req.url)) return true;
          // Open external links only when the user explicitly taps a link, never on a redirect.
          if(req.navigationType==='click' && req.url.startsWith('https://')) void Linking.openURL(req.url).catch(()=>undefined);
          return false;
        }}
        onError={()=>setError('Could not load learning. Check your connection.')}
      /> : <View style={{flex:1,justifyContent:'center',alignItems:'center',gap:15}}><ActivityIndicator size="large" color={yellow}/><Txt color={colors.muted}>Connecting your learning account…</Txt></View>}
  </View>;
}
