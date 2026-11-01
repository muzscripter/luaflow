'use client';

import type { InsightSignalDto, InsightsOverviewDto, ProjectDto } from '@luaflow/contracts';
import { Sparkles, Sun } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { useOrg } from '@/components/app/org-context';
import { useShellLayout } from '@/components/app/shell-layout';
import { DashCard, Skeleton } from '@/components/dash';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useAgentBoards } from '@/lib/agent-team';
import { cn } from '@/lib/cn';
import {
  gameBrief,
  greeting,
  pickToday,
  todayPrompt,
  type BriefTone,
  type GameBrief,
} from '@/lib/morning-brief';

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
 * The first thing on Home: up to three plain lines per game and one "Do this today" button.
 * Lines come only from stored numbers, update signals and the Agents' board; a game with nothing
 * to say gets one honest line instead of filler.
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
  const shell = useShellLayout();
  const games = projects.slice(0, MAX_GAMES);
  const ids = useMemo(() => games.map((g) => g.id), [games]);
  const boards = useAgentBoards(org.id, ids, can('agent.read'));
  const now = Date.now();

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
  const canAsk = can('agent.run.create');
  const busy = (loading || boards.pending) && briefs.every((b) => b.lines.length === 0);

  return (
    <DashCard
      title={
        <span className="flex items-center gap-2">
          <Sun aria-hidden className="size-3.5 text-brand" />
          {greeting(new Date(now))}
          {briefs.some((b) => b.isMock) ? <DemoDataBadge label="Demo numbers" /> : null}
        </span>
      }
      actions={
        today && canAsk ? (
          <Button size="sm" variant="brand" onClick={() => shell.askAgent(todayPrompt(today))}>
            <Sparkles aria-hidden className="size-3.5" />
            Do this today
          </Button>
        ) : null
      }
    >
      {busy ? (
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
                    Nothing new overnight. Numbers show up here once Roblox reports a week.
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
          {projects.length > MAX_GAMES ? (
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
