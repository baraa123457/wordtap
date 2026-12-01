import { loadFont } from '@remotion/google-fonts/ReadexPro';

export const { fontFamily: readexProFont } = loadFont('normal', {
  weights: ['300', '400', '500', '600', '700'],
  subsets: ['arabic', 'latin'],
});

export const BRAND = {
  bg: '#0b0d1e',
  surface: '#141731',
  elevated: '#1b1f42',
  ink: '#eef1ff',
  muted: '#959cc2',
  textDim: '#6c739c',
  gold: '#facc3b',
  goldHover: '#ffd23f',
  goldGlow: 'rgba(250, 204, 59, 0.35)',
  black: '#000000',
  line: 'rgba(230, 235, 255, 0.1)',
  lineStrong: 'rgba(230, 235, 255, 0.18)',
  green: '#4ade80',
  greenBg: 'rgba(34, 197, 94, 0.16)',
  greenBorder: 'rgba(34, 197, 94, 0.38)',
};

export const arabicTextStyle: React.CSSProperties = {
  fontFamily: readexProFont,
  direction: 'rtl',
  unicodeBidi: 'plaintext',
  letterSpacing: 0,
};

export const ltrInlineStyle: React.CSSProperties = {
  direction: 'ltr',
  unicodeBidi: 'isolate',
  display: 'inline-block',
};
