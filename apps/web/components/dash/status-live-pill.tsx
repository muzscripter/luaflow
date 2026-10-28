import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { StatusDot } from '@/components/ui/misc';

export type StatusLiveTone = 'ok' | 'warn' | 'danger' | 'idle' | 'accent';

export interface StatusLivePillProps {
  label: ReactNode;
  tone?: StatusLiveTone;
  /** Soft pulse for live / running states. */
  pulse?: boolean;
  /** Optional freshness or schedule note, e.g. a RelativeTime. */
  detail?: ReactNode;
  className?: string;
}

/**
 * Compact live/status chip: status dot + label (+ optional detail). Use for “Live”, “Monitoring”,
 * “Investigating”, “Awaiting approval” — never invent progress percentages here.
 */
export function StatusLivePill({
  label,
  tone = 'idle',
  pulse = false,
  detail,
  className,
}: StatusLivePillProps) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-md bg-surface-2 px-2 py-0.5 text-2xs text-fg-2 hairline',
        className,
      )}
    >
      <StatusDot tone={tone} pulse={pulse} />
      <span className="min-w-0 truncate font-medium text-fg">{label}</span>
      {detail ? <span className="min-w-0 truncate text-fg-3">{detail}</span> : null}
    </span>
  );
}
