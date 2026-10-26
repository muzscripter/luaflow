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

const TONE: Record<SeverityDto, string> = {
  CRITICAL: 'text-sev-critical bg-sev-critical/10 shadow-[inset_0_0_0_1px_rgb(255_90_95/0.25)]',
  HIGH: 'text-sev-high bg-sev-high/10 shadow-[inset_0_0_0_1px_rgb(255_138_61/0.25)]',
  MEDIUM: 'text-sev-medium bg-sev-medium/10 shadow-[inset_0_0_0_1px_rgb(242_193_78/0.22)]',
  LOW: 'text-sev-low bg-sev-low/10 shadow-[inset_0_0_0_1px_rgb(108_166_255/0.22)]',
  INFO: 'text-sev-info bg-sev-info/10 shadow-[inset_0_0_0_1px_rgb(138_144_153/0.22)]',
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
        'inline-flex h-5 items-center gap-1.5 rounded-sm px-1.5 font-mono text-2xs font-medium tracking-wide uppercase',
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
