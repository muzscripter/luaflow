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

export function BarsPreview({ label = 'Playtime per player' }: { label?: string }) {
  const bars = [38, 92, 58, 64, 30, 20, 12, 6];
  return (
    <Frame label={label}>
      <svg viewBox="0 0 300 110" className="h-28 w-full" aria-hidden>
        <GridLines />
        {bars.map((h, i) => (
          <rect
            key={i}
            x={8 + i * 36}
            y={100 - h}
            width="26"
            height={h}
            rx="2"
            className="fill-brand"
          />
        ))}
      </svg>
    </Frame>
  );
}

export function FunnelPreview() {
  const steps = [
    ['Joined', 100],
    ['Finished tutorial', 64],
    ['Reached level 5', 41],
    ['First purchase', 18],
  ] as const;
  return (
    <Frame label="Player journey">
      <ul className="space-y-1.5">
        {steps.map(([name, width], i) => (
          <li key={name} className="flex items-center gap-2 text-2xs text-fg-2">
            <span className="flex size-4 shrink-0 items-center justify-center rounded-sm bg-surface-3 text-fg-3">
              {i + 1}
            </span>
            <span className="w-24 shrink-0 truncate">{name}</span>
            <span className="h-3 flex-1 rounded-sm bg-surface-3">
              <span className="block h-3 rounded-sm bg-ok/70" style={{ width: `${width}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

export function CohortPreview() {
  const rows = [
    [1, 0.55, 0.4, 0.32, 0.27],
    [1, 0.5, 0.36, 0.3],
    [1, 0.58, 0.42],
    [1, 0.52],
  ];
  return (
    <Frame label="Players returning by day">
      <div className="space-y-1">
        {rows.map((row, r) => (
          <div key={r} className="grid grid-cols-5 gap-1">
            {[0, 1, 2, 3, 4].map((c) => {
              const v = row[c];
              return (
                <span
                  key={c}
                  className="h-4 rounded-sm bg-surface-3"
                  style={v === undefined ? undefined : { backgroundColor: `rgb(47 91 255 / ${v})` }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </Frame>
  );
}

export function RulesPreview() {
  const rows = [
    ['Where', 'Acquisition source', 'is', 'Home recommendations'],
    ['And', 'Player type', 'is', 'Returning'],
    ['And', 'Payer status', 'is', 'Has paid'],
  ] as const;
  return (
    <Frame label="Segment rules">
      <ul className="space-y-1.5 text-2xs">
        {rows.map((row) => (
          <li key={row[1]} className="flex items-center gap-1.5">
            <span className="w-10 shrink-0 rounded-sm bg-surface-3 px-1.5 py-0.5 text-center text-fg-3">
              {row[0]}
            </span>
            <span className="truncate rounded-sm px-1.5 py-0.5 text-fg-2 hairline">{row[1]}</span>
            <span className="text-fg-3">{row[2]}</span>
            <span className="truncate rounded-sm px-1.5 py-0.5 text-fg-2 hairline">{row[3]}</span>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

export function SplitPreview() {
  return (
    <Frame label="Two versions, one winner">
      <div className="grid grid-cols-2 gap-2">
        <div className="flex h-20 items-center justify-center rounded-md bg-surface-3 text-sm font-medium text-fg-2">
          A
        </div>
        <div className="flex h-20 items-center justify-center rounded-md border border-ok/40 bg-ok/10 text-sm font-medium text-ok">
          B
        </div>
      </div>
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

export function ConfigPreview() {
  const rows = [
    ['Country is Brazil', 'shop_discount', 'on'],
    ['New players', 'tutorial_length', 'short'],
    ['Everyone else', 'shop_discount', 'off'],
  ] as const;
  return (
    <Frame label="Config rules, top to bottom">
      <ul className="divide-y divide-line text-2xs">
        {rows.map(([who, key, value]) => (
          <li key={who} className="grid grid-cols-[1fr_1fr_auto] gap-2 py-1.5">
            <span className="truncate text-fg-2">{who}</span>
            <span className="truncate font-mono text-fg-3">{key}</span>
            <span className="font-mono text-fg">{value}</span>
          </li>
        ))}
      </ul>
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

export function QueryPreview() {
  return (
    <Frame label="Ask a question">
      <div className="space-y-1.5 text-2xs">
        <div className="flex flex-wrap gap-1.5">
          {['Daily active users', 'by Platform', 'last 28 days'].map((chip) => (
            <span key={chip} className="rounded-sm px-1.5 py-0.5 text-fg-2 hairline">
              {chip}
            </span>
          ))}
        </div>
        <svg viewBox="0 0 300 70" className="h-16 w-full" aria-hidden>
          <polyline
            fill="none"
            className="stroke-brand"
            strokeWidth="2"
            points="0,50 50,44 100,46 150,30 200,34 250,22 300,26"
          />
          <polyline
            fill="none"
            className="stroke-ok/70"
            strokeWidth="2"
            points="0,60 50,58 100,56 150,52 200,50 250,46 300,44"
          />
        </svg>
      </div>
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
