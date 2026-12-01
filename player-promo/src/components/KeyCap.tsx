import React from 'react';
import { BRAND, readexProFont, arabicTextStyle } from '../theme';

interface KeyCapProps {
  keyLabel: string;
  arabicTitle: string;
  subtitle: string;
  pressed?: boolean;
  highlight?: boolean;
  compact?: boolean;
}

export const KeyCap: React.FC<KeyCapProps> = ({
  keyLabel,
  arabicTitle,
  subtitle,
  pressed = false,
  highlight = false,
  compact = false,
}) => {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: compact ? 10 : 14,
        padding: compact ? '16px 20px' : '22px 28px',
        borderRadius: 20,
        background: highlight
          ? 'rgba(250, 204, 59, 0.1)'
          : 'rgba(20, 23, 49, 0.85)',
        border: `1.5px solid ${highlight ? BRAND.gold : BRAND.lineStrong}`,
        boxShadow: highlight
          ? '0 14px 36px rgba(250, 204, 59, 0.16)'
          : '0 14px 36px rgba(0, 0, 0, 0.45)',
        minWidth: compact ? 150 : 210,
      }}
    >
      <div
        style={{
          minWidth: compact ? 64 : 80,
          height: compact ? 58 : 72,
          padding: '0 18px',
          borderRadius: 14,
          background: pressed
            ? BRAND.gold
            : `linear-gradient(180deg, ${BRAND.elevated} 0%, ${BRAND.surface} 100%)`,
          color: pressed ? '#1a1400' : BRAND.ink,
          border: `1.5px solid ${pressed ? BRAND.goldHover : 'rgba(255,255,255,0.22)'}`,
          boxShadow: pressed
            ? '0 2px 0 #b88f12, 0 0 24px rgba(250,204,59,0.5)'
            : '0 6px 0 #070916, 0 10px 20px rgba(0,0,0,0.5)',
          transform: pressed ? 'translateY(4px)' : 'translateY(0)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: readexProFont,
          fontSize: compact ? 24 : 30,
          fontWeight: 700,
        }}
      >
        {keyLabel}
      </div>
      <div
        style={{
          ...arabicTextStyle,
          fontSize: compact ? 19 : 23,
          fontWeight: 700,
          color: highlight ? BRAND.gold : BRAND.ink,
          textAlign: 'center',
        }}
      >
        {arabicTitle}
      </div>
      <div
        style={{
          ...arabicTextStyle,
          fontSize: compact ? 14 : 16,
          fontWeight: 400,
          color: BRAND.muted,
          textAlign: 'center',
        }}
      >
        {subtitle}
      </div>
    </div>
  );
};
