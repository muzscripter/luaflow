'use client';

import { useState, type ReactNode } from 'react';
import { SoftGlow } from '@/components/ui/soft-glow';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/cn';

/**
 * A chart in a card: title on the left, the headline total (for example "Unique users 1,204")
 * on the right, a Chart/Table switch, then the plot and its provenance line.
 */
export function ChartCard({
  title,
  totalLabel,
  total,
  actions,
  table,
  footer,
  children,
  className,
}: {
  title: ReactNode;
  totalLabel?: string | undefined;
  total?: string | undefined;
  actions?: ReactNode;
  /** The same data as a table; enables the Chart/Table switch. */
  table?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <figure className={cn('min-w-0 rounded-lg bg-surface p-4 hairline shadow-panel', className)}>
      <figcaption className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <span className="min-w-0 text-sm font-medium text-fg">{title}</span>
        <span className="flex flex-wrap items-center gap-3">
          {total !== undefined ? (
            <span className="text-right">
              {totalLabel ? <span className="mr-1.5 text-2xs text-fg-3">{totalLabel}</span> : null}
              <span className="text-sm font-semibold text-fg tabular-nums">{total}</span>
            </span>
          ) : null}
          {actions}
          {table ? (
            <button
              type="button"
              className="text-2xs text-fg-3 underline-offset-2 hover:text-fg hover:underline"
              onClick={() => setShowTable((v) => !v)}
              aria-pressed={showTable}
            >
              {showTable ? 'Chart' : 'Table'}
            </button>
          ) : null}
        </span>
      </figcaption>
      <div className="mt-3">{showTable && table ? table : children}</div>
      {footer ? <div className="mt-3 border-t border-line pt-2.5">{footer}</div> : null}
    </figure>
  );
}

/** Loading placeholder with the card's own frame, so the layout does not jump. */
export function ChartSkeleton({
  height = 200,
  className,
}: {
  height?: number;
  className?: string;
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading chart"
      className={cn('rounded-lg bg-surface p-4 hairline', className)}
    >
      <Skeleton className="h-3 w-32" />
      <div aria-hidden className="relative isolate mt-4 rounded-md" style={{ height }}>
        <SoftGlow at="center" />
      </div>
    </div>
  );
}
