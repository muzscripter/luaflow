'use client';

import type { GameMilestonesDto } from '@luaflow/contracts';
import { Check, Trophy } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { Sparkline } from '@/components/ui/sparkline';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { useMilestones } from '@/lib/profile';

const compact = (value: number) =>
  new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

const shortDate = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

function GameRow({ game }: { game: GameMilestonesDto }) {
  const { href } = useOrg();
  const next = game.milestones.find((milestone) => !milestone.reachedOn);
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{game.name}</p>
          <p className="text-xs text-fg-3">
            {game.tracked && game.highestPeak !== null && game.highestPeakDay
              ? `Highest we've seen: ${formatNumber(game.highestPeak)} players on ${shortDate(game.highestPeakDay)}`
              : game.universeId
                ? 'Market has no readings for this game yet.'
                : 'Not linked to a Roblox experience.'}
          </p>
        </div>
        {game.tracked ? (
          <Sparkline values={game.history.map((point) => point.peak)} width={140} height={32} />
        ) : game.universeId ? (
          <Link
            href={href(`/market/game/${game.universeId}`)}
            className="text-xs text-accent hover:underline"
          >
            Open in Market
          </Link>
        ) : null}
      </div>
      {game.tracked ? (
        <ol className="flex flex-wrap gap-2" aria-label={`Player milestones for ${game.name}`}>
          {game.milestones.map((milestone) => {
            const reached = Boolean(milestone.reachedOn);
            return (
              <li
                key={milestone.threshold}
                title={
                  milestone.reachedOn
                    ? `First reached ${shortDate(milestone.reachedOn)}`
                    : 'Not reached yet'
                }
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2 py-1 text-xs hairline',
                  reached ? 'bg-brand/15 text-accent' : 'bg-surface-2 text-fg-3',
                  milestone === next && 'border border-dashed border-line-strong',
                )}
              >
                {reached ? <Check className="size-3" aria-hidden /> : null}
                {compact(milestone.threshold)} CCU
                {milestone.reachedOn ? (
                  <span className="text-fg-3">· {shortDate(milestone.reachedOn)}</span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}
    </li>
  );
}

/** The studio's games: daily peak players this year and the player milestones they hit. */
export function GameMilestones() {
  const { org } = useOrg();
  const milestones = useMilestones(org.id);
  if (milestones.isPending) return <p className="text-sm text-fg-3">Loading milestones…</p>;
  if (milestones.isError)
    return <p className="text-sm text-fg-3">Milestones could not be loaded.</p>;
  if (milestones.data.games.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-fg-3">
        <Trophy className="size-4" aria-hidden />
        Add a game to the studio to track its player milestones.
      </p>
    );
  }
  return (
    <>
      <ul className="divide-y divide-line">
        {milestones.data.games.map((game) => (
          <GameRow key={game.projectId} game={game} />
        ))}
      </ul>
      <p className="mt-4 text-2xs text-fg-3">
        Peaks are the highest concurrent players Market recorded each day, not Roblox&apos;s
        all-time records. Game campaign budgets (allocation vs spend vs revenue) live on each
        experience&apos;s Campaigns page — not as member payouts.
      </p>
    </>
  );
}
