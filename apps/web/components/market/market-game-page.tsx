'use client';

import type { MarketGameDetailDto } from '@luaflow/contracts';
import { ExternalLink } from 'lucide-react';
import { TimeChart } from '@/components/analytics/time-chart';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SectionLabel } from '@/components/ui/misc';
import { SINGLE_COLOR, type ChartData } from '@/lib/analytics';
import { formatCompact, formatDateTime, formatNumber, timeAgo } from '@/lib/format';
import { MARKET_LIST_INFO, formatChange, useMarketGame } from '@/lib/market';

const CHART_LABEL: Record<string, string> = {
  'top-trending': MARKET_LIST_INFO['chart-trending'].label,
  'up-and-coming': MARKET_LIST_INFO['chart-up-and-coming'].label,
  'top-earning': MARKET_LIST_INFO['chart-top-earning'].label,
  'top-playing-now': MARKET_LIST_INFO['chart-top-playing'].label,
};

const dayLabel = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function dailyChart(detail: MarketGameDetailDto): ChartData {
  return {
    labels: detail.daily.map((d) => dayLabel.format(new Date(`${d.day}T00:00:00Z`))),
    tentative: detail.daily.map(() => false),
    series: [
      {
        key: 'avg',
        label: 'Average players',
        color: SINGLE_COLOR,
        values: detail.daily.map((d) => d.avg),
        total: null,
      },
    ],
  };
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg bg-surface p-3 hairline">
      <p className="text-xs text-fg-3">{label}</p>
      <p className="mt-1 font-mono text-lg tabular-nums">{value}</p>
      {note ? <p className="mt-0.5 text-xs text-fg-3">{note}</p> : null}
    </div>
  );
}

/** One tracked game: public counts, daily players and where it showed up in Roblox charts. */
export function MarketGamePage({ universeId }: { universeId: string }) {
  const { href } = useOrg();
  const game = useMarketGame(universeId);
  return (
    <QueryState query={game} notFound="This game is not tracked, or Roblox no longer lists it.">
      {(detail) => {
        const g = detail.game;
        const n = (v: number | null) => (v === null ? '—' : formatCompact(Math.round(v)));
        return (
          <>
            <PageHeader
              crumbs={[{ label: 'Market', href: href('/market') }]}
              title={g.name}
              description={[g.creatorName, g.genre].filter(Boolean).join(' · ') || undefined}
              meta={
                <span className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
                  {detail.isDemo ? <DemoDataBadge label="Sample game" /> : null}
                  {g.sampledAt ? <span>Read {timeAgo(g.sampledAt)}</span> : null}
                </span>
              }
              actions={
                <Button asChild variant="outline" size="sm">
                  <a href={g.url} target="_blank" rel="noreferrer">
                    Open on Roblox <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                </Button>
              }
            />
            <PageBody>
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                  <Stat label="Playing now" value={n(g.playing)} />
                  <Stat
                    label="7-day average"
                    value={n(g.avg7)}
                    note={`${formatChange(g.change7)} vs last week`}
                  />
                  <Stat
                    label="28-day average"
                    value={n(g.avg28)}
                    note={`${formatChange(g.change28)} vs the 28 days before`}
                  />
                  <Stat
                    label="Likes"
                    value={g.likeRatio === null ? '—' : `${Math.round(g.likeRatio * 100)}%`}
                  />
                  <Stat label="Visits" value={n(g.visits)} note="Sessions, not unique players" />
                  <Stat label="Favorites" value={n(g.favorites)} />
                  <Stat
                    label="Made"
                    value={g.createdAt ? (formatDateTime(g.createdAt).split(',')[0] ?? '—') : '—'}
                  />
                  <Stat
                    label="Last updated"
                    value={g.updatedAt ? timeAgo(g.updatedAt) : '—'}
                    note={g.updateDriven ? 'Growth this week may come from the update' : undefined}
                  />
                </div>
                <section className="space-y-2">
                  <SectionLabel>Average players per day</SectionLabel>
                  {detail.daily.length > 1 ? (
                    <div className="rounded-lg bg-surface p-3 hairline">
                      <TimeChart
                        data={dailyChart(detail)}
                        unit="count"
                        kind="area"
                        label={`Average players per day for ${g.name}`}
                      />
                    </div>
                  ) : (
                    <p className="text-sm text-fg-3">Not enough readings yet.</p>
                  )}
                </section>
                {detail.charts.length > 0 ? (
                  <section className="space-y-2">
                    <SectionLabel>Seen in Roblox charts</SectionLabel>
                    <ul className="overflow-hidden rounded-lg bg-surface text-sm hairline">
                      {detail.charts.map((c) => (
                        <li
                          key={`${c.sortId}:${c.observedAt}`}
                          className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 last:border-b-0"
                        >
                          <span>
                            #{formatNumber(c.rank)} in {CHART_LABEL[c.sortId] ?? c.sortId}
                            <span className="text-fg-3"> · {c.filters.replaceAll(',', ', ')}</span>
                          </span>
                          <span className="text-xs text-fg-3">{timeAgo(c.observedAt)}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-fg-3">
                      Rank as observed with these filters, including sponsored places above it.
                    </p>
                  </section>
                ) : null}
                <p className="text-xs text-fg-3">
                  Not affiliated with Roblox Corporation. Revenue is not public, so ShipLua does not
                  show or estimate it.
                </p>
              </div>
            </PageBody>
          </>
        );
      }}
    </QueryState>
  );
}
