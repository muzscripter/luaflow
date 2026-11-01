'use client';

import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { DeltaBadge, type DeltaBadgeProps } from './delta-badge';
import { Hint } from './hint';
import { MetricIcon } from './metric-icon';
import type { MetricFamily } from './metric-meta';
import { type PercentileBetter } from './percentile';
import { PercentileBar } from './percentile-bar';
import { LoadingRegion } from '@/components/states/loading-region';
import { Skeleton } from './skeleton';
import { Spark } from './spark';
import type { DashState } from './state';

export const TENTATIVE_HINT = 'Roblox marks some recent points as projected';

export interface KpiPercentile {
  median: number;
  strong?: number | null;
  better?: PercentileBetter;
  format: (value: number) => string;
}

export interface KpiProps {
  /** Short name for the tile; may include a “what this means” tip. */
  label: ReactNode;
  /** Already formatted, e.g. "1,204" or "2.3%". */
  value: ReactNode;
  delta?: DeltaBadgeProps;
  /** Metric family: adds a small fg-3 icon before the label. */
  family?: MetricFamily | undefined;
  /** Numeric own value, used only with `percentile`. */
  own?: number | null;
  /**
   * Creator Hub–style 50th/90th track. Pass only when benchmark data exists for this metric;
   * never invent percentiles.
   */
  percentile?: KpiPercentile;
  /** Recent values for a small trend line. */
  spark?: readonly number[];
  /** Index in `spark` from which points are projected. */
  sparkTentativeFrom?: number;
  /** The value includes projected points: dotted underline and a tooltip say so. */
  tentative?: boolean;
  /** A short line under the value, e.g. "per 1k sessions". */
  hint?: ReactNode;
  href?: string;
  onClick?: () => void;
  /** For tiles that switch a chart: marks the active one. */
  selected?: boolean;
  /** `loading` shows a skeleton; `empty`/`unavailable`/`error` show an em dash with `stateText`. */
  state?: DashState;
  stateText?: string;
  className?: string;
}

function KpiValue({ value, tentative }: { value: ReactNode; tentative?: boolean }) {
  const text = (
    <span
      className={cn(
        'text-xl leading-7 font-medium tracking-[-0.02em] whitespace-nowrap text-fg tabular-nums',
        tentative && 'underline decoration-fg-4 decoration-dotted underline-offset-4',
      )}
    >
      {value}
    </span>
  );
  if (!tentative) {
    return text;
  }
  return (
    <>
      <Hint content={TENTATIVE_HINT}>{text}</Hint>
      <span className="sr-only"> ({TENTATIVE_HINT.toLowerCase()})</span>
    </>
  );
}

function KpiBody(props: KpiProps) {
  const {
    label,
    value,
    delta,
    family,
    spark,
    sparkTentativeFrom,
    tentative,
    hint,
    own = null,
    percentile,
    state = 'ready',
  } = props;
  return (
    <>
      <span className="flex min-w-0 items-center gap-1.5 text-2xs font-medium text-fg-3">
        <MetricIcon family={family} />
        <span className="min-w-0">{label}</span>
      </span>
      {state === 'loading' ? (
        <LoadingRegion as="span" silent label="Loading metric" className="mt-1.5 block">
          <Skeleton className="h-6 w-20" />
          {percentile ? <Skeleton className="mt-2 h-1.5 w-full" /> : null}
        </LoadingRegion>
      ) : state === 'ready' ? (
        <>
          {/* Wraps the change chip under the value when the tile is narrow, never over the next tile. */}
          <span className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <KpiValue value={value} tentative={tentative} />
            {delta ? <DeltaBadge {...delta} /> : null}
          </span>
          {/* Below the value, full width, so narrow tiles never squeeze the number. */}
          {spark ? (
            <Spark
              values={spark}
              tentativeFrom={sparkTentativeFrom}
              width={160}
              height={22}
              className="mt-1.5 block h-[22px] w-full"
            />
          ) : null}
          {percentile ? (
            <PercentileBar
              own={own}
              median={percentile.median}
              strong={percentile.strong}
              better={percentile.better}
              format={percentile.format}
              className="mt-2"
            />
          ) : null}
        </>
      ) : (
        <span className="mt-0.5 block">
          <span className="text-xl leading-7 text-fg-4" aria-hidden>
            —
          </span>
          <span className="sr-only">No value</span>
        </span>
      )}
      {state !== 'ready' && state !== 'loading' && props.stateText ? (
        <span className="mt-0.5 block truncate text-2xs text-fg-3">{props.stateText}</span>
      ) : hint ? (
        <span className="mt-0.5 block truncate text-2xs text-fg-3">{hint}</span>
      ) : null}
    </>
  );
}

const TILE =
  'relative block min-w-0 bg-surface px-3 py-2.5 text-left text-[13px] outline-none transition-colors';
const INTERACTIVE =
  'hover:bg-surface-2 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset';

/**
 * The one KPI tile: label with a fg-3 icon, value, change chip, optional spark and percentile bar.
 * With `href` or `onClick` the whole tile is a link or button.
 */
export function Kpi(props: KpiProps) {
  const { href, onClick, selected, className } = props;
  const selectedClass =
    selected &&
    'bg-surface-2 after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-accent';
  if (href) {
    return (
      <Link
        href={href}
        className={cn(TILE, INTERACTIVE, selectedClass, className)}
        aria-current={selected ? 'true' : undefined}
      >
        <KpiBody {...props} />
      </Link>
    );
  }
  if (onClick) {
    return (
      // A div, not a <button>: the label's "what this means" tip is a button of its own, and
      // buttons cannot nest.
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onClick();
          }
        }}
        aria-pressed={selected ?? false}
        className={cn(
          TILE,
          INTERACTIVE,
          'flex w-full cursor-pointer flex-col justify-start text-left',
          selectedClass,
          className,
        )}
      >
        <KpiBody {...props} />
      </div>
    );
  }
  return (
    <div className={cn(TILE, selectedClass, className)}>
      <KpiBody {...props} />
    </div>
  );
}

/**
 * A stat strip: tiles share one frame and are divided by hairlines (no floating cards). Tiles
 * wrap responsively; `minTileWidth` sets when they wrap.
 */
export function KpiRow({
  children,
  minTileWidth = '10rem',
  maxColumns,
  label,
  footer,
  className,
}: {
  children: ReactNode;
  minTileWidth?: string;
  /** At most this many tiles per line, so a long row splits into even lines instead of squeezing. */
  maxColumns?: number;
  /** One line under the row, e.g. the source or "vs previous 28 days". */
  footer?: ReactNode;
  /** Accessible name for the group, e.g. "Key metrics". */
  label?: string;
  className?: string;
}) {
  const row = (
    <div
      role="group"
      aria-label={label}
      className={cn('overflow-hidden rounded-lg bg-surface hairline shadow-panel', className)}
    >
      <div
        className="-mr-px -mb-px grid grid-cols-[repeat(auto-fit,minmax(min(100%,var(--kpi-min)),1fr))] [&>*]:border-r [&>*]:border-b [&>*]:border-line"
        style={
          {
            '--kpi-min': maxColumns
              ? `max(${minTileWidth}, calc(100% / ${maxColumns} - 1px))`
              : minTileWidth,
          } as CSSProperties
        }
      >
        {children}
      </div>
    </div>
  );
  if (!footer) return row;
  return (
    <div className="space-y-1.5">
      {row}
      <div className="flex items-center gap-1.5 text-2xs text-fg-3">{footer}</div>
    </div>
  );
}
