import React from 'react';
import { BRAND } from '../theme';

interface PointerCursorProps {
  x: number;
  y: number;
  clickProgress?: number; // 0 = idle, 0..1 = clicking ripple
  opacity?: number;
}

export const PointerCursor: React.FC<PointerCursorProps> = ({
  x,
  y,
  clickProgress = 0,
  opacity = 1,
}) => {
  const scale = clickProgress > 0 && clickProgress < 0.4 ? 0.86 : 1;
  const rippleRadius = clickProgress > 0 ? 12 + clickProgress * 34 : 0;
  const rippleOpacity = clickProgress > 0 ? Math.max(0, 1 - clickProgress) * 0.75 : 0;

  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        pointerEvents: 'none',
        zIndex: 200,
        opacity,
        transform: `translate(-4px, -4px) scale(${scale})`,
        transformOrigin: 'top left',
      }}
    >
      {clickProgress > 0 && (
        <div
          style={{
            position: 'absolute',
            left: 4 - rippleRadius,
            top: 4 - rippleRadius,
            width: rippleRadius * 2,
            height: rippleRadius * 2,
            borderRadius: '50%',
            border: `2.5px solid ${BRAND.gold}`,
            backgroundColor: 'rgba(250, 204, 59, 0.18)',
            opacity: rippleOpacity,
          }}
        />
      )}
      <svg
        width="34"
        height="34"
        viewBox="0 0 28 28"
        fill="none"
        style={{
          filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.65))',
        }}
      >
        <path
          d="M5.5 3.5L22.5 14.2L14.3 15.8L10.4 23.5L5.5 3.5Z"
          fill="#FFFFFF"
          stroke="#0b0d1e"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
