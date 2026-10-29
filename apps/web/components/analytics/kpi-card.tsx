import type { MetricSource } from '@luaflow/contracts';
import type { ReactNode } from 'react';
import { SourceBadge } from '@/components/analytics/provenance';
import { Sparkline } from '@/components/ui/sparkline';
import { cn } from '@/lib/cn';

/** One headline number with its source, an optional change line and a sparkline. */
export function KpiCard({
  label,
  value,
  source,
  change,
  changeTone = 'neutral',
  spark,
  delta,
  hint,
  className,
}: {
  label: string;
  value: string;
  source?: MetricSource | undefined;
  change?: string | null | undefined;
  changeTone?: 'good' | 'bad' | 'neutral';
  spark?: number[] | undefined;
  /** A change badge shown under the value, such as a DeltaBadge. */
  delta?: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1 bg-surface px-4 py-3', className)}>
      <span className="flex items-center justify-between gap-2">
        <span className="truncate text-xs text-fg-3">{label}</span>
        {source ? <SourceBadge source={source} /> : null}
      </span>
      <span className="flex items-end justify-between gap-2">
        <span className="truncate text-xl font-semibold tracking-tight text-fg tabular-nums">
          {value}
        </span>
        {spark && spark.length > 1 ? <Sparkline values={spark} width={64} height={22} /> : null}
      </span>
      {change ? (
        <span
          className={cn(
            'text-2xs tabular-nums',
            changeTone === 'good' ? 'text-ok' : changeTone === 'bad' ? 'text-danger' : 'text-fg-3',
          )}
        >
          {change}
        </span>
      ) : null}
      {delta}
      {hint ? <span className="text-2xs text-fg-3">{hint}</span> : null}
    </div>
  );
}

/** KPI cards on a hairline grid, as on the Insights tab. */
export function KpiRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-px overflow-hidden rounded-lg bg-line hairline min-[420px]:grid-cols-2 lg:grid-cols-4',
        className,
      )}
    >
      {children}
    </div>
  );
}
