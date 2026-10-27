'use client';

import type { MarketCardDto, MarketMomentum } from '@luaflow/contracts';
import { ArrowDownRight, ArrowUpRight, Gamepad2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatCompact } from '@/lib/format';
import { MOMENTUM_LABEL, formatChange } from '@/lib/market';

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

/** "+42%" in green, "−8%" in red, a dash when there is no comparable period. */
export function Growth({
  value,
  className,
  arrow = true,
}: {
  value: number | null;
  className?: string;
  arrow?: boolean;
}) {
  const tone =
    value === null
      ? 'text-fg-3'
      : value > 0.005
        ? 'text-ok'
        : value < -0.005
          ? 'text-danger'
          : 'text-fg-2';
  const Icon = value !== null && value > 0.005 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn('inline-flex items-center gap-0.5 font-mono tabular-nums', tone, className)}
    >
      {arrow && value !== null && Math.abs(value) > 0.005 ? (
        <Icon className="size-3" aria-hidden />
      ) : null}
      {formatChange(value)}
    </span>
  );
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
  const src = wide ? (game.thumbnailUrl ?? game.iconUrl) : (game.iconUrl ?? game.thumbnailUrl);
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
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      className={cn('object-cover', wide && !game.thumbnailUrl && 'object-contain p-6', className)}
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
