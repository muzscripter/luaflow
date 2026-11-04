import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * Change since the last period for the marketing mockups. The arrow shows which way the number
 * moved; the colour shows whether that is good news, so a falling crash rate reads green.
 */

type Direction = 'up' | 'down';

export function Delta({
  value,
  direction,
  goodDirection = 'up',
  className,
}: {
  value: string;
  direction: Direction;
  /** Which way is good news for this metric. */
  goodDirection?: Direction;
  className?: string;
}) {
  const Arrow = direction === 'up' ? ArrowUpRight : ArrowDownRight;
  const good = direction === goodDirection;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 text-2xs font-medium tabular-nums',
        good ? 'text-ok' : 'text-danger',
        className,
      )}
    >
      <Arrow className="size-3" aria-hidden />
      <span className="sr-only">{direction === 'up' ? 'Up' : 'Down'} </span>
      {value}
    </span>
  );
}

/** A KPI tile for the mockups: icon slot, label, value and the change. */
export function Kpi({
  icon: Icon,
  label,
  children,
  delta,
  className,
}: {
  icon?: LucideIcon;
  label: string;
  children: ReactNode;
  delta?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="flex items-center gap-1.5 text-2xs text-fg-2">
        {Icon ? <Icon className="size-3 shrink-0 text-fg-3" aria-hidden /> : null}
        <span className="truncate">{label}</span>
      </p>
      <p className="mt-1 flex items-baseline gap-1.5">
        {children}
        {delta}
      </p>
    </div>
  );
}
