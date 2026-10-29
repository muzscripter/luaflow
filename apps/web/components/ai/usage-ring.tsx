import { cn } from '@/lib/cn';

/*
 * How much of a monthly allowance is used, as a small ring with the numbers beside it. After the
 * Context pattern in Vercel's AI Elements (https://elements.ai-sdk.dev, Apache-2.0), which shows a
 * model's context window; here it counts assistant runs, the limit members actually hit.
 */
export function UsageRing({
  used,
  limit,
  unit = 'runs',
  period = 'this month',
  className,
}: {
  used: number;
  limit: number;
  unit?: string;
  period?: string;
  className?: string;
}) {
  const share = limit > 0 ? Math.min(used / limit, 1) : 0;
  const radius = 7;
  const circumference = 2 * Math.PI * radius;
  const tone = share >= 1 ? 'text-danger' : share >= 0.8 ? 'text-status-warn' : 'text-fg-2';
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 text-2xs text-fg-3 tabular-nums', className)}
      title={`${used} of ${limit} ${unit} used ${period}`}
    >
      <svg viewBox="0 0 18 18" className="size-4 -rotate-90" aria-hidden>
        <circle cx="9" cy="9" r={radius} fill="none" strokeWidth="2" className="stroke-line" />
        <circle
          cx="9"
          cy="9"
          r={radius}
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          stroke="currentColor"
          className={cn('transition-[stroke-dashoffset] duration-500', tone)}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - share)}
        />
      </svg>
      <span>
        {used}/{limit} {unit} {period}
      </span>
    </span>
  );
}
