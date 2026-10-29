'use client';

import { MARKET_STUDIO_SORTS, type MarketStudioCardDto } from '@luaflow/contracts';
import { Building2, ExternalLink, Search } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { LazyTrendChart as TrendChart } from '@/components/dash/charts/lazy-trend-chart';
import { ToggleGroup } from '@/components/dash/toggle-group';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { formatCompact } from '@/lib/format';
import { useMarketStudio, useMarketStudios } from '@/lib/market';
import { GameImage, Growth, formatDay, num } from './bits';
import { GameCard } from './game-card';
import { MarketMeta, MarketShell, Pager } from './shell';

type StudioSort = (typeof MARKET_STUDIO_SORTS)[number];
const SORT_LABEL: Record<StudioSort, string> = {
  players: 'Most players',
  growth: 'Biggest gainers',
  drops: 'Biggest drops',
  games: 'Most games',
  new: 'Newly discovered',
};

/** Roblox creators and groups, ranked by the players across their tracked games. */
export function StudiosPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { href } = useOrg();
  const sort = (MARKET_STUDIO_SORTS as readonly string[]).includes(params.get('sort') ?? '')
    ? (params.get('sort') as StudioSort)
    : 'players';
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1);
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);
  const query = new URLSearchParams({ sort, page: String(page) });
  if (q) query.set('q', q);
  const studios = useMarketStudios(query.toString());
  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in changes)) next.delete('page');
    router.replace(`${href('/market/studios')}?${next.toString()}`, { scroll: false });
  };
  const data = studios.data;
  return (
    <MarketShell
      title="Studios"
      description="Roblox creators and groups behind tracked games: total players, how many experiences, and which way they are heading."
      meta={data ? <MarketMeta isDemo={data.isDemo} /> : null}
      filters={
        <div className="flex flex-wrap items-center gap-2">
          <form
            role="search"
            className="relative w-full sm:w-72"
            onSubmit={(e) => {
              e.preventDefault();
              go({ q: draft.trim() || null });
            }}
          >
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-3"
              aria-hidden
            />
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Search studios"
              aria-label="Search studios"
              className="pl-8"
            />
          </form>
          <ToggleGroup
            label="Sort studios"
            value={sort}
            onChange={(s) => go({ sort: s === 'players' ? null : s })}
            options={MARKET_STUDIO_SORTS.map((s) => ({ value: s, label: SORT_LABEL[s] }))}
          />
        </div>
      }
    >
      {studios.isPending ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-36 animate-pulse rounded-xl bg-surface hairline" />
          ))}
        </div>
      ) : studios.isError ? (
        <EmptyState icon={Building2} title="Studios could not be loaded">
          {studios.error.message}
        </EmptyState>
      ) : data && data.studios.length === 0 ? (
        <EmptyState icon={Building2} title={q ? 'No studio matches that search' : 'No studios yet'}>
          {sort === 'growth' || sort === 'drops'
            ? 'Gainers and drops need a comparable week of readings for 100+ players.'
            : 'Studios appear as their games are tracked.'}
        </EmptyState>
      ) : data ? (
        <div className={cn('space-y-4 pb-16', studios.isPlaceholderData && 'opacity-60')}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.studios.map((s, i) => (
              <StudioCard
                key={`${s.type}:${s.creatorId}`}
                studio={s}
                rank={(page - 1) * data.pageSize + i + 1}
              />
            ))}
          </div>
          <Pager
            page={data.page}
            total={data.total}
            pageSize={data.pageSize}
            onPage={(p) => go({ page: p === 1 ? null : String(p) })}
          />
        </div>
      ) : null}
    </MarketShell>
  );
}

