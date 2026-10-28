'use client';

import type { MarketCardDto } from '@luaflow/contracts';
import { GitCompareArrows, Lightbulb, Plus, Scale, Trophy, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { EmptyState } from '@/components/states';
import { Input } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { COMPARE_MAX, useCompareSet } from '@/lib/market-compare';
import {
  MOMENTUM_LABEL,
  isRobloxLink,
  useMarketCompare,
  useMarketFinder,
  useRobloxSearch,
} from '@/lib/market';
import { errorText } from '@/components/analytics/dialog';
import { GameImage, Growth, formatDay, likePct, num } from './bits';
import { compareInsights } from '@/lib/market-insights';
import { PlayerChart } from './player-chart';
import { useOpenRobloxLink } from './roblox-search';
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
            {games.length === 1 ? (
              <p className="rounded-lg bg-surface px-3 py-2.5 text-sm text-fg-2 hairline">
                Add one more game above to see them head to head.
              </p>
            ) : (
              <HeadToHead games={games.map(({ game }) => game)} />
            )}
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
  const [settled, setSettled] = useState('');
  const openLink = useOpenRobloxLink();
  const term = q.trim();
  // Wait for typing to pause before asking Roblox; tracked results stay instant.
  useEffect(() => {
    const t = setTimeout(() => setSettled(term), 450);
    return () => clearTimeout(t);
  }, [term]);
  const results = useMarketFinder(
    new URLSearchParams({ q: term, sort: 'popularity', pageSize: '8' }).toString(),
  );
  const tracked = term
    ? (results.data?.games ?? []).filter((g) => !exclude.includes(g.universeId))
    : [];
  const link = isRobloxLink(term);
  const roblox = useRobloxSearch(
    settled,
    !link && settled === term && results.isSuccess && tracked.length === 0,
  );
  const list =
    tracked.length > 0
      ? tracked
      : (roblox.data?.games ?? []).filter((g) => !exclude.includes(g.universeId));
  const pick = (id: string) => {
    onAdd(id);
    setQ('');
    setOpen(false);
  };
  return (
    <div className="relative w-72">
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
        onKeyDown={(e) => {
          if (e.key === 'Enter' && link) {
            e.preventDefault();
            openLink.open(term, pick);
          }
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Add a game: name or Roblox link"
        aria-label="Add a game to compare by name or Roblox link"
        className="h-8 rounded-full pl-8"
      />
      {open && term ? (
        <div className="absolute z-30 mt-1 w-80 overflow-hidden rounded-md bg-surface-2 p-1 shadow-pop hairline">
          {link ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => openLink.open(term, pick)}
              disabled={openLink.pending}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-3 disabled:opacity-60"
            >
              <Plus className="size-3.5 text-fg-3" aria-hidden />
              {openLink.pending ? 'Loading from Roblox…' : 'Add the game at this link'}
            </button>
          ) : list.length > 0 ? (
            <ul>
              {tracked.length === 0 ? (
                <li className="px-2 py-1 text-2xs text-fg-3">From Roblox search</li>
              ) : null}
              {list.map((g) => (
                <li key={g.universeId}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(g.universeId)}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-3"
                  >
                    <GameImage game={g} wide={false} className="size-6 rounded" />
                    <span className="min-w-0 flex-1 truncate">{g.name}</span>
                    <span className="font-mono text-xs text-fg-3">{num(g.playing)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-1.5 text-xs text-fg-3">
              {roblox.isFetching || results.isFetching || settled !== term
                ? 'Searching…'
                : roblox.isError
                  ? errorText(roblox.error)
                  : 'No games found.'}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** How many comparable metrics each game leads. */
function leads(games: MarketCardDto[]) {
  const wins = new Map<string, number>(games.map((g) => [g.universeId, 0]));
  let rows = 0;
  for (const m of METRICS) {
    if (!m.better) continue;
    const values = games.map((g) => m.value(g));
    const present = values.filter((v): v is number => v !== null);
    if (present.length < 2) continue;
    rows += 1;
    const best = m.better === 'higher' ? Math.max(...present) : Math.min(...present);
    games.forEach((g, i) => {
      if (values[i] === best) wins.set(g.universeId, (wins.get(g.universeId) ?? 0) + 1);
    });
  }
  return { wins, rows };
}

/** The answer first: each game's headline numbers, who leads, how they differ, what to do. */
function HeadToHead({ games }: { games: MarketCardDto[] }) {
  const { href } = useOrg();
  const { wins, rows } = leads(games);
  const top = Math.max(...wins.values());
  const insights = compareInsights(games);
  return (
    <section aria-labelledby="head-to-head" className="space-y-4">
      <h2 id="head-to-head" className="flex items-center gap-1.5 text-base font-semibold">
        <Scale className="size-4 text-brand" aria-hidden /> Head to head
      </h2>
      <div
        className="grid grid-cols-2 gap-3 lg:grid-cols-[repeat(var(--cols),minmax(0,1fr))]"
        style={{ '--cols': games.length } as CSSProperties}
      >
        {games.map((g) => {
          const won = wins.get(g.universeId) ?? 0;
          return (
            <article
              key={g.universeId}
              className={cn(
                'min-w-0 overflow-hidden rounded-xl bg-surface hairline',
                rows > 0 && won === top && 'ring-1 ring-brand/60',
              )}
            >
              <div className="relative aspect-[16/7] bg-surface-3">
                <GameImage game={g} className="size-full" />
                {rows > 0 ? (
                  <span
                    className={cn(
                      'absolute top-2 left-2 inline-flex h-6 items-center gap-1 rounded-full px-2 text-2xs font-medium',
                      won === top ? 'bg-brand text-white' : 'bg-black/60 text-white',
                    )}
                  >
                    {won === top ? <Trophy className="size-3" aria-hidden /> : null}
                    Leads {won} of {rows}
                  </span>
                ) : null}
              </div>
              <div className="space-y-3 p-3">
                <Link
                  href={href(`/market/${g.universeId}`)}
                  className="block truncate text-sm font-medium hover:underline"
                >
                  {g.name}
                </Link>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div>
                    <dt className="text-fg-3">Playing now</dt>
                    <dd className="font-mono text-lg tabular-nums">{num(g.playing)}</dd>
                  </div>
                  <div>
                    <dt className="text-fg-3">7 days</dt>
                    <dd className="text-lg">
                      <Growth value={g.change7} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-fg-3">Avg players, 7d</dt>
                    <dd className="font-mono tabular-nums">{num(g.avg7)}</dd>
                  </div>
                  <div>
                    <dt className="text-fg-3">Likes</dt>
                    <dd className="font-mono tabular-nums">{likePct(g)}</dd>
                  </div>
                </dl>
              </div>
            </article>
          );
        })}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl bg-surface p-4 hairline">
          <h3 className="mb-2 text-sm font-medium">How they differ</h3>
          {insights.differences.length ? (
            <ul className="space-y-1.5 text-sm text-fg-2">
              {insights.differences.map((d) => (
                <li key={d} className="flex gap-2">
                  <span className="mt-2 size-1 shrink-0 rounded-full bg-fg-3" aria-hidden />
                  {d}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-fg-3">
              Not enough readings yet to compare these games. Differences show up as history builds.
            </p>
          )}
        </div>
        <div className="rounded-xl bg-surface p-4 hairline">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-medium">
            <Lightbulb className="size-4 text-brand" aria-hidden /> What to do next
          </h3>
          <ol className="list-decimal space-y-1.5 pl-4 text-sm text-fg-2">
            {insights.recommendations.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
