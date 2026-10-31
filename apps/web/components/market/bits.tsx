'use client';

import type { MarketCardDto, MarketMomentum } from '@luaflow/contracts';
import { Gamepad2 } from 'lucide-react';
import { useState } from 'react';
import { DeltaBadge } from '@/components/dash/delta-badge';
import { cn } from '@/lib/cn';
import { formatCompact } from '@/lib/format';
import { MOMENTUM_LABEL } from '@/lib/market';

export const num = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : formatCompact(Math.round(v));

export const likePct = (g: Pick<MarketCardDto, 'likeRatio'>) =>
  g.likeRatio === null ? '—' : `${Math.round(g.likeRatio * 100)}%`;

const shortDate = new Intl.DateTimeFormat('en', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});
export const formatDay = (iso: string | null) => (iso ? shortDate.format(new Date(iso)) : '—');

/** Growth with an arrow (green up, red down). With `needsData`, no comparison reads as a plain note. */
export function Growth({
  value,
  className,
  needsData = false,
}: {
  value: number | null;
  className?: string;
  /** Say "Needs a week of data" instead of a dash when there is nothing to compare yet. */
  needsData?: boolean;
}) {
  if (value === null) {
    return needsData ? (
      <span className={cn('text-2xs leading-tight text-fg-3', className)}>
        Needs a week of data
      </span>
    ) : (
      <span className={cn('text-fg-3', className)}>—</span>
    );
  }
  return <DeltaBadge value={value} better="higher" digits={0} className={className} />;
}

const MOMENTUM_TONE: Record<MarketMomentum, string> = {
  breakout: 'bg-brand/15 text-brand',
  accelerating: 'bg-ok/12 text-ok',
  emerging: 'bg-ok/10 text-ok',
  declining: 'bg-danger/10 text-danger',
  established: 'bg-surface-3 text-fg-2',
  steady: 'bg-surface-3 text-fg-3',
};

export function MomentumChip({
  momentum,
  className,
}: {
  momentum: MarketMomentum | null;
  className?: string;
}) {
  if (!momentum) return null;
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center rounded-full px-2 text-2xs font-medium whitespace-nowrap',
        MOMENTUM_TONE[momentum],
        className,
      )}
    >
      {MOMENTUM_LABEL[momentum]}
    </span>
  );
}

/** The wide Roblox thumbnail, else the square icon, else a quiet placeholder. CDN-linked, not copied. */
export function GameImage({
  game,
  className,
  wide = true,
}: {
  game: Pick<MarketCardDto, 'thumbnailUrl' | 'iconUrl' | 'name'>;
  className?: string;
  wide?: boolean;
}) {
  // A stored URL can still fail to load (expired or blocked on Roblox's side); a failed load
  // moves on to the next image instead of leaving the card blank.
  const [failed, setFailed] = useState<readonly string[]>([]);
  const order = wide ? [game.thumbnailUrl, game.iconUrl] : [game.iconUrl, game.thumbnailUrl];
  const src = order.find((u): u is string => !!u && !failed.includes(u));
  if (!src) {
    return (
      <div
        className={cn('flex items-center justify-center bg-surface-3 text-fg-4', className)}
        aria-hidden
      >
        <Gamepad2 className="size-6" />
      </div>
    );
  }
  return (
    <img
      key={src}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed((f) => [...f, src])}
      className={cn(
        'object-cover',
        wide && src !== game.thumbnailUrl && 'object-contain p-6',
        className,
      )}
    />
  );
}

export function Stat({
  label,
  value,
  className,
}: {
  label: string;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="truncate text-2xs text-fg-3">{label}</p>
      <p className="truncate font-mono text-[13px] text-fg tabular-nums">{value}</p>
    </div>
  );
}
