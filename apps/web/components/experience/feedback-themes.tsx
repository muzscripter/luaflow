'use client';

import { Star } from 'lucide-react';
import { AskAiButton } from '@/components/ai/ask-button';
import { useOrg } from '@/components/app/org-context';
import { Panel } from '@/components/ui/misc';
import { useFeedbackThemes } from '@/lib/game-feedback';

const ASK =
  'Read the player feedback for this game from the last 30 days and group it into the few themes players raise most. For each theme give how many items it rests on, a short quote, and what we could do about it. Say which themes are too small to act on yet.';

/**
 * The words and phrases players repeat in live feedback, counted, with a one-click question
 * for the AI to group them into themes. Hidden until something is mentioned at least twice.
 */
export function FeedbackThemes({ projectId }: { projectId: string }) {
  const { org } = useOrg();
  const themes = useFeedbackThemes(org.id, projectId);
  const data = themes.data;
  if (!data || data.terms.length === 0) return null;
  return (
    <Panel
      title="What players keep saying"
      description={`Words and phrases repeated across ${data.total} live ${data.total === 1 ? 'note' : 'notes'} from the last ${data.days} days. Counts, not conclusions.`}
      actions={
        <AskAiButton question={ASK} projectId={projectId}>
          Group into themes
        </AskAiButton>
      }
    >
      <ul className="flex flex-wrap gap-1.5">
        {data.terms.map((term) => (
          <li
            key={term.term}
            title={`“${term.example}”`}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs text-fg-2 hairline"
          >
            <span className="text-fg">{term.term}</span>
            <span className="text-fg-3 tabular-nums">{term.count}</span>
            {term.averageRating !== null ? (
              <span className="inline-flex items-center gap-0.5 text-fg-3 tabular-nums">
                <Star aria-hidden className="size-3 fill-current text-accent" />
                {term.averageRating.toFixed(1)}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
