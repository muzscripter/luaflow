import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';

export interface RelativeTimeProps {
  /** ISO timestamp. */
  at: string;
  /** Prefix shown before the relative phrase, e.g. "Updated". */
  prefix?: string;
  className?: string;
  /** Override "now" for tests. */
  now?: number;
}

/** Accessible relative timestamp: visible `timeAgo`, absolute time in the native tooltip. */
export function RelativeTime({ at, prefix, className, now }: RelativeTimeProps) {
  const absolute = formatDateTime(at);
  const relative = timeAgo(at, now);
  return (
    <time dateTime={at} title={absolute} className={cn('tabular-nums', className)}>
      {prefix ? `${prefix} ${relative}` : relative}
      <span className="sr-only"> ({absolute})</span>
    </time>
  );
}
