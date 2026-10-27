import { cn } from '@/lib/cn';
import { defaultFormat, type ValueFormat } from './theme';

export interface FunnelStep {
  id: string;
  label: string;
  value: number;
}

const pct = (part: number, whole: number) =>
  whole > 0 ? `${(Math.round((part / whole) * 1000) / 10).toLocaleString('en-US')}%` : '—';

/**
 * Steps as horizontal bars scaled to the first step, each with its conversion from the start
 * and the drop-off from the step before. Plain markup, readable as a list.
 */
export function FunnelBars({
  steps,
  format = defaultFormat,
  className,
}: {
  steps: readonly FunnelStep[];
  format?: ValueFormat;
  className?: string;
}) {
  const first = steps[0]?.value ?? 0;
  return (
    <ol className={cn('space-y-0.5 text-[13px]', className)}>
      {steps.map((step, i) => {
        const prev = i > 0 ? steps[i - 1] : undefined;
        const lost = prev ? Math.max(prev.value - step.value, 0) : 0;
        const width = first > 0 ? Math.min(Math.max(step.value / first, 0), 1) * 100 : 0;
        return (
          <li key={step.id}>
            {prev ? (
              <p className="py-0.5 pl-2 text-2xs text-fg-3 tabular-nums">
                <span aria-hidden>↓ </span>
                {pct(lost, prev.value)} drop-off
                <span className="text-fg-4"> · {format(lost)} lost</span>
              </p>
            ) : null}
            <div className="relative flex h-7 items-center justify-between gap-3 overflow-hidden rounded-sm px-2">
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 rounded-sm bg-accent/20"
                style={{ width: `${width}%` }}
              />
              <span className="relative min-w-0 truncate text-fg-2">{step.label}</span>
              <span className="relative flex shrink-0 items-baseline gap-2 tabular-nums">
                <span className="text-fg">{format(step.value)}</span>
                <span className="w-12 text-right text-2xs text-fg-3">{pct(step.value, first)}</span>
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
