import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { type Better, deltaDirection, deltaLabel, deltaTone, formatDelta } from './delta';

const TONE = {
  ok: 'text-ok',
  danger: 'text-danger',
  neutral: 'text-fg-3',
} as const;

export interface DeltaBadgeProps {
  /** Change as a fraction (0.12 = +12%). Null renders nothing: no base, no claim. */
  value: number | null | undefined;
  /** Which direction is good. `neither` keeps the badge grey. */
  better?: Better;
  /** Compared period for the accessible text, e.g. "prior 7 days". */
  period?: string;
  digits?: number;
  className?: string;
}

/** "+12%" with an arrow, green or red by whether the change is good. */
export function DeltaBadge({
  value,
  better = 'higher',
  period,
  digits = 1,
  className,
}: DeltaBadgeProps) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const direction = deltaDirection(value);
  const Icon = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : Minus;
  return (
    <span
      title={period ? `vs ${period}` : undefined}
      className={cn(
        'inline-flex items-center gap-0.5 text-2xs font-medium tabular-nums',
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
