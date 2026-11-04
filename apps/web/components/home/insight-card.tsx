'use client';

import type { HomeInsightCardDto } from '@luaflow/contracts';
import { ArrowRight, X } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { DeltaBadge } from '@/components/dash';
import { InsightIcon, type InsightSentiment } from '@/components/dash/insight-icon';
import { FeedbackThumbs } from '@/components/insights/insight-feedback';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { evidenceHref, useDismissHomeInsight, useRateHomeInsight } from '@/lib/home-insights';

const SENTIMENT: Record<HomeInsightCardDto['tone'], InsightSentiment> = {
  good: 'improving',
  watch: 'worsening',
  fix: 'worsening',
  neutral: 'neutral',
};

/**
 * One of today's insight cards: the number and change come from shipLua's own computation; the
 * words may be AI-written (checked first) or shipLua's plain template.
 */
export function InsightCard({ card }: { card: HomeInsightCardDto }) {
  const { org, csrfToken, href, can } = useOrg();
  const toast = useToast();
  const rate = useRateHomeInsight(org.id, csrfToken);
  const dismiss = useDismissHomeInsight(org.id, csrfToken);
  const open = evidenceHref(card, href);
  const { facts } = card;
  return (
    <article className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-surface p-3">
      <div className="flex items-start gap-2">
        <InsightIcon sentiment={SENTIMENT[card.tone]} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-2xs text-fg-3">{card.project.name}</p>
          <h3 className="text-[13px] leading-5 font-medium text-fg">{card.title}</h3>
        </div>
        {can('analytics.save') ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Dismiss: ${card.title}`}
            title="Dismiss for the studio"
            disabled={dismiss.isPending}
            onClick={() =>
              dismiss.mutate(card.id, {
                onError: () => toast({ title: 'Not dismissed', description: 'Try again.' }),
              })
            }
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </div>
      {facts.valueText ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-lg leading-6 font-semibold text-fg tabular-nums">
            {facts.valueText}
          </span>
          <DeltaBadge
            value={facts.change}
            better={facts.better ?? 'neither'}
            period={facts.period ?? undefined}
          />
          {facts.period ? <span className="text-2xs text-fg-3">{facts.period}</span> : null}
          {facts.tentative ? (
            <span className="text-2xs text-fg-3">· Roblox may still revise this</span>
          ) : null}
        </div>
      ) : null}
      <p className="text-xs leading-5 text-fg-2">{card.why}</p>
      <p className="text-xs leading-5 text-fg">
        <span className="text-fg-3">Next: </span>
        {card.nextStep}
      </p>
      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
        {open ? (
          <Link
            href={open}
            className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-fg hover:underline"
          >
            Open
            <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        ) : (
          <span />
        )}
        <FeedbackThumbs
          compact
          answered={card.helpful}
          current={rate.isPending ? (rate.variables?.helpful ?? null) : card.helpful}
          pending={rate.isPending}
          onAnswer={(helpful) =>
            rate.mutate(
              { id: card.id, helpful },
              {
                onError: () =>
                  toast({ title: 'Your answer was not saved', description: 'Try again.' }),
              },
            )
          }
        />
      </div>
    </article>
  );
}
