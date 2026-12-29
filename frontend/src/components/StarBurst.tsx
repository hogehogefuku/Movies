import type { CSSProperties } from 'react';
import type { UiAnimationLevel } from '../types/theme';

interface StarBurstProps {
  burstKey: number;
  animationLevel: UiAnimationLevel;
}

const SUBTLE_PARTICLES = [
  { tx: '-16px', ty: '-14px', size: 5, color: '#fbbf24' },
  { tx: '16px', ty: '-14px', size: 5, color: '#f59e0b' },
  { tx: '0px', ty: '-22px', size: 6, color: '#fde047' },
  { tx: '-18px', ty: '8px', size: 4, color: '#fbbf24' },
  { tx: '18px', ty: '8px', size: 4, color: '#f59e0b' },
  { tx: '0px', ty: '18px', size: 4, color: '#fde047' },
];

const RICH_PARTICLES = [
  ...SUBTLE_PARTICLES,
  { tx: '-24px', ty: '-4px', size: 5, color: '#fef08a' },
  { tx: '24px', ty: '-4px', size: 5, color: '#fb923c' },
  { tx: '-10px', ty: '-24px', size: 4, color: '#f472b6' },
  { tx: '10px', ty: '-24px', size: 4, color: '#38bdf8' },
];

export function StarBurst({ burstKey, animationLevel }: StarBurstProps) {
  if (burstKey === 0 || animationLevel === 'off') {
    return null;
  }

  const particles = animationLevel === 'rich' ? RICH_PARTICLES : SUBTLE_PARTICLES;

  return (
    <span
      key={burstKey}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-visible"
    >
      {animationLevel === 'rich' && <span className="anim-star-ring" />}
      {particles.map((p, idx) => (
        <span
          key={idx}
          className="anim-star-particle"
          style={
            {
              width: `${p.size}px`,
              height: `${p.size}px`,
              backgroundColor: p.color,
              '--tx': p.tx,
              '--ty': p.ty,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}
