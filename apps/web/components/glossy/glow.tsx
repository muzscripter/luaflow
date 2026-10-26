import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';

/*
 * Soft brand-blue light behind a section. Three things keep it from looking cheap:
 * 1. Light is built from a few large blurred shapes (GPU blur), not one hard radial gradient, so
 *    there is no visible edge or bullseye.
 * 2. A faint film grain sits on top. Smooth dark gradients band on 8-bit screens; grain dithers the
 *    steps away, which is what makes the 21st.dev glows look clean.
 * 3. The whole layer is masked to fade out before its own box ends, so a section boundary never
 *    cuts it off with a straight line.
 * It drifts very slowly; with reduced motion it holds still.
 */

const KEYFRAMES = `@keyframes glow-drift {
  0% { transform: translate3d(-2%, 0, 0) scale(1); }
  100% { transform: translate3d(2%, 3%, 0) scale(1.06); }
}`;

const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;

type Placement = 'top' | 'center' | 'bottom';

const PLACEMENT: Record<Placement, string> = {
  top: '50% 0%',
  center: '50% 50%',
  bottom: '50% 100%',
};

export function Glow({
  placement = 'top',
  intensity = 1,
  className,
}: {
  placement?: Placement;
  /** 0.5 for a quiet section, 1 for the hero. */
  intensity?: number;
  className?: string;
}) {
  const at = PLACEMENT[placement];
  const brand = 'var(--color-brand, #2f5bff)';
  const layer = (size: string, alpha: number, offset: string): CSSProperties => ({
    position: 'absolute',
    left: '50%',
    top: placement === 'bottom' ? 'auto' : placement === 'top' ? '-10%' : '50%',
    bottom: placement === 'bottom' ? '-10%' : 'auto',
    width: size,
    aspectRatio: '1.6',
    translate: `-50% ${placement === 'center' ? '-50%' : '0'}`,
    marginLeft: offset,
    borderRadius: '9999px',
    background: `radial-gradient(closest-side, color-mix(in oklab, ${brand} ${Math.round(
      alpha * intensity * 100,
    )}%, transparent), transparent)`,
    filter: 'blur(60px)',
  });

  return (
    <div
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 -z-10 overflow-visible', className)}
      style={{
        maskImage: `radial-gradient(ellipse 70% 60% at ${at}, #000 30%, transparent 75%)`,
        WebkitMaskImage: `radial-gradient(ellipse 70% 60% at ${at}, #000 30%, transparent 75%)`,
      }}
    >
      {/* React hoists and de-duplicates this by href, so many glows add one rule. */}
      <style href="shiplua-glow-drift" precedence="default">
        {KEYFRAMES}
      </style>
      <div className="absolute inset-0 animate-[glow-drift_24s_ease-in-out_infinite_alternate] motion-reduce:animate-none">
        <div style={layer('min(1100px, 120vw)', 0.32, '0px')} />
        <div style={layer('min(640px, 80vw)', 0.42, '-14%')} />
        <div style={layer('min(520px, 70vw)', 0.3, '18%')} />
        {/* A small cool-white core gives the light a source. */}
        <div
          style={{
            ...layer('min(320px, 50vw)', 0, '0px'),
            background: `radial-gradient(closest-side, rgb(220 230 255 / ${0.12 * intensity}), transparent)`,
            filter: 'blur(40px)',
          }}
        />
      </div>
      <div
        className="absolute inset-0 opacity-[0.06] mix-blend-overlay"
        style={{ backgroundImage: GRAIN, backgroundSize: '160px 160px' }}
      />
    </div>
  );
}
