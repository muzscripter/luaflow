/*
 * Small drawn pictures of what each section shows, for FeatureIntro. Shapes only: no axis
 * numbers, no values that could be mistaken for anyone's real data.
 */

import { RobloxMark } from '@/components/auth/social-sign-in';
import { LogoMark } from '@/components/brand';

const grid = 'stroke-line';

function Frame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md bg-surface p-3 hairline">
      <p className="mb-2 text-2xs font-medium text-fg-2">{label}</p>
      {children}
    </div>
  );
}

function GridLines() {
  return (
    <>
      {[20, 45, 70, 95].map((y) => (
        <line key={y} x1="0" x2="300" y1={y} y2={y} className={grid} strokeWidth="1" />
      ))}
    </>
  );
}

export function LinesPreview({ label = 'Players over time' }: { label?: string }) {
  return (
    <Frame label={label}>
      <svg viewBox="0 0 300 110" className="h-28 w-full" aria-hidden>
        <GridLines />
        <polyline
          fill="none"
          className="stroke-brand"
          strokeWidth="2"
          points="0,80 40,66 80,72 120,48 160,56 200,36 240,42 300,24"
        />
        <polyline
          fill="none"
          className="stroke-accent/60"
          strokeWidth="2"
          strokeDasharray="4 4"
          points="0,92 40,86 80,88 120,74 160,78 200,66 240,70 300,58"
        />
      </svg>
    </Frame>
  );
}

export function TilesPreview() {
  return (
    <Frame label="Your dashboard">
      <div className="grid grid-cols-3 gap-1.5">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="h-10 rounded-sm bg-surface-3" />
        ))}
        <span className="flex h-10 items-center justify-center rounded-sm border border-dashed border-brand/50 bg-brand/10 text-brand">
          +
        </span>
      </div>
    </Frame>
  );
}

/**
 * Roblox to ShipLua: the two real marks joined by a line with light running along it while the
 * connection is waiting. With reduced motion the light holds still in the middle.
 */
export function ConnectPreview({ live = true }: { live?: boolean }) {
  return (
    <div className="flex h-40 items-center justify-center">
      <figure className="flex flex-col items-center gap-2">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-surface-2 text-fg shadow-panel">
          <RobloxMark className="size-7" />
        </span>
        <figcaption className="text-2xs text-fg-3">Roblox</figcaption>
      </figure>
      <span aria-hidden className="relative mx-3 mb-6 h-px w-20 overflow-hidden bg-line-strong">
        {live ? <span className="connect-beam absolute inset-y-0 w-8" /> : null}
      </span>
      <figure className="flex flex-col items-center gap-2">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-brand/12 shadow-[0_0_0_1px_color-mix(in_oklab,var(--color-brand)_45%,transparent),0_8px_28px_-8px_color-mix(in_oklab,var(--color-brand)_55%,transparent)]">
          <LogoMark className="size-8" />
        </span>
        <figcaption className="text-2xs text-fg-3">ShipLua</figcaption>
      </figure>
    </div>
  );
}
