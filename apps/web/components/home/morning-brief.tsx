'use client';

import type { InsightSignalDto, InsightsOverviewDto, ProjectDto } from '@luaflow/contracts';
import { Sparkles, Sun } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { useOrg } from '@/components/app/org-context';
import { useAskBrain } from '@/components/ai/use-ask-brain';
import { DashCard, Skeleton } from '@/components/dash';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useAgentBoards } from '@/lib/agent-team';
import { cn } from '@/lib/cn';
import { SHOWN_CARDS, useHomeInsights } from '@/lib/home-insights';
import {
  gameBrief,
  greeting,
  pickToday,
  todayPrompt,
  type BriefTone,
  type GameBrief,
} from '@/lib/morning-brief';
import { TodayInsights, TodayInsightsError, TodayInsightsLoading } from './today-insights';

/** The brief stays short: three games at most, the rest are one click away. */
const MAX_GAMES = 3;

const DOT: Record<BriefTone, string> = {
  good: 'bg-ok',
  watch: 'bg-status-warn',
  fix: 'bg-danger',
  neutral: 'bg-fg-4',
};

const TONE_WORD: Record<BriefTone, string> = {
  good: 'Good',
  watch: 'Watch',
  fix: 'Fix',
  neutral: 'Note',
};

/**
 * The first thing on Home: today's insight cards (written once a day from stored data) and one
 * "Do this today" button. Before there are cards, up to three plain lines per game from stored
 * numbers, update signals and the Agents' board; a game with nothing to say gets one honest line.
 * The cards replace the number and update lines, never the Agents' lines.
 */
export function MorningBrief({
  projects,
  overviews,
  signals,
  loading,
}: {
  projects: readonly ProjectDto[];
  overviews: readonly InsightsOverviewDto[];
  signals: readonly InsightSignalDto[];
  loading: boolean;
}) {
  const { org, href, can } = useOrg();
  const ask = useAskBrain();
  const games = projects.slice(0, MAX_GAMES);
  const ids = useMemo(() => games.map((g) => g.id), [games]);
  const boards = useAgentBoards(org.id, ids, can('agent.read'));
  const canAnalytics = can('analytics.read');
  const insights = useHomeInsights(org.id, canAnalytics);
  const now = Date.now();
  const gameIds = new Set(projects.map((p) => p.id));
  const cards = (insights.data?.cards ?? [])
    .filter((card) => gameIds.has(card.project.id))
    .slice(0, SHOWN_CARDS);

  const briefs: GameBrief[] = games.map((game) =>
    gameBrief({
      projectId: game.id,
      name: game.name,
      overview: overviews.find((o) => o.project.id === game.id) ?? null,
      signals,
      board: boards.byProject.get(game.id) ?? null,
      now,
    }),
  );
  const today = pickToday(briefs);
  const busy = (loading || boards.pending) && briefs.every((b) => b.lines.length === 0);
  const cardsLoading = canAnalytics && insights.isPending;
  // With cards up, the per-game lines keep only what the cards don't cover: the Agents' notes.
  const agentLines = briefs.flatMap((brief) =>
    brief.lines
      .filter((line) => line.id.startsWith('board:') || line.id === 'plan')
      .map((line) => ({ ...line, game: brief.name, key: `${brief.projectId}:${line.id}` })),
  );

  return (
    <DashCard
      title={
        <span className="flex items-center gap-2">
          <Sun aria-hidden className="size-3.5 text-brand" />
          {greeting(new Date(now))}
          {briefs.some((b) => b.isMock) || cards.some((c) => c.isMock) ? (
            <DemoDataBadge label="Demo numbers" />
          ) : null}
        </span>
      }
      actions={
        today && ask ? (
          <Button size="sm" variant="brand" onClick={() => ask(todayPrompt(today))}>
            <Sparkles aria-hidden className="size-3.5" />
            Do this today
          </Button>
        ) : null
      }
    >
      {cards.length === 0 && busy ? (
        <div className="space-y-2" aria-busy="true" aria-label="Writing your brief">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      ) : (
        <div className="space-y-3">
          {today ? (
            <p className="rounded-md bg-surface-2 px-3 py-2 text-[13px] text-fg">
              <span className="text-fg-3">Today · {today.game.name}: </span>
              {today.text}
              <span className="text-fg-3"> (planned by {today.by})</span>
            </p>
          ) : null}
          {insights.isError ? <TodayInsightsError onRetry={() => void insights.refetch()} /> : null}
          {cardsLoading ? (
            <TodayInsightsLoading />
          ) : cards.length > 0 ? (
            <>
              <TodayInsights
                cards={cards}
                day={insights.data?.day ?? null}
                today={new Date(now).toISOString().slice(0, 10)}
              />
              {agentLines.length > 0 ? (
                <ul className="space-y-1">
                  {agentLines.map((line) => (
                    <li key={line.key} className="flex items-start gap-2 text-[13px] text-fg-2">
                      <span
                        aria-hidden
                        className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', DOT[line.tone])}
                      />
                      <span className="sr-only">{TONE_WORD[line.tone]}: </span>
                      <span className="min-w-0">
                        <span className="text-fg-3">{line.game}: </span>
                        {line.text}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <ul className="space-y-3">
              {briefs.map((brief) => (
                <li key={brief.projectId} className="min-w-0">
                  <Link
                    href={href(`/experiences/${brief.projectId}`)}
                    className="text-[13px] font-medium text-fg hover:underline"
                  >
                    {brief.name}
                  </Link>
                  {brief.lines.length === 0 ? (
                    <p className="mt-0.5 text-xs text-fg-3">
                      No numbers yet. They show up here once Roblox reports a week.
                    </p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {brief.lines.map((line) => (
                        <li key={line.id} className="flex items-start gap-2 text-[13px] text-fg-2">
                          <span
                            aria-hidden
                            className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', DOT[line.tone])}
                          />
                          <span className="sr-only">{TONE_WORD[line.tone]}: </span>
                          <span className="min-w-0">{line.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
          {cards.length === 0 && projects.length > MAX_GAMES ? (
            <p className="text-2xs text-fg-3">
              {projects.length - MAX_GAMES} more{' '}
              {projects.length - MAX_GAMES === 1 ? 'game' : 'games'} on{' '}
              <Link href={href('/experiences')} className="underline underline-offset-4">
                Games
              </Link>
              .
            </p>
          ) : null}
        </div>
      )}
    </DashCard>
  );
}
