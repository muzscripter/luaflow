'use client';

import type { MarketIntelDto, MarketReasonDto } from '@luaflow/contracts';
import {
  ArrowDownRight,
  ArrowUpRight,
  ExternalLink,
  Flag,
  GitCompareArrows,
  Minus,
} from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { cn } from '@/lib/cn';
import { formatNumber, timeAgo } from '@/lib/format';
import { COMPARE_MAX, useCompareSet } from '@/lib/market-compare';
import { MARKET_LIST_INFO, useMarketIntel } from '@/lib/market';
import { GameImage, Growth, MomentumChip, formatDay, num } from './bits';
import { GameCard } from './game-card';
import { ContactCard, EstimatesCard } from './game-profile';
import { PlayerChart } from './player-chart';
import { SaveButton } from './save-button';
import { MarketMeta, MarketShell } from './shell';

const CHART_LABEL: Record<string, string> = {
  'top-trending': MARKET_LIST_INFO['chart-trending'].label,
  'up-and-coming': MARKET_LIST_INFO['chart-up-and-coming'].label,
  'top-earning': MARKET_LIST_INFO['chart-top-earning'].label,
  'top-playing-now': MARKET_LIST_INFO['chart-top-playing'].label,
};

export const PART_LABEL: Record<string, string> = {
  growth: 'Weekly growth',
  acceleration: 'Last 24 hours',
  headroom: 'Room to grow',
  freshness: 'New game',
  engagement: 'Likes',
  visits: 'Visit growth',
};

/** One game's intelligence page: numbers, history, why it surfaced, milestones and rivals. */
export function GameIntelPage({ universeId }: { universeId: string }) {
  const intel = useMarketIntel(universeId);
  return (
    <QueryState query={intel} notFound="This game is not tracked, or Roblox no longer lists it.">
      {(d) => <Intel d={d} />}
    </QueryState>
  );
}