function StudioCard({ studio, rank }: { studio: MarketStudioCardDto; rank: number }) {
  const { href } = useOrg();
  return (
    <article className="group relative rounded-xl bg-surface p-4 hairline transition-shadow hover:shadow-pop">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-2xs text-fg-3">#{rank}</p>
          <h3 className="truncate text-sm font-medium">
            <Link
              href={href(`/market/studios/${studio.type}/${studio.creatorId}`)}
              className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline"
            >
              {studio.name}
            </Link>
          </h3>
          <p className="text-xs text-fg-3">
            {studio.type === 'Group' ? 'Group' : 'Creator'} · {studio.games}{' '}
            {studio.games === 1 ? 'experience' : 'experiences'} · found{' '}
            {formatDay(studio.firstSeenAt)}
          </p>
        </div>
        <div className="text-right">
          <p className="font-mono text-base tabular-nums">{num(studio.avg7 || studio.playing)}</p>
          <p className="text-2xs text-fg-3">{studio.avg7 ? 'avg players' : 'playing'}</p>
          <Growth value={studio.change7} className="text-xs" />
        </div>
      </div>
      <div className="mt-3 flex gap-1.5">
        {studio.top.map((g) => (
          <div key={g.universeId} className="min-w-0 flex-1">
            <GameImage
              game={{ ...g, thumbnailUrl: null }}
              wide={false}
              className="aspect-square w-full rounded-lg"
            />
            <p className="mt-1 truncate text-2xs text-fg-3">{g.name}</p>
          </div>
        ))}
        {Array.from({ length: Math.max(0, 3 - studio.top.length) }, (_, i) => (
          <div key={i} className="flex-1" />
        ))}
      </div>
    </article>
  );
}

/** One studio: its tracked games, total players over time and growth. */
export function StudioProfilePage() {
  const { type, creatorId } = useParams<{ type: string; creatorId: string }>();
  const studio = useMarketStudio(type, creatorId);
  const { href } = useOrg();
  return (
    <QueryState query={studio} notFound="No tracked games from this creator.">
      {(d) => (
        <MarketShell
          title={d.studio.name}
          crumbs={[{ label: 'Studios', href: href('/market/studios') }]}
          description={`${d.studio.type === 'Group' ? 'Roblox group' : 'Roblox creator'} with ${d.studio.games} tracked ${d.studio.games === 1 ? 'experience' : 'experiences'}.`}
          meta={<MarketMeta isDemo={d.isDemo} />}
          actions={
            <Button asChild variant="outline" size="sm">
              <a href={d.url} target="_blank" rel="noreferrer">
                Open on Roblox <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </Button>
          }
        >
          <div className="space-y-6 pb-16">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ['Playing now', num(d.studio.playing)],
                  ['Average players, 7 days', num(d.studio.avg7)],
                  ['Change vs last week', <Growth key="c" value={d.studio.change7} />],
                  ['First discovered', formatDay(d.studio.firstSeenAt)],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-surface p-3 hairline">
                  <dt className="text-xs text-fg-3">{k}</dt>
                  <dd className="mt-1 font-mono text-lg tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            <section className="rounded-xl bg-surface p-4 hairline">
              <h2 className="mb-1 text-sm font-medium">Players across tracked games</h2>
              <p className="mb-3 text-2xs text-fg-3">
                Sum of daily averages for the games we track, last 90 days. A step up can mean a
                game joined tracking, not only growth.
              </p>
              {d.daily.length > 1 ? (
                <TrendChart
                  series={[
                    {
                      id: 'total',
                      label: 'Players',
                      points: d.daily.map((p) => ({ date: p.day, value: p.avg })),
                    },
                  ]}
                  kind="area"
                  height={220}
                  format={(v) => `${formatCompact(Math.round(v))} players`}
                  label="Studio players over time"
                />
              ) : (
                <p className="py-8 text-center text-xs text-fg-3">History is still building.</p>
              )}
            </section>
            <section>
              <h2 className="mb-3 text-base font-semibold">Experiences</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {d.games.map((g) => (
                  <GameCard key={g.universeId} game={g} />
                ))}
              </div>
            </section>
          </div>
        </MarketShell>
      )}
    </QueryState>
  );
}
