/*
 * Small drawn pictures of what each section shows, for FeatureIntro. Shapes only: no axis
 * numbers, no values that could be mistaken for anyone's real data.
 */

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

export function AlertPreview() {
  return (
    <Frame label="Crash rate">
      <svg viewBox="0 0 300 110" className="h-28 w-full" aria-hidden>
        <GridLines />
        <rect x="196" y="10" width="44" height="95" className="fill-danger/10" />
        <polyline
          fill="none"
          className="stroke-brand"
          strokeWidth="2"
          points="0,84 40,82 80,86 120,80 160,83 200,78 218,30 240,76 300,80"
        />
        <circle cx="218" cy="30" r="4" className="fill-danger" />
      </svg>
    </Frame>
  );
}

export function ConnectPreview() {
  return (
    <div className="flex h-36 items-center justify-center gap-0">
      <span className="flex size-14 items-center justify-center rounded-xl bg-surface-3 text-xs font-semibold text-fg-2 hairline">
        Roblox
      </span>
      <span
        aria-hidden
        className="h-px w-16 bg-gradient-to-r from-line-strong via-brand to-line-strong"
      />
      <span className="flex size-14 items-center justify-center rounded-xl bg-brand/15 text-xs font-semibold text-fg ring-1 ring-brand/40">
        ShipLua
      </span>
    </div>
  );
}