function Intel({ d }: { d: MarketIntelDto }) {
  const { href } = useOrg();
  const g = d.game;
  const compare = useCompareSet();
  const toast = useToast();
  const inCompare = compare.has(g.universeId);
  const votes = (g.upVotes ?? 0) + (g.downVotes ?? 0);
  const studioHref =
    g.creatorId && g.creatorType ? href(`/market/studios/${g.creatorType}/${g.creatorId}`) : null;
  return (
    <MarketShell
      title={g.name}
      crumbs={[{ label: 'Market', href: href('/market') }]}
      meta={<MarketMeta isDemo={d.isDemo} observedAt={g.sampledAt} />}
    >
      <div className="space-y-6 pb-16">
        <section className="grid gap-5 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
          <div className="relative aspect-video overflow-hidden rounded-xl bg-surface-3 hairline">
            <GameImage game={g} className="size-full" />
          </div>
          <div className="min-w-0 space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <MomentumChip momentum={g.momentum} />
                {g.foundEarly ? (
                  <span className="inline-flex h-5 items-center rounded-full bg-brand px-2 text-2xs font-medium text-white">
                    Found early
                  </span>
                ) : null}
                {[g.genre, g.subgenre].filter(Boolean).map((t) => (
                  <Link
                    key={t}
                    href={`${href('/market/finder')}?${t === g.genre ? 'genre' : 'subgenre'}=${encodeURIComponent(t ?? '')}`}
                    className="inline-flex h-5 items-center rounded-full bg-surface-2 px-2 text-2xs text-fg-2 hairline hover:text-fg"
                  >
                    {t}
                  </Link>
                ))}
              </div>
              <p className="text-sm text-fg-2">
                by{' '}
                {studioHref ? (
                  <Link href={studioHref} className="font-medium text-fg hover:underline">
                    {g.creatorName}
                  </Link>
                ) : (
                  (g.creatorName ?? 'unknown creator')
                )}
                {g.creatorType ? (
                  <span className="text-fg-3">
                    {' '}
                    · {g.creatorType === 'Group' ? 'Group' : 'User'}
                  </span>
                ) : null}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <SaveButton universeId={g.universeId} name={g.name} variant="button" />
              <Button
                variant={inCompare ? 'secondary' : 'outline'}
                onClick={() => {
                  if (!inCompare && compare.ids.length >= COMPARE_MAX) {
                    toast({ title: `Compare up to ${COMPARE_MAX} games` });
                    return;
                  }
                  compare.toggle(g.universeId);
                }}
                aria-pressed={inCompare}
              >
                <GitCompareArrows aria-hidden />
                {inCompare ? 'In compare' : 'Compare'}
              </Button>
              <Button asChild variant="outline">
                <a href={g.url} target="_blank" rel="noreferrer">
                  Open on Roblox <ExternalLink className="size-3.5" aria-hidden />
                </a>
              </Button>
            </div>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line hairline sm:grid-cols-4">
              {(
                [
                  [
                    'Playing now',
                    num(g.playing),
                    g.sampledAt ? `read ${timeAgo(g.sampledAt)}` : null,
                  ],
                  [
                    'Total visits',
                    num(g.visits),
                    g.visitsGain7 !== null ? `+${num(g.visitsGain7)} this week` : null,
                  ],
                  [
                    'Likes',
                    g.likeRatio === null ? '—' : `${Math.round(g.likeRatio * 100)}%`,
                    votes ? `${num(g.upVotes)} up · ${num(g.downVotes)} down` : null,
                  ],
                  ['Favorites', num(g.favorites), null],
                  ['Highest we read', num(g.peakPlaying), g.peakAt ? formatDay(g.peakAt) : null],
                  [
                    'Created',
                    formatDay(g.createdAt),
                    g.updatedAt ? `updated ${timeAgo(g.updatedAt)}` : null,
                  ],
                  [
                    'First tracked',
                    formatDay(g.firstSeenAt),
                    g.firstPlaying !== null ? `at ${num(g.firstPlaying)} players` : null,
                  ],
                  ['Server size', g.maxPlayers ? `${g.maxPlayers}` : '—', 'max players'],
                ] as const
              ).map(([label, value, note]) => (
                <div key={label} className="bg-surface p-3">
                  <dt className="text-2xs text-fg-3">{label}</dt>
                  <dd className="mt-0.5 font-mono text-base tabular-nums">{value}</dd>
                  {note ? <dd className="truncate text-2xs text-fg-3">{note}</dd> : null}
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section aria-label="Growth" className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ['Last 24 hours', g.change1, g.avg1, g.visitsGain1],
              ['Last 7 days', g.change7, g.avg7, g.visitsGain7],
              ['Last 30 days', g.change30, g.avg30, g.visitsGain30],
            ] as const
          ).map(([label, change, avg, visits]) => (
            <div key={label} className="rounded-xl bg-surface p-4 hairline">
              <p className="text-xs text-fg-3">{label}</p>
              <p className="mt-1 text-xl">
                <Growth value={change} />
              </p>
              <p className="mt-1 text-2xs text-fg-3">
                {avg !== null ? `${num(avg)} average players` : 'Not enough readings yet'}
                {visits !== null ? ` · +${num(visits)} visits` : ''}
              </p>
            </div>
          ))}
        </section>

        <section className="rounded-xl bg-surface p-4 hairline">
          <h2 className="mb-3 text-sm font-medium">Player history</h2>
          <PlayerChart
            sources={[{ id: g.universeId, label: g.name, hourly: d.hourly, daily: d.daily }]}
            defaultRange={d.daily.length > 10 ? '30d' : '7d'}
          />
        </section>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <EstimatesCard profile={d.profile} />
          <ContactCard profile={d.profile} />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl bg-surface p-4 hairline">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-medium">Why it stands out</h2>
              {g.opportunity !== null ? (
                <span className="text-xs text-fg-3">
                  Opportunity score{' '}
                  <span className="font-mono text-base text-fg">{Math.round(g.opportunity)}</span>
                  /100
                </span>
              ) : null}
            </div>
            <Reasons reasons={d.reasons} />
            {d.parts.length > 0 ? (
              <ScoreParts parts={d.parts} confidence={d.confidence} />
            ) : (
              <p className="mt-3 text-xs text-fg-3">
                No score yet: it needs a comparable week of readings.
              </p>
            )}
          </section>
          <section className="rounded-xl bg-surface p-4 hairline">
            <h2 className="mb-3 text-sm font-medium">Milestones</h2>
            <ol className="relative space-y-3 border-l border-line pl-4">
              {d.milestones.map((m) => (
                <li key={`${m.kind}:${m.at}:${m.text}`} className="relative">
                  <span
                    className="absolute top-1.5 -left-[19.5px] size-2 rounded-full bg-fg-3 ring-2 ring-surface"
                    aria-hidden
                  />
                  <p className="text-sm">{m.text}</p>
                  <p className="text-2xs text-fg-3">{formatDay(m.at)}</p>
                </li>
              ))}
            </ol>
            {d.charts.length > 0 ? (
              <div className="mt-4 border-t border-line pt-3">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-2">
                  <Flag className="size-3.5" aria-hidden /> Recent Roblox chart placements
                </h3>
                <ul className="space-y-1 text-xs">
                  {d.charts.slice(0, 6).map((c) => (
                    <li key={`${c.sortId}:${c.observedAt}`} className="flex justify-between gap-2">
                      <span>
                        #{c.rank} in {CHART_LABEL[c.sortId] ?? c.sortId}
                      </span>
                      <span className="text-fg-3">{timeAgo(c.observedAt)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        </div>

        {d.similar.length > 0 ? (
          <section>
            <div className="mb-3">
              <h2 className="text-base font-semibold">Similar and competing games</h2>
              <p className="text-xs text-fg-3">
                {d.similarSource === 'related'
                  ? "From Roblox's own related-games list, limited to games ShipLua tracks."
                  : `Tracked games in the same ${g.subgenre ? 'tag' : 'genre'}, biggest first.`}
              </p>
            </div>
            <div className="scrollbar-thin -mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
              {d.similar.map((s) => (
                <GameCard key={s.universeId} game={s} className="w-[230px] shrink-0" />
              ))}
            </div>
          </section>
        ) : null}
        <p className="text-xs text-fg-3">
          Not affiliated with Roblox Corporation. From Roblox&apos;s public game pages, read every
          10 minutes to 3 hours depending on the game. Visits count sessions, not unique players.
          Revenue and retention of other studios&apos; games are not public, so they are never shown
          or estimated. {formatNumber(d.daily.length)} days of history.
        </p>
      </div>
    </MarketShell>
  );
}

export function Reasons({ reasons, limit }: { reasons: MarketReasonDto[]; limit?: number }) {
  const list = limit ? reasons.slice(0, limit) : reasons;
  if (list.length === 0) {
    return <p className="text-xs text-fg-3">Nothing notable in the readings yet.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {list.map((r) => {
        const Icon = r.tone === 'up' ? ArrowUpRight : r.tone === 'down' ? ArrowDownRight : Minus;
        return (
          <li key={r.text} className="flex gap-2 text-sm leading-5">
            <Icon
              className={cn(
                'mt-0.5 size-4 shrink-0',
                r.tone === 'up' ? 'text-ok' : r.tone === 'down' ? 'text-danger' : 'text-fg-3',
              )}
              aria-hidden
            />
            <span className="text-fg-2">{r.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function ScoreParts({
  parts,
  confidence,
}: {
  parts: MarketIntelDto['parts'];
  confidence: number | null;
}) {
  return (
    <div className="mt-4 space-y-1.5 border-t border-line pt-3">
      <p className="text-2xs text-fg-3">
        How the score is built (weight × signal)
        {confidence !== null && confidence < 1
          ? `, scaled to ${Math.round(confidence * 100)}% for missing readings`
          : ''}
      </p>
      {parts.map((p) => (
        <div key={p.key} className="flex items-center gap-2 text-xs">
          <span className="w-28 shrink-0 text-fg-2">{PART_LABEL[p.key] ?? p.key}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
            <span
              className="block h-full rounded-full bg-brand"
              style={{ width: `${Math.round(p.value * 100)}%` }}
            />
          </span>
          <span className="w-10 text-right font-mono text-fg-3 tabular-nums">
            {Math.round(p.value * p.weight * 100)}
          </span>
        </div>
      ))}
    </div>
  );
}
