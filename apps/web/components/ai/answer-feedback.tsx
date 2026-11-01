'use client';

import {
  ANSWER_DOWN_REASONS,
  ANSWER_DOWN_REASON_LABELS,
  type AnswerDownReason,
  type ConversationRunDto,
} from '@luaflow/contracts';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { useRateAnswer } from '@/lib/conversations';
import { cn } from '@/lib/cn';

/**
 * Thumbs up/down on a conversation answer, with an optional short comment stored for admin review.
 */
export function AnswerFeedbackBar({
  conversationId,
  runId,
  feedback,
}: {
  conversationId: string;
  runId: string;
  feedback: ConversationRunDto['feedback'];
}) {
  const { org, csrfToken } = useOrg();
  const rate = useRateAnswer(org.id, csrfToken, conversationId);
  const [commentOpen, setCommentOpen] = useState(false);
  const [comment, setComment] = useState(feedback?.comment ?? '');
  const current = feedback?.rating ?? null;
  const [reason, setReason] = useState<AnswerDownReason | null>(feedback?.reason ?? null);

  const submit = (rating: 1 | -1 | null, nextReason: AnswerDownReason | null = reason) => {
    rate.mutate(
      {
        runId,
        rating,
        reason: rating === -1 ? nextReason : null,
        comment: comment.trim() ? comment.trim() : null,
      },
      {
        onSuccess: () => {
          if (rating === null) {
            setCommentOpen(false);
            setComment('');
          }
        },
      },
    );
  };

  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-2xs text-fg-3">Useful?</span>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Useful"
          aria-pressed={current === 1}
          className={cn(current === 1 && 'text-ok')}
          disabled={rate.isPending}
          onClick={() => {
            if (current === 1) submit(null);
            else {
              setCommentOpen(true);
              submit(1);
            }
          }}
        >
          <ThumbsUp aria-hidden />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Not useful"
          aria-pressed={current === -1}
          className={cn(current === -1 && 'text-danger')}
          disabled={rate.isPending}
          onClick={() => {
            if (current === -1) submit(null);
            else {
              setCommentOpen(true);
              submit(-1);
            }
          }}
        >
          <ThumbsDown aria-hidden />
        </Button>
        {current !== null && !commentOpen ? (
          <button
            type="button"
            className="text-2xs text-fg-3 underline-offset-2 hover:underline"
            onClick={() => setCommentOpen(true)}
          >
            {feedback?.comment ? 'Edit comment' : 'Add a comment'}
          </button>
        ) : null}
      </div>
      {current === -1 ? (
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label="What was wrong?"
        >
          <span className="mr-1 text-2xs text-fg-3">What was wrong?</span>
          {ANSWER_DOWN_REASONS.map((option) => (
            <Button
              key={option}
              size="sm"
              variant="ghost"
              aria-pressed={reason === option}
              className={cn('text-2xs', reason === option && 'text-danger')}
              disabled={rate.isPending}
              onClick={() => {
                const next = reason === option ? null : option;
                setReason(next);
                submit(-1, next);
              }}
            >
              {ANSWER_DOWN_REASON_LABELS[option]}
            </Button>
          ))}
        </div>
      ) : null}
      {commentOpen && current !== null ? (
        <form
          className="flex flex-col gap-1.5 sm:flex-row sm:items-start"
          onSubmit={(event) => {
            event.preventDefault();
            submit(current);
            setCommentOpen(false);
          }}
        >
          <textarea
            value={comment}
            onChange={(event) => setComment(event.target.value.slice(0, 2000))}
            rows={2}
            maxLength={2000}
            placeholder="What was helpful or off? (optional)"
            className="min-h-14 w-full flex-1 rounded-md bg-bg-subtle px-2.5 py-1.5 text-xs text-fg hairline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          <Button type="submit" size="sm" variant="ghost" disabled={rate.isPending}>
            Save
          </Button>
        </form>
      ) : null}
    </div>
  );
}
