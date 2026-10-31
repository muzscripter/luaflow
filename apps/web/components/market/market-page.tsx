'use client';

import {
  MARKET_LISTS,
  type MarketGameDto,
  type MarketList,
  type MarketResponse,
  type MarketStudioDto,
} from '@luaflow/contracts';
import { TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { PillGroup } from '@/components/analytics/pill-group';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge, EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { SectionLabel, Skeleton } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { errorText } from '@/components/analytics/dialog';
import { cn } from '@/lib/cn';
import { formatCompact, formatNumber, timeAgo } from '@/lib/format';
import { MARKET_LIST_INFO, formatChange, useMarket, useTrackMarketGame } from '@/lib/market';
import { MarketShell } from './shell';

const isList = (value: string | null): value is MarketList =>
  value !== null && (MARKET_LISTS as readonly string[]).includes(value);

/** Trending and rising Roblox games from public numbers, separate from the studio's own games. */
export function MarketChartsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { href } = useOrg();
  const raw = params.get('list');
  const list: MarketList = isList(raw) ? raw : 'rising';
  const genre = params.get('genre');
  const market = useMarket(list, genre);
  const go = (next: { list?: MarketList; genre?: string | null }) => {
    const q = new URLSearchParams();
    q.set('list', next.list ?? list);
    const g = next.genre === undefined ? genre : next.genre;
    if (g) q.set('genre', g);
    router.replace(`${href('/market/charts')}?${q.toString()}`, { scroll: false });
  };
  const options = (group: 'growth' | 'charts') =>
    MARKET_LISTS.filter((l) => MARKET_LIST_INFO[l].group === group).map((l) => ({
      value: l,
      label: MARKET_LIST_INFO[l].label,
    }));
  const data = market.data;
  return (
    <>
      <MarketShell
        title="Roblox charts and lists"
        description="Roblox's own charts as we read them, plus classic growth lists from public player counts."
        meta={
          data ? (
            <span className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
              {data.isDemo ? <DemoDataBadge label="Sample games" /> : null}
              <span>{formatNumber(data.tracked)} games tracked</span>
              {data.observedAt ? <span>· updated {timeAgo(data.observedAt)}</span> : null}
            </span>
          ) : null
        }
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <PillGroup
              label="Growth lists"
              value={list}
              onChange={(l) => go({ list: l })}
              options={options('growth')}
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xs tracking-wide text-fg-3 uppercase">Roblox charts</span>
              <PillGroup
                label="Roblox charts"
                value={list}
                onChange={(l) => go({ list: l })}
                options={options('charts')}
              />
            </div>
          </div>
          <p className="max-w-3xl text-sm text-fg-2">{MARKET_LIST_INFO[list].about}</p>
          {genre ? (
            <p className="text-xs text-fg-3">
              Genre: <span className="text-fg">{genre}</span>{' '}
              <button type="button" className="underline" onClick={() => go({ genre: null })}>
                Show all genres
              </button>
            </p>
          ) : null}
          <QueryState query={market} loading={<Skeleton className="h-96 w-full" />}>
            {(body) => <MarketBody body={body} onGenre={(g) => go({ genre: g })} />}
          </QueryState>
          <TrackGame />
          <p className="text-xs text-fg-3">
            Not affiliated with Roblox Corporation. Counts come from Roblox&apos;s public game pages
            and charts, read every 10 minutes to 3 hours depending on the game. Visits count
            sessions, not unique players. Only tracked games appear here, not all of Roblox.
          </p>
        </div>
      </MarketShell>
    </>
  );
}

function MarketBody({ body, onGenre }: { body: MarketResponse; onGenre: (genre: string) => void }) {
  if (!body.collecting) {
    return (
      <EmptyState icon={TrendingUp} title="Market is not collecting on this server yet">
        Market reads Roblox&apos;s public charts and game pages in the background. An admin turns it
        on with MARKET_SOURCE=roblox on the worker and API.
      </EmptyState>
    );
  }
  const isChart = MARKET_LIST_INFO[body.list].group === 'charts';
  const empty = body.list === 'studios' ? body.studios.length === 0 : body.games.length === 0;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_240px]">
      <div className="min-w-0">
        {empty ? (
          <EmptyState icon={TrendingUp} title="Nothing on this list yet">
            {isChart
              ? 'The chart has not been read yet. It is read every 30 minutes.'
              : 'Growth needs two full weeks of readings. Games join from Roblox charts and from links people add below.'}
          </EmptyState>
        ) : body.list === 'studios' ? (
          <StudiosTable studios={body.studios} />
        ) : (
          <GamesTable games={body.games} chart={isChart} />
        )}
        {isChart && body.chartFilters ? (
          <p className="mt-2 text-xs text-fg-3">
            As Roblox showed it for {body.chartFilters.replaceAll(',', ', ')}
            {body.observedAt ? `, ${timeAgo(body.observedAt)}` : ''}. Charts change by device,
            country and person.
          </p>
        ) : null}
      </div>
      {body.genres.length > 0 ? (
        <aside className="space-y-2">
          <SectionLabel>Rising genres</SectionLabel>
          <ul className="overflow-hidden rounded-lg bg-surface hairline">
            {body.genres.slice(0, 10).map((g) => (
              <li key={g.genre} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  onClick={() => onGenre(g.genre)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2"
                >
                  <span className="min-w-0 truncate">{g.genre}</span>
                  <Change value={g.change7} />
                </button>
              </li>
            ))}
          </ul>
          <p className="text-2xs text-fg-3">Tracked games above 100 players, this week vs last.</p>
        </aside>
      ) : null}
    </div>
  );
}

