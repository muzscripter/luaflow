import type { SeverityDto } from '@luaflow/contracts';
import { cn } from '@/lib/cn';

export const SEVERITIES: readonly SeverityDto[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];

const LABEL: Record<SeverityDto, string> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  INFO: 'Info',
};

// Neutral chip, coloured text and bars: the level is readable without a wall of colour.
const TONE: Record<SeverityDto, string> = {
  CRITICAL: 'text-sev-critical',
  HIGH: 'text-sev-high',
  MEDIUM: 'text-sev-medium',
  LOW: 'text-sev-low',
  INFO: 'text-sev-info',
};

const BAR: Record<SeverityDto, string> = {
  CRITICAL: 'bg-sev-critical',
  HIGH: 'bg-sev-high',
  MEDIUM: 'bg-sev-medium',
  LOW: 'bg-sev-low',
  INFO: 'bg-sev-info',
};

export const severityBar = (s: SeverityDto) => BAR[s];
export const severityLabel = (s: SeverityDto) => LABEL[s];

/** Severity is shown with shape (bars) and text, never by color alone. */
export function SeverityBadge({
  severity,
  className,
}: {
  severity: SeverityDto;
  className?: string;
}) {
  const level = 5 - SEVERITIES.indexOf(severity);
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1.5 rounded-sm bg-surface-2 px-1.5 text-2xs font-medium hairline',
        TONE[severity],
        className,
      )}
    >
      <span aria-hidden className="flex h-2.5 items-end gap-px">
        {[1, 2, 3, 4].map((n) => (
          <span
            key={n}
            className={cn('w-0.5 rounded-[1px]', n <= level - 1 ? 'bg-current' : 'bg-current/25')}
            style={{ height: `${n * 25}%` }}
          />
        ))}
      </span>
      {LABEL[severity]}
    </span>
  );
}

/** Horizontal stacked distribution of finding counts by severity. */
export function SeverityMeter({
  counts,
  className,
}: {
  counts: Partial<Record<SeverityDto, number>>;
  className?: string;
}) {
  const total = SEVERITIES.reduce((sum, s) => sum + (counts[s] ?? 0), 0);
  return (
    <div
      className={cn('flex h-1.5 w-full overflow-hidden rounded-full bg-surface-3', className)}
      aria-hidden
    >
      {total > 0
        ? SEVERITIES.map((s) =>
            counts[s] ? (
              <span
                key={s}
                className={BAR[s]}
                style={{ width: `${((counts[s] ?? 0) / total) * 100}%` }}
              />
            ) : null,
          )
        : null}
    </div>
  );
}
