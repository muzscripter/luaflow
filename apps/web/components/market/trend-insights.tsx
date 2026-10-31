'use client';

import type {
  MarketGameDto,
  MarketTrendCardDto,
  MarketTrendGameDto,
  MarketTrendInsights,
  TrendStage,
} from '@luaflow/contracts';
import { Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { QueryState, PageSkeleton } from '@/components/app/query-state';
import { Sparkline } from '@/components/ui/sparkline';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { formatChange, useMarketTrendInsights } from '@/lib/market';
import {
  STAGE_LABEL,
  ageLabel,
  basisNote,
  gameGrowth,
  growthLabel,
  isEarlyTrend,
  sinceLabel,
} from '@/lib/market-trends';
import { GameImage, Growth, Stat, likePct, num } from './bits';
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
        <button
          className="mt-3 text-sm text-accent underline-offset-4 hover:underline"
          onClick={() => void query.refetch()}
        >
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
      description="Rising themes and games across tracked Roblox experiences, with daily AI trend cards written from computed stats. Public numbers only."
    >
      <QueryState query={query} loading={<PageSkeleton />}>
        {(data) => <Insights data={data} />}
      </QueryState>
    </MarketShell>
  );
}

const STAGE_TONE: Record<TrendStage, string> = {
  emerging: 'bg-brand/15 text-brand',
  growing: 'bg-ok/12 text-ok',
  peaking: 'bg-status-warn/12 text-status-warn',
  dying: 'bg-danger/10 text-danger',
};

function StageChip({ stage }: { stage: TrendStage }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center rounded-full px-2 text-2xs font-medium whitespace-nowrap',
        STAGE_TONE[stage],
      )}
    >
      {STAGE_LABEL[stage]}
    </span>
  );
}

/** A rising game: icon, name, studio, players, 7-day line, growth, likes, age and themes. */
function TrendGameCard({ game }: { game: MarketTrendGameDto }) {
  const { href } = useOrg();
  const change = game.basis === '24h' ? game.change1 : game.change7;
  return (
    <article className="group relative flex min-w-0 flex-col gap-3 rounded-xl bg-surface p-3 hairline transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-pop">
      <div className="flex items-start gap-3">
        <GameImage
          game={{ ...game, thumbnailUrl: null }}
          wide={false}
          className="size-12 shrink-0 rounded-lg"
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-medium">
            <Link
              href={href(`/market/${game.universeId}`)}
              className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline"
            >
              {game.name}
            </Link>
          </h3>
          <p className="truncate text-xs text-fg-3">{game.creatorName ?? 'Unknown studio'}</p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-full bg-ok/10 px-2 py-0.5 text-2xs">
          <Growth value={change} />
        </span>
      </div>
      <Sparkline values={game.spark} width={240} height={32} className="w-full" />
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Playing" value={num(game.playing)} />
        <Stat label="Likes" value={likePct(game)} />
        <Stat label="Age" value={ageLabel(game.createdAt)} />
      </div>
      {game.tags.length > 0 || game.foundEarly ? (
        <div className="flex flex-wrap gap-1">
          {game.foundEarly ? (
            <span className="inline-flex h-5 items-center gap-1 rounded-full bg-brand px-2 text-2xs font-medium text-white">
              <Sparkles className="size-3" aria-hidden />
              Spotted early
            </span>
          ) : null}
          {game.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex h-5 items-center rounded-full bg-surface-3 px-2 text-2xs text-fg-2"
            >
              {tag}
            </span>
          ))}
        </div>
      ) : null}
    </article>
  );
}

