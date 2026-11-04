import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';
import {
  type Better,
  deltaDirection,
  deltaLabel,
  deltaTone,
  formatDelta,
  NEEDS_DATA_TEXT,
} from './delta';

const TONE = {
  ok: 'bg-ok/12 text-ok',
  danger: 'bg-danger/12 text-danger',
  neutral: 'bg-fg/8 text-fg-3',
} as const;

export interface DeltaBadgeProps {
  /** Change as a fraction (0.12 = +12%). Null renders nothing: no base, no claim. */
  value: number | null | undefined;
  /**
   * Which direction is good. Defaults to `neither` (grey): pass it only when the change is clearly
   * good or bad for this metric (see metric-meta).
   */
  better?: Better;
  /** Compared period for the accessible text, e.g. "prior 7 days". */
  period?: string;
  digits?: number;
  /** With no change to show, say so in a grey note instead of drawing nothing. */
  needsData?: boolean;
  className?: string;
}

/** A change chip: arrow and "+12%", grey unless `better` says which way is good. */
export function DeltaBadge({
  value,
  better = 'neither',
  period,
  digits = 1,
  needsData = false,
  className,
}: DeltaBadgeProps) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return needsData ? (
      <span className={cn('text-2xs leading-tight text-fg-3', className)}>{NEEDS_DATA_TEXT}</span>
    ) : null;
  }
  const direction = deltaDirection(value);
  const Icon = direction === 'up' ? ArrowUp : direction === 'down' ? ArrowDown : Minus;
  return (
    <span
      title={period ? `vs ${period}` : undefined}
      className={cn(
        'inline-flex items-center gap-0.5 rounded px-1 py-px text-2xs font-semibold tabular-nums',
        TONE[deltaTone(value, better)],
        className,
      )}
    >
      <Icon aria-hidden className="size-3" />
      <span aria-hidden>{formatDelta(value, digits)}</span>
      <span className="sr-only">{deltaLabel(value, period, digits)}</span>
    </span>
  );
}
