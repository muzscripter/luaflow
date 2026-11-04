import { cn } from '@/lib/cn';
import { VERDICT_LABEL, type Verdict } from '@/lib/scorecard';

const TONE: Record<Verdict, string> = {
  good: 'bg-ok/10 text-ok shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-ok)_35%,transparent)]',
  watch:
    'bg-status-warn/10 text-status-warn shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-status-warn)_35%,transparent)]',
  fix: 'bg-danger/10 text-danger shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-danger)_35%,transparent)]',
  unknown: 'bg-surface-2 text-fg-3 hairline',
};

const DOT: Record<Verdict, string> = {
  good: 'bg-ok',
  watch: 'bg-status-warn',
  fix: 'bg-danger',
  unknown: 'bg-fg-3',
};

/**
 * Traffic light on a number: green "Doing well", amber "Room to improve", red "Fix first", grey
 * "Not enough data". The word always shows, so colour is never the only signal.
 */
export function VerdictChip({
  verdict,
  label,
  className,
}: {
  verdict: Verdict;
  /** Overrides the default word, e.g. "Keep" on an ads verdict. */
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-2xs font-medium whitespace-nowrap',
        TONE[verdict],
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', DOT[verdict])} />
      {label ?? VERDICT_LABEL[verdict]}
    </span>
  );
}
