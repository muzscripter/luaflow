import { CircleHelp, Minus, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export type InsightSentiment = 'improving' | 'worsening' | 'neutral' | 'needs-data';

const SENTIMENT: Record<InsightSentiment, { Icon: LucideIcon; label: string; chip: string }> = {
  improving: { Icon: TrendingUp, label: 'Improving', chip: 'bg-ok/15 text-ok' },
  worsening: { Icon: TrendingDown, label: 'Getting worse', chip: 'bg-danger/15 text-danger' },
  neutral: { Icon: Minus, label: 'Steady', chip: 'bg-surface-3 text-fg-3' },
  'needs-data': {
    Icon: CircleHelp,
    label: 'Needs more data',
    chip: 'bg-accent/[0.08] text-accent',
  },
};

/** Maps the API's trend or verdict words to a sentiment. */
export function insightSentiment(value: string | null | undefined): InsightSentiment {
  if (value === 'better') return 'improving';
  if (value === 'worse') return 'worsening';
  if (value === 'steady') return 'neutral';
  return 'needs-data';
}

/** An icon chip for an insight: improving, worsening, steady or needs data. Has a text label. */
export function InsightIcon({
  sentiment,
  className,
}: {
  sentiment: InsightSentiment;
  className?: string;
}) {
  const { Icon, label, chip } = SENTIMENT[sentiment];
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-md',
        chip,
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
    </span>
  );
}
