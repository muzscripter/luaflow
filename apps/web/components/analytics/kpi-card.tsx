import type { MetricSource } from '@luaflow/contracts';
import type { ReactNode } from 'react';
import { SourceBadge } from '@/components/analytics/provenance';
import { Sparkline } from '@/components/ui/sparkline';
import { type Better } from '@/components/dash/delta';
import { DeltaBadge } from '@/components/dash/delta-badge';
import { MetricIcon } from '@/components/dash/metric-icon';
import { goodDirection, metricFamily } from '@/components/dash/metric-meta';
import { cn } from '@/lib/cn';

/** One headline number with an optional change line and sparkline. The source goes on the KpiRow. */
export function KpiCard({
  label,
  value,
  change,
  changeTone = 'neutral',
  metric,
  better,
  spark,
  delta,
  hint,
  className,
}: {
  label: string;
  value: string;
  /** A fraction (0.12 = +12%) gets an arrow, a signed percentage and text for screen readers. */
  change?: number | string | null | undefined;
  /** Colours a text `change`. A numeric change takes its colour from `better` instead. */
  changeTone?: 'good' | 'bad' | 'neutral';
  /** Metric key: sets the icon chip and which way is good (see metric-meta). */
  metric?: string | undefined;
  /** Overrides the good direction taken from `metric`. */
  better?: Better | undefined;
  spark?: number[] | undefined;
  /** A change badge shown under the value, such as a DeltaBadge. */
  delta?: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1 bg-surface px-4 py-3', className)}>
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-fg-3">
        {metric ? <MetricIcon family={metricFamily(metric)} /> : null}
        <span className="truncate">{label}</span>
      </span>
      <span className="flex items-end justify-between gap-2">
        <span className="truncate text-xl font-semibold tracking-tight text-fg tabular-nums">
          {value}
        </span>
        {spark && spark.length > 1 ? <Sparkline values={spark} width={64} height={22} /> : null}
      </span>
      {typeof change === 'number' ? (
        <DeltaBadge value={change} better={better ?? (metric ? goodDirection(metric) : 'higher')} />
      ) : change !== null && change !== undefined && change !== '' ? (
        <span
          className={cn(
            'inline-flex items-center gap-0.5 text-2xs tabular-nums',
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

/** KPI cards on a hairline grid, as on the Insights tab, with one source line under the grid. */
export function KpiRow({
  children,
  source,
  className,
}: {
  children: ReactNode;
  /** Where the numbers come from; shown once under the grid instead of on every card. */
  source?: MetricSource | undefined;
  className?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div
        className={cn(
          'grid grid-cols-1 gap-px overflow-hidden rounded-lg bg-line hairline min-[420px]:grid-cols-2 lg:grid-cols-4',
          className,
        )}
      >
        {children}
      </div>
      {source ? (
        <p className="flex items-center gap-1.5 text-2xs text-fg-3">
          <span>Source</span>
          <SourceBadge source={source} />
        </p>
      ) : null}
    </div>
  );
}