/** One AI trend card, drawn with the fixed component the AI picked. Its text is plain data. */
function TrendCard({ card }: { card: MarketTrendCardDto }) {
  const { href } = useOrg();
  const max = Math.max(1, ...card.series);
  const lead = card.examples[0];
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-xl bg-surface p-4 hairline">
      <div className="flex items-start gap-3">
        {lead ? (
          <GameImage
            game={{ ...lead, thumbnailUrl: null }}
            wide={false}
            className="size-11 shrink-0 rounded-lg"
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <StageChip stage={card.stage} />
            {isEarlyTrend(card) ? (
              <span className="inline-flex h-5 items-center gap-1 rounded-full bg-brand px-2 text-2xs font-medium text-white">
                <Sparkles className="size-3" aria-hidden />
                Early
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-2xs text-fg-3">{sinceLabel(card.since)}</p>
        </div>
        <span className="inline-flex shrink-0 items-center rounded-full bg-ok/10 px-2 py-0.5 text-2xs">
          <Growth value={card.change} />
        </span>
      </div>
      <div>
        <h3 className="text-sm font-medium text-fg">{card.title}</h3>
        <p className="mt-1 text-sm text-fg-2">{card.summary}</p>
      </div>
      {card.layout === 'spark' ? (
        <Sparkline values={card.series} width={320} height={48} className="w-full" />
      ) : card.layout === 'bars' ? (
        <div className="flex h-12 items-end gap-0.5" aria-hidden>
          {card.series.map((v, i) => (
            <span
              key={i}
              className="flex-1 rounded-sm bg-brand/70"
              style={{ height: `${Math.max(4, (v / max) * 100)}%` }}
            />
          ))}
        </div>
      ) : card.layout === 'stat' ? (
        <p className="font-mono text-3xl text-ok tabular-nums">{formatChange(card.change)}</p>
      ) : null}
      {card.layout === 'games' || card.layout === 'stat' ? (
        <ul className="flex flex-wrap gap-2">
          {card.examples.map((game) => (
            <li key={game.universeId}>
              <Link
                href={href(`/market/${game.universeId}`)}
                className="flex items-center gap-1.5 rounded-full bg-surface-2 py-0.5 pr-2.5 pl-0.5 text-xs hover:text-fg"
              >
                <GameImage
                  game={{ ...game, thumbnailUrl: null }}
                  wide={false}
                  className="size-5 rounded-full"
                />
                <span className="max-w-32 truncate">{game.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="truncate text-xs text-fg-3">
          {card.examples.map((game) => game.name).join(' · ')}
        </p>
      )}
      <p className="mt-auto text-xs text-fg-3">
        {growthLabel(card.change, card.basis)} · {formatNumber(card.games)} games ·{' '}
        {num(card.players)} players
      </p>
    </article>
  );
}

function Insights({ data }: { data: MarketTrendInsights }) {
  const { href } = useOrg();
  const note = basisNote(data.risingBasis, data.weeklyInDays);
  const games = (items: MarketGameDto[]) => (
    <ul className="divide-y divide-line">
      {items.map((game) => (
        <li
          key={game.universeId}
          className="flex flex-wrap items-center justify-between gap-3 py-3"
        >
          <Link
            className="flex min-w-0 items-center gap-3 text-sm text-accent hover:underline"
            href={href(`/market/games/${game.universeId}`)}
          >
            <GameImage
              game={{ ...game, thumbnailUrl: null }}
              wide={false}
              className="size-8 shrink-0 rounded-md"
            />
            <span className="truncate">{game.name}</span>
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
            {gameGrowth(game, data.weeklyInDays)}
          </span>
        </li>
      ))}
    </ul>
  );
  const grid = 'mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3';
  return (
    <div className="space-y-10">
      <div className="flex flex-wrap gap-4 text-xs text-fg-3">
        <MarketMeta isDemo={false} tracked={data.tracked} observedAt={data.observedAt} />
        <span>{formatNumber(data.freshGames)} games sampled in the past hour</span>
        <span>{note}</span>
      </div>
      {data.brief && data.brief.cards.length > 0 ? (
        <section>
          <h2 className="text-lg font-medium">Today’s trends</h2>
          <p className="mt-1 text-sm text-fg-3">
            Written by AI once a day from stats computed by shipLua; stages, dates and numbers come
            from the readings, not the AI. {data.brief.day}.
          </p>
          <div className={grid}>
            {data.brief.cards.map((card) => (
              <TrendCard key={card.theme} card={card} />
            ))}
          </div>
          {data.history.length > 0 ? (
            <div className="relative mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <caption className="mb-2 text-left text-fg-3">Day to day</caption>
                <thead>
                  <tr className="border-b border-line text-fg-3">
                    <th className="py-2 pr-4 font-medium">Day</th>
                    <th className="py-2 font-medium">Themes</th>
                  </tr>
                </thead>
                <tbody>
                  {data.history.map((day) => (
                    <tr key={day.day} className="border-b border-line">
                      <th className="py-2 pr-4 font-normal whitespace-nowrap text-fg-2">
                        {day.day}
                      </th>
                      <td className="py-2">
                        <span className="flex flex-wrap gap-2">
                          {day.themes.map((t) => (
                            <span key={t.theme} className="inline-flex items-center gap-1">
                              {t.theme}
                              <StageChip stage={t.stage} />
                            </span>
                          ))}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}
      <section>
        <h2 className="text-lg font-medium">
          {data.risingBasis === '7d' ? 'Rising this week' : 'Early signals'}
        </h2>
        <p className="mt-1 text-sm text-fg-3">
          {note} Mega games are left out; games must be new this year or updated in the last 30
          days. Ranked by opportunity score.
        </p>
        {data.rising.length ? (
          <div className={grid}>
            {data.rising.map((game) => (
              <TrendGameCard key={game.universeId} game={game} />
            ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-fg-2">
            Not enough comparable history for rising games yet.
          </p>
        )}
      </section>
      {data.themes.map((theme) => (
        <section key={theme.theme}>
          <h2 className="text-lg font-medium">Rising in {theme.theme}</h2>
          <p className="mt-1 text-sm text-fg-3">
            {growthLabel(theme.change, theme.basis)} · {formatNumber(theme.games)} games ·{' '}
            {num(theme.players)} players
          </p>
          <div className={grid}>
            {theme.top.map((game) => (
              <TrendGameCard key={game.universeId} game={game} />
            ))}
          </div>
        </section>
      ))}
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
        <h2 className="text-lg font-medium">Genre trends</h2>
        <p className="mt-1 text-sm text-fg-3">
          Sum of average players in comparable tracked games, mega games left out, not all of
          Roblox. {data.genres[0]?.basis === '24h' ? basisNote('24h', data.weeklyInDays) : ''}
        </p>
        {data.genres.length ? (
          <div className="relative mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-fg-3">
                  <th className="py-2">Genre</th>
                  <th>Games</th>
                  <th>Avg. players</th>
                  <th>{data.genres[0]?.basis === '24h' ? 'vs. yesterday' : 'vs. prior week'}</th>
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
