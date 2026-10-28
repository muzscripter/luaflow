'use client';

import type { MarketGameDto, MarketTrendInsights } from '@luaflow/contracts';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { QueryState, PageSkeleton } from '@/components/app/query-state';
import { formatNumber } from '@/lib/format';
import { formatChange, useMarketTrendInsights } from '@/lib/market';
import { MarketMeta, MarketShell } from './shell';

export function MarketTrendCard() {
  const query = useMarketTrendInsights();
  const { href } = useOrg();
  return (
    <section className="rounded-xl bg-surface p-4 hairline" aria-label="Market trend insights">
      <h2 className="text-sm font-medium">Market trend insights</h2>
      {query.isPending ? (
        <p className="mt-3 text-sm text-fg-3">Loading observations…</p>
      ) : query.isError ? (
        <button className="mt-3 text-sm text-accent" onClick={() => void query.refetch()}>
          Retry loading insights
        </button>
      ) : (
        <>
          <p className="mt-3 text-sm text-fg-2">
            {query.data.top[0]
              ? `${query.data.top[0].name}: ${formatNumber(query.data.top[0].playing ?? 0)} playing at the last reading.`
              : 'No player readings from the past hour. Insights appear as real observations arrive.'}
          </p>
          <p className="mt-2 text-xs text-fg-3">
            {formatNumber(query.data.freshGames)} fresh games · {formatNumber(query.data.tracked)}{' '}
            tracked
          </p>
        </>
      )}
      <Link
        className="mt-4 inline-block text-sm text-accent hover:underline"
        href={href('/market/insights')}
      >
        View top games and genre trends →
      </Link>
    </section>
  );
}

export function TrendInsightsPage() {
  const query = useMarketTrendInsights();
  return (
    <MarketShell
      title="Market trend insights"
      description="Observed players, visits and weekly genre changes across tracked Roblox experiences. Public numbers only."
    >
      <QueryState query={query} loading={<PageSkeleton />}>
        {(data) => <Insights data={data} />}
      </QueryState>
    </MarketShell>
  );
}

function Insights({ data }: { data: MarketTrendInsights }) {
  const { href } = useOrg();
  const games = (items: MarketGameDto[]) => (
    <ul className="divide-y divide-line">
      {items.map((game) => (
        <li
          key={game.universeId}
          className="flex flex-wrap items-center justify-between gap-3 py-3"
        >
          <Link
            className="min-w-0 text-sm text-accent hover:underline"
            href={href(`/market/games/${game.universeId}`)}
          >
            {game.name}
          </Link>
          <span className="text-right text-xs text-fg-2 tabular-nums">
            {game.playing === null
              ? 'Players unavailable'
              : `${formatNumber(game.playing)} playing`}{' '}
            ·{' '}
            {game.visits === null
              ? 'Visits unavailable'
              : `${formatNumber(game.visits)} lifetime visits`}
            <br />
            {game.change7 === null
              ? 'Weekly comparison unavailable'
              : `${formatChange(game.change7)} weekly average players`}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-4 text-xs text-fg-3">
        <MarketMeta isDemo={false} tracked={data.tracked} observedAt={data.observedAt} />
        <span>{formatNumber(data.freshGames)} games sampled in the past hour</span>
      </div>
      <section>
        <h2 className="text-lg font-medium">Top experiences by observed players</h2>
        <p className="mt-1 text-sm text-fg-3">
          Latest samples within one hour. Visits are lifetime totals, not growth.
        </p>
        {data.top.length ? (
          games(data.top)
        ) : (
          <p className="mt-4 text-sm text-fg-2">
            No fresh readings yet. Older observations are not presented as current players.
          </p>
        )}
      </section>
      <section>
        <h2 className="text-lg font-medium">Rising weekly averages</h2>
        <p className="mt-1 text-sm text-fg-3">
          This week versus the previous week, with at least 70% sample coverage. Ranked using
          Market's existing growth score, among up to 5,000 largest eligible tracked games.
        </p>
        {data.rising.length ? (
          games(data.rising)
        ) : (
          <p className="mt-4 text-sm text-fg-2">
            Not enough comparable history for rising games yet.
          </p>
        )}
      </section>
      <section>
        <h2 className="text-lg font-medium">Genre trends</h2>
        <p className="mt-1 text-sm text-fg-3">
          Sum of weekly average players in comparable tracked games, not all of Roblox. Games must
          have at least 70% coverage and a reading within 24 hours.
        </p>
        {data.genres.length ? (
          <div className="relative mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-fg-3">
                  <th className="py-2">Genre</th>
                  <th>Games</th>
                  <th>Weekly avg. players</th>
                  <th>vs. prior week</th>
                </tr>
              </thead>
              <tbody>
                {data.genres.map((g) => (
                  <tr className="border-b border-line" key={g.genre}>
                    <th className="py-3 font-medium">{g.genre}</th>
                    <td>{formatNumber(g.games)}</td>
                    <td>{formatNumber(Math.round(g.avg7))}</td>
                    <td>{formatChange(g.change7)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-fg-2">
            Genre comparisons need more observed history. No trend is inferred from missing data.
          </p>
        )}
      </section>
    </div>
  );
}