function Change({ value }: { value: number | null }) {
  return (
    <span
      className={cn(
        'font-mono text-xs tabular-nums',
        value === null
          ? 'text-fg-3'
          : value > 0
            ? 'text-ok'
            : value < 0
              ? 'text-danger'
              : 'text-fg-2',
      )}
    >
      {formatChange(value)}
    </span>
  );
}

const num = (v: number | null) => (v === null ? '—' : formatCompact(Math.round(v)));

function GamesTable({ games, chart }: { games: MarketGameDto[]; chart: boolean }) {
  const { href } = useOrg();
  return (
    <div className="overflow-x-auto rounded-lg bg-surface hairline">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="text-left text-xs text-fg-3">
          <tr className="border-b border-line">
            <th className="w-10 px-3 py-2 font-medium">#</th>
            <th className="px-3 py-2 font-medium">Game</th>
            <th className="px-3 py-2 text-right font-medium">Playing</th>
            <th className="px-3 py-2 text-right font-medium">7-day avg</th>
            <th className="px-3 py-2 text-right font-medium">vs last week</th>
            <th className="px-3 py-2 text-right font-medium">28 days</th>
            <th className="px-3 py-2 text-right font-medium">Likes</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g, i) => (
            <tr
              key={g.universeId}
              className="border-b border-line last:border-b-0 hover:bg-surface-2"
            >
              <td className="px-3 py-2 font-mono text-xs text-fg-3 tabular-nums">
                {chart ? g.chartRank : i + 1}
              </td>
              <td className="px-3 py-2">
                <Link
                  href={href(`/market/${g.universeId}`)}
                  className="flex min-w-0 items-center gap-2.5"
                >
                  {g.iconUrl ? (
                    // Roblox CDN icon, linked rather than copied.
                    <img src={g.iconUrl} alt="" className="size-8 shrink-0 rounded-md" />
                  ) : (
                    <span className="size-8 shrink-0 rounded-md bg-surface-3" aria-hidden />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{g.name}</span>
                    <span className="block truncate text-xs text-fg-3">
                      {[g.creatorName, g.genre].filter(Boolean).join(' · ') ||
                        'Waiting for first reading'}
                      {g.updateDriven ? ' · updated this week' : ''}
                    </span>
                  </span>
                </Link>
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums">{num(g.playing)}</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums">{num(g.avg7)}</td>
              <td className="px-3 py-2 text-right">
                <Change value={g.change7} />
              </td>
              <td className="px-3 py-2 text-right">
                <Change value={g.change28} />
              </td>
              <td className="px-3 py-2 text-right font-mono text-xs text-fg-2 tabular-nums">
                {g.likeRatio === null ? '—' : `${Math.round(g.likeRatio * 100)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StudiosTable({ studios }: { studios: MarketStudioDto[] }) {
  return (
    <div className="overflow-x-auto rounded-lg bg-surface hairline">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-left text-xs text-fg-3">
          <tr className="border-b border-line">
            <th className="w-10 px-3 py-2 font-medium">#</th>
            <th className="px-3 py-2 font-medium">Studio</th>
            <th className="px-3 py-2 text-right font-medium">Games</th>
            <th className="px-3 py-2 text-right font-medium">Avg players</th>
            <th className="px-3 py-2 text-right font-medium">vs last week</th>
          </tr>
        </thead>
        <tbody>
          {studios.map((s, i) => (
            <tr key={`${s.type}:${s.name}`} className="border-b border-line last:border-b-0">
              <td className="px-3 py-2 font-mono text-xs text-fg-3 tabular-nums">{i + 1}</td>
              <td className="px-3 py-2">
                <span className="block truncate font-medium">{s.name}</span>
                <span className="block truncate text-xs text-fg-3">
                  {s.type === 'Group' ? 'Group' : 'Creator'} · biggest: {s.topGame}
                </span>
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums">{s.games}</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums">{num(s.avg7)}</td>
              <td className="px-3 py-2 text-right">
                <Change value={s.change7} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TrackGame() {
  const { href, org, csrfToken } = useOrg();
  const router = useRouter();
  const toast = useToast();
  const track = useTrackMarketGame(org.id, csrfToken);
  const [link, setLink] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    track.mutate(link.trim(), {
      onSuccess: ({ universeId }) => {
        setLink('');
        toast({
          title: 'Added to Tracked games',
          description: 'Public stats are ready now; richer growth fills in over time.',
        });
        router.push(href(`/market/${universeId}`));
      },
    });
  };
  return (
    <form onSubmit={submit} className="space-y-1.5 rounded-lg bg-surface p-4 hairline">
      <label htmlFor="market-track" className="text-sm font-medium">
        Track any game
      </label>
      <p className="text-xs text-fg-3">
        Paste a roblox.com link — owned or not. It joins Tracked games and is sampled right away.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="market-track"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://www.roblox.com/games/…"
          aria-invalid={track.isError || undefined}
          aria-describedby={track.isError ? 'market-track-error' : undefined}
        />
        <Button type="submit" disabled={!link.trim() || track.isPending}>
          {track.isPending ? 'Adding…' : 'Track'}
        </Button>
      </div>
      {track.isError ? (
        <p id="market-track-error" className="text-xs text-danger">
          {errorText(track.error)}
        </p>
      ) : null}
    </form>
  );
}
