'use client';

import type { MarketCardDto } from '@luaflow/contracts';
import { GitCompareArrows, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { EmptyState } from '@/components/states';
import { Input } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { COMPARE_MAX, useCompareSet } from '@/lib/market-compare';
import { MOMENTUM_LABEL, useMarketCompare, useMarketFinder } from '@/lib/market';
import { GameImage, Growth, formatDay, likePct, num } from './bits';
import { PlayerChart } from './player-chart';
import { MarketShell } from './shell';

interface Metric {
  label: string;
  value: (g: MarketCardDto) => number | null;
  render: (g: MarketCardDto) => ReactNode;
  /** Which way is better, for highlighting the leader. */
  better?: 'higher' | 'lower';
}

const METRICS: Metric[] = [
  {
    label: 'Playing now',
    value: (g) => g.playing,
    render: (g) => num(g.playing),
    better: 'higher',
  },
  { label: '7-day average', value: (g) => g.avg7, render: (g) => num(g.avg7), better: 'higher' },
  {
    label: 'Growth, 24 hours',
    value: (g) => g.change1,
    render: (g) => <Growth value={g.change1} />,
    better: 'higher',
  },
  {
    label: 'Growth, 7 days',
    value: (g) => g.change7,
    render: (g) => <Growth value={g.change7} />,
    better: 'higher',
  },
  {
    label: 'Growth, 30 days',
    value: (g) => g.change30,
    render: (g) => <Growth value={g.change30} />,
    better: 'higher',
  },
  {
    label: 'Highest we read',
    value: (g) => g.peakPlaying,
    render: (g) => num(g.peakPlaying),
    better: 'higher',
  },
  {
    label: 'Now vs highest',
    value: (g) => (g.playing !== null && g.peakPlaying ? g.playing / g.peakPlaying : null),
    render: (g) =>
      g.playing !== null && g.peakPlaying
        ? `${Math.round((g.playing / g.peakPlaying) * 100)}%`
        : '—',
    better: 'higher',
  },
  { label: 'Total visits', value: (g) => g.visits, render: (g) => num(g.visits), better: 'higher' },
  {
    label: 'Visits this week',
    value: (g) => g.visitsGain7,
    render: (g) => num(g.visitsGain7),
    better: 'higher',
  },
  { label: 'Likes', value: (g) => g.likeRatio, render: (g) => likePct(g), better: 'higher' },
  {
    label: 'Votes',
    value: (g) => (g.upVotes ?? 0) + (g.downVotes ?? 0),
    render: (g) => num((g.upVotes ?? 0) + (g.downVotes ?? 0)),
  },
  {
    label: 'Favorites',
    value: (g) => g.favorites,
    render: (g) => num(g.favorites),
    better: 'higher',
  },
  {
    label: 'Opportunity score',
    value: (g) => g.opportunity,
    render: (g) => (g.opportunity === null ? '—' : Math.round(g.opportunity)),
    better: 'higher',
  },
  {
    label: 'Momentum',
    value: () => null,
    render: (g) => (g.momentum ? MOMENTUM_LABEL[g.momentum] : '—'),
  },
  { label: 'Created', value: () => null, render: (g) => formatDay(g.createdAt) },
  { label: 'First tracked', value: () => null, render: (g) => formatDay(g.firstSeenAt) },
  { label: 'Server size', value: () => null, render: (g) => g.maxPlayers ?? '—' },
];

/** Side-by-side comparison of up to four games, on one chart with one shared range. */
export function ComparePage() {
  const params = useSearchParams();
  const router = useRouter();
  const { href } = useOrg();
  const compare = useCompareSet();
  const fromUrl = (params.get('ids') ?? '').split(',').filter((v) => /^\d{1,19}$/.test(v));
  const ids = (fromUrl.length ? fromUrl : compare.ids).slice(0, COMPARE_MAX);
  const key = ids.join(',');
  // Keep the tray and the link in step: a shared link becomes this browser's selection.
  useEffect(() => {
    if (fromUrl.length && fromUrl.join(',') !== compare.ids.join(',')) compare.set(fromUrl);
  }, [key]);
  const data = useMarketCompare(ids);
  const setIds = (next: string[]) => {
    compare.set(next);
    router.replace(
      next.length ? `${href('/market/compare')}?ids=${next.join(',')}` : href('/market/compare'),
      {
        scroll: false,
      },
    );
  };
  const games = data.data?.games ?? [];
  return (
    <MarketShell
      title="Compare games"
      description="Up to four games side by side, with aligned chart ranges and the same metrics for each. Add games here or from any card's menu."
    >
      <div className="space-y-5 pb-16">
        <div className="flex flex-wrap items-center gap-2">
          {games.map(({ game }) => (
            <span
              key={game.universeId}
              className="inline-flex h-8 items-center gap-2 rounded-full bg-surface py-1 pr-1.5 pl-1 text-sm hairline"
            >
              <GameImage game={game} wide={false} className="size-6 rounded-full" />
              <Link
                href={href(`/market/${game.universeId}`)}
                className="max-w-48 truncate hover:underline"
              >
                {game.name}
              </Link>
              <button
                type="button"
                onClick={() => setIds(ids.filter((v) => v !== game.universeId))}
                aria-label={`Remove ${game.name}`}
                className="rounded-full p-0.5 text-fg-3 hover:bg-surface-3 hover:text-fg"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </span>
          ))}
          {ids.length < COMPARE_MAX ? (
            <AddGame onAdd={(id) => setIds([...ids.filter((v) => v !== id), id])} exclude={ids} />
          ) : null}
        </div>
        {ids.length === 0 ? (
          <EmptyState icon={GitCompareArrows} title="Pick games to compare">
            Search above, or choose “Add to compare” from any game card&apos;s menu.
          </EmptyState>
        ) : data.isPending ? (
          <div className="h-80 animate-pulse rounded-xl bg-surface hairline" aria-busy="true" />
        ) : (
          <>
            <section className="rounded-xl bg-surface p-4 hairline">
              <h2 className="mb-3 text-sm font-medium">Players over time</h2>
              <PlayerChart
                sources={games.map(({ game, daily }) => ({
                  id: game.universeId,
                  label: game.name,
                  daily,
                }))}
                defaultRange="30d"
                showStats={false}
              />
            </section>
            <div className="overflow-x-auto rounded-xl bg-surface hairline">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-line">
                    <th className="w-44 px-3 py-2 text-left text-xs font-medium text-fg-3">
                      Metric
                    </th>
                    {games.map(({ game }) => (
                      <th
                        key={game.universeId}
                        className="px-3 py-2 text-right text-xs font-medium"
                      >
                        <span className="block truncate">{game.name}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {METRICS.map((m) => {
                    const values = games.map(({ game }) => m.value(game));
                    const present = values.filter((v): v is number => v !== null);
                    const best =
                      m.better && present.length > 1
                        ? m.better === 'higher'
                          ? Math.max(...present)
                          : Math.min(...present)
                        : null;
                    return (
                      <tr key={m.label} className="border-b border-line last:border-b-0">
                        <th
                          scope="row"
                          className="px-3 py-2 text-left text-xs font-normal text-fg-2"
                        >
                          {m.label}
                        </th>
                        {games.map(({ game }, i) => (
                          <td
                            key={game.universeId}
                            className={cn(
                              'px-3 py-2 text-right font-mono text-[13px] tabular-nums',
                              best !== null && values[i] === best && 'bg-brand/8 font-semibold',
                            )}
                          >
                            {m.render(game)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-fg-3">
              Highlighted cells lead their row. Growth compares average players with the period
              before.
            </p>
          </>
        )}
      </div>
    </MarketShell>
  );
}

function AddGame({ onAdd, exclude }: { onAdd: (id: string) => void; exclude: string[] }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const term = q.trim();
  const results = useMarketFinder(
    new URLSearchParams({ q: term, sort: 'popularity', pageSize: '8' }).toString(),
  );
  const list = term
    ? (results.data?.games ?? []).filter((g) => !exclude.includes(g.universeId))
    : [];
  return (
    <div className="relative w-64">
      <Plus
        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-3"
        aria-hidden
      />
      <Input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Add a game"
        aria-label="Add a game to compare"
        className="h-8 rounded-full pl-8"
      />
      {open && list.length > 0 ? (
        <ul className="absolute z-30 mt-1 w-80 overflow-hidden rounded-md bg-surface-2 p-1 shadow-pop hairline">
          {list.map((g) => (
            <li key={g.universeId}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onAdd(g.universeId);
                  setQ('');
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-3"
              >
                <GameImage game={g} wide={false} className="size-6 rounded" />
                <span className="min-w-0 flex-1 truncate">{g.name}</span>
                <span className="font-mono text-xs text-fg-3">{num(g.playing)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
