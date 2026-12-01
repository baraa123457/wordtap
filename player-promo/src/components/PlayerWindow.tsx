import React from 'react';
import { Img, staticFile, useCurrentFrame } from 'remotion';
import { BRAND, readexProFont, arabicTextStyle } from '../theme';

export interface WordPopoverProps {
  visible: boolean;
  word: string;
  pos: string;
  arabicMeaning: string;
  contextBefore: string;
  contextHighlight: string;
  contextAfter: string;
  saved: boolean;
  audioActive?: boolean;
  saveBtnPressed?: boolean;
  scale?: number;
}

export interface PlayerWindowProps {
  width: number;
  height: number;
  subtitleWords: string[];
  hoveredWord?: string;
  selectedWord?: string;
  popover?: WordPopoverProps;
  savedCount: number;
  savedBadgePulse?: number; // 0..1
  subSyncMs?: number;
  subSyncHighlight?: boolean;
  toastText?: string;
  scrubberProgress?: number; // 0..1
  currentTimeText?: string;
  totalTimeText?: string;
  isPlaying?: boolean;
  replayBtnActive?: boolean;
  accountEmail?: string;
}

export const PlayerWindow: React.FC<PlayerWindowProps> = ({
  width,
  height,
  subtitleWords,
  hoveredWord,
  selectedWord,
  popover,
  savedCount,
  savedBadgePulse = 0,
  subSyncMs = 0,
  subSyncHighlight = false,
  toastText,
  scrubberProgress = 0.28,
  currentTimeText = '00:07',
  totalTimeText = '00:24',
  isPlaying = true,
  replayBtnActive = false,
  accountEmail = 'demo@wordtap.app',
}) => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame * 0.03) * 14;
  const starShift = (frame * 0.4) % 120;

  return (
    <div
      style={{
        width,
        height,
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: BRAND.bg,
        border: `1.5px solid ${BRAND.lineStrong}`,
        boxShadow:
          '0 32px 90px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.06)',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: readexProFont,
        direction: 'ltr',
        position: 'relative',
      }}
    >
      {/* Native Window Titlebar */}
      <div
        style={{
          height: 32,
          backgroundColor: '#0e1126',
          borderBottom: `1px solid ${BRAND.line}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 14px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Img
            src={staticFile('icon.png')}
            style={{ width: 16, height: 16, borderRadius: 4 }}
          />
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: BRAND.ink,
              letterSpacing: 0.2,
            }}
          >
            WordTap Player
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'rgba(255,255,255,0.18)' }} />
          <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'rgba(255,255,255,0.18)' }} />
          <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'rgba(248,113,113,0.75)' }} />
        </div>
      </div>

      {/* Top VLC-style Midnight Purple Menu Bar (#top-vlc-menu) */}
      <div
        style={{
          height: 44,
          backgroundColor: BRAND.surface,
          borderBottom: `1px solid ${BRAND.line}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 14px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <svg width="20" height="20" viewBox="0 0 32 32" fill="none">
              <circle cx="16" cy="16" r="14.5" fill="#12172A" />
              <rect x="6.8" y="12.4" width="18.4" height="3.1" rx="1.55" fill="#FFFFFF" />
              <rect x="9.7" y="17.5" width="12.6" height="3.1" rx="1.55" fill="#E8AE08" />
            </svg>
            <span style={{ fontSize: 13, fontWeight: 700, color: BRAND.ink }}>
              WordTap
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {['Media', 'Playback', 'Audio', 'Video', 'Subtitle', 'Tools', 'View', 'Help'].map(
              (item) => (
                <span
                  key={item}
                  style={{
                    fontSize: 12,
                    color: BRAND.muted,
                    fontWeight: 500,
                    padding: '4px 6px',
                    borderRadius: 6,
                  }}
                >
                  {item}
                </span>
              )
            )}
          </div>
        </div>

        {/* Right Badges */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Sub Sync Adjuster */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px',
              borderRadius: 999,
              backgroundColor: subSyncHighlight
                ? 'rgba(250, 204, 59, 0.18)'
                : 'rgba(255, 255, 255, 0.05)',
              border: `1px solid ${subSyncHighlight ? BRAND.gold : BRAND.line}`,
              fontSize: 11.5,
              color: subSyncHighlight ? BRAND.gold : BRAND.ink,
              fontWeight: 600,
            }}
          >
            <span style={{ color: BRAND.muted }}>Sub Sync:</span>
            <span>−</span>
            <span style={{ color: subSyncMs !== 0 ? BRAND.gold : BRAND.ink }}>
              {subSyncMs > 0 ? `+${subSyncMs}ms` : `${subSyncMs}ms`}
            </span>
            <span>+</span>
          </div>

          {/* Saved Words Counter */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              padding: '4px 11px',
              borderRadius: 999,
              backgroundColor:
                savedBadgePulse > 0
                  ? `rgba(250, 204, 59, ${0.18 + savedBadgePulse * 0.25})`
                  : 'rgba(255, 255, 255, 0.05)',
              border: `1px solid ${
                savedBadgePulse > 0 ? BRAND.gold : BRAND.line
              }`,
              fontSize: 11.5,
              fontWeight: 700,
              color: savedBadgePulse > 0 ? BRAND.gold : BRAND.ink,
              transform: `scale(${1 + savedBadgePulse * 0.12})`,
            }}
          >
            <span>{savedCount} Words</span>
          </div>

          {/* Demo Account Badge */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px',
              borderRadius: 999,
              backgroundColor: 'rgba(255, 255, 255, 0.05)',
              border: `1px solid ${BRAND.line}`,
              fontSize: 11.5,
              color: BRAND.ink,
              fontWeight: 500,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                backgroundColor: BRAND.green,
                boxShadow: `0 0 8px ${BRAND.green}`,
              }}
            />
            <span>{accountEmail}</span>
          </div>
        </div>
      </div>

      {/* Pure Black Video Canvas (#000000) */}
      <div
        style={{
          flex: 1,
          backgroundColor: BRAND.black,
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Original Non-Copyrighted Atmospheric Cinema Frame */}
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 1280 680"
          preserveAspectRatio="xMidYMid slice"
          style={{ position: 'absolute', inset: 0 }}
        >
          <defs>
            <radialGradient id="planetGlow" cx="50%" cy="42%" r="55%">
              <stop offset="0%" stopColor="#283578" stopOpacity="0.85" />
              <stop offset="50%" stopColor="#11173a" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#000000" stopOpacity="1" />
            </radialGradient>
            <linearGradient id="horizonRim" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#1b1f42" stopOpacity="0" />
              <stop offset="50%" stopColor="#facc3b" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#1b1f42" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="1280" height="680" fill="url(#planetGlow)" />
          {/* Subtle stars */}
          <g opacity="0.55" transform={`translate(${-starShift * 0.2}, 0)`}>
            <circle cx="180" cy="110" r="1.5" fill="#eef1ff" />
            <circle cx="340" cy="170" r="1.2" fill="#959cc2" />
            <circle cx="520" cy="85" r="1.8" fill="#facc3b" />
            <circle cx="760" cy="140" r="1.3" fill="#eef1ff" />
            <circle cx="980" cy="95" r="1.6" fill="#eef1ff" />
            <circle cx="1140" cy="180" r="1.2" fill="#959cc2" />
            <circle cx="260" cy="240" r="1" fill="#eef1ff" />
            <circle cx="890" cy="220" r="1.4" fill="#facc3b" />
          </g>
          {/* Glowing planet / horizon arc */}
          <ellipse
            cx={640 + drift}
            cy="760"
            rx="780"
            ry="320"
            fill="#070a18"
            stroke="url(#horizonRim)"
            strokeWidth="3"
          />
          {/* Silhouette hills */}
          <path
            d={`M0 540 Q ${320 + drift * 0.4} 465 640 520 T 1280 500 L 1280 680 L 0 680 Z`}
            fill="#050711"
            opacity="0.92"
          />
          {/* Subtle cinema letterbox vignette */}
          <rect width="1280" height="58" fill="#000000" opacity="0.65" />
          <rect y="622" width="1280" height="58" fill="#000000" opacity="0.65" />
        </svg>

        {/* OSD Toast */}
        {toastText && (
          <div
            style={{
              position: 'absolute',
              top: 26,
              right: 28,
              padding: '8px 16px',
              borderRadius: 10,
              backgroundColor: 'rgba(11, 13, 30, 0.88)',
              border: `1px solid ${BRAND.gold}`,
              color: BRAND.gold,
              fontSize: 16,
              fontWeight: 700,
              boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
              zIndex: 70,
            }}
          >
            {toastText}
          </div>
        )}

        {/* WordTap Dictionary Popover Card (#word-popover) */}
        {popover && popover.visible && (
          <div
            style={{
              position: 'absolute',
              bottom: 108,
              left: '50%',
              transform: `translateX(-50%) scale(${popover.scale ?? 1})`,
              width: 348,
              backgroundColor: 'rgba(20, 23, 49, 0.96)',
              border: `1px solid ${BRAND.lineStrong}`,
              borderRadius: 18,
              padding: '16px 18px',
              boxShadow:
                '0 22px 54px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(255, 255, 255, 0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: 11,
              zIndex: 60,
            }}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    fontSize: 20,
                    fontWeight: 700,
                    color: '#FFFFFF',
                  }}
                >
                  {popover.word}
                </span>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    color: BRAND.muted,
                    padding: '3px 8px',
                    borderRadius: 999,
                    border: `1px solid ${BRAND.line}`,
                  }}
                >
                  {popover.pos}
                </span>
              </div>

              {/* Audio Pronunciation Button */}
              <div
                style={{
                  backgroundColor: popover.audioActive
                    ? BRAND.gold
                    : 'rgba(250, 204, 59, 0.14)',
                  border: `1px solid ${
                    popover.audioActive ? BRAND.gold : 'rgba(250, 204, 59, 0.35)'
                  }`,
                  color: popover.audioActive ? '#1a1400' : BRAND.gold,
                  minWidth: 54,
                  height: 32,
                  borderRadius: 999,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  padding: '0 10px',
                  boxShadow: popover.audioActive
                    ? '0 0 20px rgba(250, 204, 59, 0.55)'
                    : 'none',
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
                <span style={{ fontSize: 11, fontWeight: 700 }}>2×</span>
              </div>
            </div>

            {/* Arabic Translation Box */}
            <div
              style={{
                backgroundColor: 'rgba(10, 12, 27, 0.75)',
                border: `1px solid ${BRAND.line}`,
                borderRight: `3px solid ${BRAND.gold}`,
                borderRadius: 12,
                padding: '10px 14px',
                ...arabicTextStyle,
                textAlign: 'right',
              }}
            >
              <span
                style={{
                  fontSize: 20,
                  fontWeight: 700,
                  color: BRAND.gold,
                }}
              >
                {popover.arabicMeaning}
              </span>
            </div>

            {/* Context Sentence */}
            <div
              style={{
                fontSize: 12.5,
                color: BRAND.muted,
                lineHeight: 1.45,
                fontStyle: 'italic',
                borderLeft: '2px solid rgba(250, 204, 59, 0.45)',
                paddingLeft: 10,
              }}
            >
              {popover.contextBefore}
              <strong
                style={{
                  color: BRAND.gold,
                  fontWeight: 700,
                  fontStyle: 'normal',
                }}
              >
                {popover.contextHighlight}
              </strong>
              {popover.contextAfter}
            </div>

            {/* Save Button */}
            <div
              style={{
                backgroundColor: popover.saved ? BRAND.greenBg : BRAND.gold,
                color: popover.saved ? BRAND.green : '#1a1400',
                border: `1px solid ${
                  popover.saved ? BRAND.greenBorder : '#e6b823'
                }`,
                borderRadius: 12,
                fontSize: 13.5,
                fontWeight: 700,
                padding: '9px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                transform: popover.saveBtnPressed ? 'scale(0.96)' : 'scale(1)',
                boxShadow: popover.saved
                  ? 'none'
                  : '0 4px 12px rgba(250, 204, 59, 0.28)',
              }}
            >
              {popover.saved ? (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
              )}
              <span>
                {popover.saved ? 'Saved to WordTap' : 'Save to WordTap'}
              </span>
            </div>

            {/* Footer */}
            <div
              style={{
                fontSize: 11,
                color: BRAND.textDim,
                textAlign: 'center',
                borderTop: `1px solid ${BRAND.line}`,
                paddingTop: 6,
              }}
            >
              Press <strong>Space</strong> to pronounce • <strong>Esc</strong> to close
            </div>
          </div>
        )}

        {/* Interactive Subtitle Container (#subtitle-container) */}
        <div
          style={{
            position: 'absolute',
            bottom: 30,
            left: '5%',
            right: '5%',
            display: 'flex',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: 6,
            zIndex: 35,
          }}
        >
          {subtitleWords.map((word, idx) => {
            const clean = word.replace(/[^a-zA-Z]/g, '').toLowerCase();
            const isHovered = hoveredWord && clean === hoveredWord.toLowerCase();
            const isSelected = selectedWord && clean === selectedWord.toLowerCase();
            const active = isHovered || isSelected;
            return (
              <span
                key={`${word}-${idx}`}
                style={{
                  color: active ? BRAND.gold : '#FFFFFF',
                  fontSize: 27,
                  fontWeight: 700,
                  padding: '2px 5px',
                  borderBottom: `2.5px solid ${active ? BRAND.gold : 'transparent'}`,
                  backgroundColor: active
                    ? 'rgba(250, 204, 59, 0.2)'
                    : 'rgba(0, 0, 0, 0.45)',
                  borderRadius: 5,
                  textShadow:
                    '2px 2px 3px #000, -2px -2px 3px #000, 0 3px 8px rgba(0,0,0,0.95)',
                  boxShadow: active
                    ? '0 0 18px rgba(250, 204, 59, 0.32)'
                    : 'none',
                }}
              >
                {word}
              </span>
            );
          })}
        </div>
      </div>

      {/* Bottom VLC Media Controls Bar (#vlc-bottom-bar) */}
      <div
        style={{
          backgroundColor: BRAND.surface,
          borderTop: `1px solid ${BRAND.line}`,
          padding: '8px 16px 10px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          flexShrink: 0,
        }}
      >
        {/* Scrubber */}
        <div
          style={{
            height: 6,
            backgroundColor: 'rgba(255, 255, 255, 0.14)',
            borderRadius: 999,
            position: 'relative',
          }}
        >
          <div
            style={{
              width: `${scrubberProgress * 100}%`,
              height: '100%',
              backgroundColor: BRAND.gold,
              borderRadius: 999,
              position: 'relative',
            }}
          >
            <div
              style={{
                position: 'absolute',
                right: -6,
                top: -3,
                width: 12,
                height: 12,
                borderRadius: '50%',
                backgroundColor: BRAND.gold,
                boxShadow: '0 0 10px rgba(250, 204, 59, 0.8)',
              }}
            />
          </div>
        </div>

        {/* Controls Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {/* Play/Pause */}
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                backgroundColor: 'rgba(255,255,255,0.06)',
                border: `1px solid ${BRAND.line}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: BRAND.ink,
              }}
            >
              {isPlaying ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16" />
                  <rect x="14" y="4" width="4" height="16" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <polygon points="6.5 4.5 18.5 12 6.5 19.5" />
                </svg>
              )}
            </div>

            {/* Replay Line (S) */}
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                backgroundColor: replayBtnActive
                  ? 'rgba(250, 204, 59, 0.22)'
                  : 'rgba(255,255,255,0.06)',
                border: `1px solid ${replayBtnActive ? BRAND.gold : BRAND.line}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: replayBtnActive ? BRAND.gold : BRAND.muted,
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M1 4v6h6M23 20v-6h-6" />
                <path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15" />
              </svg>
            </div>

            <span style={{ fontSize: 12, color: BRAND.muted, marginLeft: 4 }}>
              {currentTimeText} / {totalTimeText}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: BRAND.ink,
                padding: '3px 8px',
                borderRadius: 6,
                backgroundColor: 'rgba(255,255,255,0.06)',
              }}
            >
              1.0x
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: BRAND.gold,
                padding: '3px 8px',
                borderRadius: 6,
                border: `1px solid rgba(250,204,59,0.4)`,
                backgroundColor: 'rgba(250,204,59,0.12)',
              }}
            >
              CC
            </span>
            <span style={{ fontSize: 11.5, color: BRAND.muted }}>100%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
