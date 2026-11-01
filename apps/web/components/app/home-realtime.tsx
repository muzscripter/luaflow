'use client';

import type { ProjectDto } from '@luaflow/contracts';
import Link from 'next/link';
import { AnimatedNumber } from '@/components/dash/animated-number';
import { DashCard } from '@/components/dash/card';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/ui/misc';
import { DemoDataBadge } from '@/components/states';
import { formatNumber } from '@/lib/format';
import { useLiveStats } from './game-cards';
import { useOrg } from './org-context';

const clock = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit', hour12: false });

/** Sum of the known counts; `partial` when some game's count is missing, so the total is a floor. */
const sumOf = (values: readonly (number | null)[]) => {
  const known = values.filter((v): v is number => v !== null);
  return {
    value: known.length === 0 ? null : known.reduce((a, b) => a + b, 0),
    partial: known.length > 0 && known.length < values.length,
  };
};

/**
 * Home's Realtime rail: Roblox's public live counts for the studio's games, read every minute.
 * Never a made-up number: unknown counts show a dash, and no game shows how to add one.
 */
export function HomeRealtime({ projects }: { projects: readonly ProjectDto[] }) {
  const { org, href } = useOrg();
  const live = useLiveStats(org.id);
  const items = (live.data?.items ?? []).filter((item) =>
    projects.some((p) => p.id === item.projectId),
  );
  const top = [...items]
    .filter((item) => item.playing !== null)
    .sort((a, b) => (b.playing ?? 0) - (a.playing ?? 0))
    .slice(0, 3);
  const name = (projectId: string) => projects.find((p) => p.id === projectId)?.name ?? 'Game';
  const failed = live.isError && !live.data;
  const first = projects[0];

  const rows: { label: string; value: number | null; partial: boolean }[] = [
    { label: 'Players now', ...sumOf(items.map((i) => i.playing)) },
    { label: 'Visits, all time', ...sumOf(items.map((i) => i.visits)) },
    { label: 'Favorites', ...sumOf(items.map((i) => i.favorites)) },
  ];

  return (
    <DashCard
      title={
        <span className="flex items-center gap-2">
          Realtime
          {live.data?.isDemo ? <DemoDataBadge /> : null}
        </span>
      }
      actions={
        live.data ? (
          <span className="font-mono text-2xs text-fg-3 tabular-nums">
            {clock.format(Date.parse(live.data.fetchedAt))}
          </span>
        ) : null
      }
    >
      {projects.length === 0 ? (
        <p className="text-[13px] text-fg-2">
          No games yet ·{' '}
          <Link href={href('/experiences')} className="underline underline-offset-4">
            Add a game
          </Link>
        </p>
      ) : failed ? (
        <div className="flex items-center justify-between gap-3 text-[13px] text-fg-2">
          Couldn’t load this
          <Button size="sm" variant="secondary" onClick={() => void live.refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <div aria-live="polite" className="space-y-3">
          <dl className="space-y-2">
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex items-baseline justify-between gap-3 text-[13px]"
              >
                <dt className="text-fg-2">{row.label}</dt>
                <dd className="font-mono text-fg tabular-nums">
                  {live.isPending ? (
                    '…'
                  ) : row.value === null ? (
                    '—'
                  ) : row.partial ? (
                    <span title="Some games’ counts are missing, so this is at least the total">
                      ≥ {formatNumber(row.value)}
                      <span className="sr-only"> (some games missing)</span>
                    </span>
                  ) : (
                    <AnimatedNumber value={row.value} format={(n) => formatNumber(Math.round(n))} />
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {top.length > 1 ? (
            <ul className="space-y-1 border-t border-line pt-2 text-2xs text-fg-3">
              {top.map((item) => (
                <li key={item.projectId} className="flex justify-between gap-3">
                  <span className="truncate">{name(item.projectId)}</span>
                  <span className="font-mono tabular-nums">
                    {formatNumber(item.playing ?? 0)} playing
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex items-center justify-between gap-3 border-t border-line pt-2 text-2xs text-fg-3">
            <span className="flex items-center gap-1.5">
              <StatusDot tone={live.isFetching ? 'accent' : 'ok'} />
              Roblox public counts
            </span>
            {first ? (
              <Link
                href={href(`/experiences/${first.id}/realtime`)}
                className="text-fg-2 underline underline-offset-4 hover:text-fg"
              >
                See more
              </Link>
            ) : null}
          </div>
        </div>
      )}
    </DashCard>
  );
}
