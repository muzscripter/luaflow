'use client';

import type { HomeInsightCardDto } from '@luaflow/contracts';
import { InlineEmpty, LoadingRegion, Skeleton } from '@/components/states';
import { Button } from '@/components/ui/button';
import { InsightCard } from './insight-card';

/** "Today's insights": 3 to 5 cards in a grid, with loading and error states of their own. */
export function TodayInsights({
  cards,
  day,
  today,
}: {
  cards: readonly HomeInsightCardDto[];
  day: string | null;
  /** The member's UTC day, so older cards say so. */
  today: string;
}) {
  const ai = cards.some((card) => card.source === 'ai');
  return (
    <section aria-labelledby="today-insights" className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 id="today-insights" className="text-[13px] font-medium text-fg">
          {day && day < today ? 'Yesterday’s insights' : 'Today’s insights'}
        </h3>
        <p className="text-2xs text-fg-3">
          Numbers from your games’ data{ai ? '; words by shipLua AI' : ''}.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <InsightCard key={card.id} card={card} />
        ))}
      </div>
    </section>
  );
}

export function TodayInsightsLoading() {
  return (
    <LoadingRegion label="Loading today’s insights" className="space-y-2">
      <Skeleton className="h-4 w-32" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-36 w-full" />
        ))}
      </div>
    </LoadingRegion>
  );
}

export function TodayInsightsError({ onRetry }: { onRetry: () => void }) {
  return (
    <InlineEmpty
      tone="danger"
      title="Today’s insights could not be loaded."
      action={
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      }
    />
  );
}
