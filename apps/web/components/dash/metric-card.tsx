'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { DeltaBadge, type DeltaBadgeProps } from './delta-badge';
import { Hint } from './hint';
import { MetricIcon } from './metric-icon';
import type { MetricFamily } from './metric-meta';
import { TENTATIVE_HINT } from './kpi';
import { type PercentileBetter } from './percentile';
import { PercentileBar } from './percentile-bar';
import { LoadingRegion } from '@/components/states/loading-region';
import { Skeleton } from './skeleton';
import { Spark } from './spark';
import type { DashState } from './state';

export interface MetricPercentile {
  median: number;
  strong?: number | null;
  better?: PercentileBetter;
  format: (value: number) => string;
}

export interface MetricCardProps {
  label: ReactNode;
  value: ReactNode;
  /** Numeric own value used only when `percentile` is set. */
  own?: number | null;
  delta?: DeltaBadgeProps;
  /** Metric family: adds a coloured icon chip before the label. */
  family?: MetricFamily | undefined;
  spark?: readonly number[];
  sparkTentativeFrom?: number;
  tentative?: boolean;
  hint?: ReactNode;
  /**
   * Creator Hub–style 50th/90th track. Pass **only** when benchmark data exists for this metric;
   * omit entirely otherwise — never invent percentiles.
   */
  percentile?: MetricPercentile;
  state?: DashState;
  stateText?: string;
  href?: string;
  onClick?: () => void;
  selected?: boolean;
  className?: string;
}

function Value({ value, tentative }: { value: ReactNode; tentative?: boolean }) {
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
  if (!tentative) return text;
  return (
    <>
      <Hint content={TENTATIVE_HINT}>{text}</Hint>
      <span className="sr-only"> ({TENTATIVE_HINT.toLowerCase()})</span>
    </>
  );
}

function Body(props: MetricCardProps) {
  const {
    label,
    value,
    own = null,
    delta,
    family,
    spark,
    sparkTentativeFrom,
    tentative,
    hint,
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
          <span className="mt-0.5 flex min-w-0 items-baseline gap-2">
            <Value value={value} tentative={tentative} />
            {delta ? <DeltaBadge {...delta} /> : null}
          </span>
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
 * Metric tile: value + optional delta/spark, plus a percentile bar **only** when callers pass
 * benchmark marks. Prefer this over composing ad-hoc KPI + bar markup on Overview/Brain.
 */
export function MetricCard(props: MetricCardProps) {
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
        <Body {...props} />
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected ?? false}
        className={cn(
          TILE,
          INTERACTIVE,
          'flex w-full flex-col justify-start',
          selectedClass,
          className,
        )}
      >
        <Body {...props} />
      </button>
    );
  }
  return (
    <div className={cn(TILE, selectedClass, className)}>
      <Body {...props} />
    </div>
  );
}
