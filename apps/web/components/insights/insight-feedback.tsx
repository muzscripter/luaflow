'use client';

import type { InsightSignalDto } from '@luaflow/contracts';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { useRateInsight } from '@/lib/insights';

/**
 * "Was this helpful?" on an insight. The answer is stored per member so the shipLua team can
 * tune which checks the Brain shows; answering again replaces it.
 */
export function InsightFeedback({ signal }: { signal: InsightSignalDto }) {
  const { org, csrfToken } = useOrg();
  const toast = useToast();
  const rate = useRateInsight(org.id, csrfToken);
  return (
    <FeedbackThumbs
      answered={signal.helpful}
      current={rate.isPending ? (rate.variables?.helpful ?? null) : signal.helpful}
      pending={rate.isPending}
      onAnswer={(helpful) =>
        rate.mutate(
          {
            insightId: signal.id,
            projectId: signal.project.id,
            metric: signal.row.metric,
            helpful,
          },
          {
            onError: () => toast({ title: 'Your answer was not saved', description: 'Try again.' }),
          },
        )
      }
    />
  );
}

/** The thumbs up and down buttons, for any insight with a stored per-member answer. */
export function FeedbackThumbs({
  answered,
  current,
  pending,
  onAnswer,
  compact = false,
}: {
  answered: boolean | null;
  current: boolean | null;
  pending: boolean;
  onAnswer: (helpful: boolean) => void;
  /** Hide the text label (the buttons keep their accessible names). */
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Was this helpful?">
      <span className={cn('mr-1 text-2xs text-fg-3', compact && 'sr-only')}>
        {answered === null ? 'Was this helpful?' : 'Thanks for the feedback'}
      </span>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Yes, helpful"
        aria-pressed={current === true}
        className={cn(current === true && 'text-ok')}
        disabled={pending}
        onClick={() => onAnswer(true)}
      >
        <ThumbsUp aria-hidden className={cn(current === true && 'fill-current')} />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-label="No, not helpful"
        aria-pressed={current === false}
        className={cn(current === false && 'text-danger')}
        disabled={pending}
        onClick={() => onAnswer(false)}
      >
        <ThumbsDown aria-hidden className={cn(current === false && 'fill-current')} />
      </Button>
    </div>
  );
}
