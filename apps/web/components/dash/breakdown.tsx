import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { defaultFormat, seriesColor, type ValueFormat } from './charts/theme';
import { DataState, type DataStateProps } from './state';

export interface BarListItem {
  id: string;
  label: ReactNode;
  value: number;
  href?: string;
  /** Muted text after the label, e.g. a place id. */
  detail?: ReactNode;
}

/** Ranked rows with a proportional bar behind each label (largest = full width). */
export function BarList({
  items,
  format = defaultFormat,
  max,
  limit,
  className,
  ...stateProps
}: DataStateProps & {
  items: readonly BarListItem[];
  format?: ValueFormat;
  /** Scale against this instead of the largest item, e.g. a total. */
  max?: number;
  limit?: number;
  className?: string;
}) {
  const shown = limit ? items.slice(0, limit) : items;
  const top = max ?? Math.max(0, ...items.map((i) => i.value));
  return (
    <DataState height={96} {...stateProps}>
      <ul className={cn('space-y-0.5 text-[13px]', className)}>
        {shown.map((item) => {
          const width = top > 0 ? Math.min(Math.max(item.value / top, 0), 1) * 100 : 0;
          const inner = (
            <>
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 rounded-sm bg-surface-3"
                style={{ width: `${width}%` }}
              />
              <span className="relative flex min-w-0 items-baseline gap-1.5">
                <span className="truncate text-fg-2">{item.label}</span>
                {item.detail ? (
                  <span className="truncate text-2xs text-fg-4">{item.detail}</span>
                ) : null}
              </span>
              <span className="relative shrink-0 text-fg tabular-nums">{format(item.value)}</span>
            </>
          );
          const row =
            'relative flex h-7 items-center justify-between gap-3 overflow-hidden rounded-sm px-2';
          return (
            <li key={item.id}>
              {item.href ? (
                <Link
                  href={item.href}
                  className={cn(row, 'hover:[&>span:first-child]:bg-line-strong')}
                >
                  {inner}
                </Link>
              ) : (
                <div className={row}>{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
    </DataState>
  );
}

export interface CategorySegment {
  id: string;
  label: string;
  value: number;
  color?: string;
}

/** One stacked allocation bar (e.g. revenue by product type) with a legend of shares. */
export function CategoryBar({
  segments,
  format = defaultFormat,
  label,
  className,
  ...stateProps
}: DataStateProps & {
  segments: readonly CategorySegment[];
  format?: ValueFormat;
  /** Accessible name, e.g. "Revenue by product type". */
  label?: string;
  className?: string;
}) {
  const total = segments.reduce((sum, s) => sum + Math.max(s.value, 0), 0);
  const share = (v: number) => (total > 0 ? `${Math.round((v / total) * 100)}%` : '0%');
  return (
    <DataState height={48} {...stateProps}>
      <figure className={cn('min-w-0', className)}>
        {label ? <figcaption className="sr-only">{label}</figcaption> : null}
        <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          {segments.map((s, i) =>
            s.value > 0 ? (
              <span
                key={s.id}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ flexGrow: s.value, flexBasis: 0, background: seriesColor(i, s.color) }}
              />
            ) : null,
          )}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-2xs">
          {segments.map((s, i) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-2 rounded-xs"
                style={{ background: seriesColor(i, s.color) }}
              />
              <span className="text-fg-2">{s.label}</span>
              <span className="text-fg tabular-nums">{format(s.value)}</span>
              <span className="text-fg-3 tabular-nums">{share(s.value)}</span>
            </li>
          ))}
        </ul>
      </figure>
    </DataState>
  );
}

export interface Contribution {
  id: string;
  label: ReactNode;
  /** Signed contribution to a change, in the metric's units. */
  value: number;
  href?: string;
}

/**
 * What drove a change: signed contributions on a diverging bar around a centre line, largest
 * magnitude first. `better` colours the bars: contributions in the good direction are green.
 */
export function ContributionList({
  items,
  format = defaultFormat,
  better = 'higher',
  className,
  ...stateProps
}: DataStateProps & {
  items: readonly Contribution[];
  format?: ValueFormat;
  better?: 'higher' | 'lower' | 'neither';
  className?: string;
}) {
  const sorted = [...items].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const top = Math.max(0, ...items.map((i) => Math.abs(i.value)));
  const tone = (v: number) =>
    better === 'neither' || v === 0
      ? 'bg-fg-4'
      : v > 0 === (better === 'higher')
        ? 'bg-ok/70'
        : 'bg-danger/70';
  const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${format(Math.abs(v))}`;
  return (
    <DataState height={96} {...stateProps}>
      <ul className={cn('space-y-1 text-[13px]', className)}>
        {sorted.map((item) => {
          const width = top > 0 ? (Math.abs(item.value) / top) * 50 : 0;
          const label = item.href ? (
            <Link href={item.href} className="truncate text-fg-2 hover:text-fg hover:underline">
              {item.label}
            </Link>
          ) : (
            <span className="truncate text-fg-2">{item.label}</span>
          );
          return (
            <li
              key={item.id}
              className="grid grid-cols-[minmax(0,1fr)_minmax(4rem,8rem)_4.5rem] items-center gap-3"
            >
              {label}
              <span aria-hidden className="relative h-1.5 rounded-full bg-surface-3">
                <span className="absolute inset-y-[-2px] left-1/2 w-px bg-line-strong" />
                <span
                  className={cn('absolute inset-y-0 rounded-full', tone(item.value))}
                  style={
                    item.value >= 0
                      ? { left: '50%', width: `${width}%` }
                      : { right: '50%', width: `${width}%` }
                  }
                />
              </span>
              <span className="text-right text-fg tabular-nums">{signed(item.value)}</span>
            </li>
          );
        })}
      </ul>
    </DataState>
  );
}
