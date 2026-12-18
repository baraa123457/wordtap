import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useColorScheme, type TextProps } from 'react-native';
import type { Settings } from './api';

export const yellow = '#facc3b';
export function useColors(theme: Settings['theme'] = 'system') {
  const scheme = useColorScheme();
  const dark = theme === 'dark' || (theme === 'system' && scheme === 'dark');
  return dark ? {
    dark, bg: '#0b0d1e', card: '#141731', text: '#eef1ff', muted: '#959cc2', border: '#292e55', soft: '#1b1f42', ok: '#86efac', error: '#fca5a5'
  } : {
    dark, bg: '#f2f4fa', card: '#fff', text: '#12152e', muted: '#5e658a', border: '#e1e4ee', soft: '#f8f9fe', ok: '#166534', error: '#991b1b'
  };
}
export type Colors = ReturnType<typeof useColors>;
export function Txt({ color, size = 15, weight = '400', style, ...props }: TextProps & {color: string; size?: number; weight?: '400'|'500'|'600'|'700'|'800'}) {
  return <Text allowFontScaling={false} {...props} style={[{ color, fontSize: size, fontWeight: weight }, style]}/>;
}
export function Button({ label, onPress, colors, quiet, disabled, busy }: {
  label: string; onPress: ()=>void; colors: Colors; quiet?: boolean; disabled?: boolean; busy?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
    onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [styles.button,
      { backgroundColor: quiet ? colors.card : yellow, borderColor: quiet ? colors.border : yellow,
        opacity: disabled || busy ? 0.55 : pressed ? 0.82 : 1 }]}>
    {busy ? <ActivityIndicator color={quiet ? colors.text : '#1a1400'}/> :
      <Txt color={quiet ? colors.text : '#1a1400'} weight="700" size={14}>{label}</Txt>}
  </Pressable>;
}
export function Card({ colors, children }: { colors: Colors; children: React.ReactNode }) {
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>{children}</View>;
}
export function Brand({ colors }: { colors: Colors }) {
  return <View style={{ flexDirection:'row', alignItems:'center', gap:10 }}>
    <View style={{ backgroundColor:yellow, width:36, height:36, borderRadius:12, alignItems:'center', justifyContent:'center' }}>
      <View style={{width:22,height:5,borderRadius:3,backgroundColor:"#12172A",marginBottom:4}}/><View style={{width:15,height:5,borderRadius:3,backgroundColor:"#12172A"}}/>
    </View>
    <Txt color={colors.text} weight="800" size={23}>Word<Txt color={colors.text} weight="800" size={23}>Tap</Txt></Txt>
  </View>;
}
export const styles = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 15, borderWidth: 1, alignItems:'center', justifyContent:'center', paddingHorizontal:14, paddingVertical:12 },
  card: { borderWidth:1, borderRadius:22, padding:18, gap:13 },
  field: { borderRadius:14, borderWidth:1, fontSize:16, paddingHorizontal:14, paddingVertical:12, minHeight:49 },
  heading: { gap:5, marginBottom:14 },
  row: { flexDirection:'row', gap:10, alignItems:'center' },
  page: { padding:18, gap:16, paddingBottom:32 },
});
