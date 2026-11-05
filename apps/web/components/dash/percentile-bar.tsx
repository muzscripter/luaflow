import { cn } from '@/lib/cn';
import { type PercentileMarks, percentileLayout, strongEndLabel } from './percentile';

export interface PercentileBarProps extends PercentileMarks {
  /** Already-formatted own / median / strong strings for the caption. */
  format: (value: number) => string;
  label?: string;
  className?: string;
}

/**
 * Creator Hub–style track: fill to this game’s value, tick at the 50th percentile, optional tick
 * at the strong end (90th, or 10th when lower is better). Render only when benchmark data exists.
 */
export function PercentileBar({
  own,
  median,
  strong,
  better = 'higher',
  format,
  label,
  className,
}: PercentileBarProps) {
  const layout = percentileLayout({ own, median, strong, better });
  const pct = (at: number) => `${at * 100}%`;
  return (
    <div className={cn('min-w-0 text-[13px]', className)}>
      {label ? (
        <div className="flex items-baseline justify-between gap-3">
          <span className="truncate text-fg-2">{label}</span>
          <span className="shrink-0 text-fg tabular-nums">{own === null ? '—' : format(own)}</span>
        </div>
      ) : null}
      <div
        className={cn('relative h-1.5 rounded-full bg-surface-3', label ? 'mt-1.5' : undefined)}
        role="img"
        aria-label={
          own === null
            ? `Median ${format(median)}${
                strong !== null && strong !== undefined
                  ? `, ${strongEndLabel(better)} ${format(strong)}`
                  : ''
              }`
            : `${format(own)} versus median ${format(median)}${
                strong !== null && strong !== undefined
                  ? `, ${strongEndLabel(better)} ${format(strong)}`
                  : ''
              }`
        }
      >
        {layout.ownAt !== null ? (
          <span
            aria-hidden
            className={cn(
              'absolute inset-y-0 left-0 rounded-full',
              layout.aheadOfMedian ? 'bg-accent' : 'bg-fg-4',
            )}
            style={{ width: pct(layout.ownAt) }}
          />
        ) : null}
        <span
          aria-hidden
          className="absolute -inset-y-1 w-px bg-fg-2"
          style={{ left: pct(layout.medianAt) }}
        />
        {layout.strongAt !== null ? (
          <span
            aria-hidden
            className="absolute -inset-y-1 w-px bg-fg-3"
            style={{ left: pct(layout.strongAt) }}
          />
        ) : null}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-2 text-2xs text-fg-3 tabular-nums">
        <span className="whitespace-nowrap">Median {format(median)}</span>
        {strong !== null && strong !== undefined ? (
          <span className="whitespace-nowrap">
            {strongEndLabel(better)} {format(strong)}
          </span>
        ) : null}
      </p>
    </div>
  );
}
