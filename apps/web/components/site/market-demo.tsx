'use client';

import type { MarketTrendInsights } from '@luaflow/contracts';
import { ArrowUpRight, Gamepad2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Sparkline } from '@/components/ui/sparkline';
import { cn } from '@/lib/cn';
import { formatCompact } from '@/lib/format';

/*
 * Homepage Market showcase: the same public readings the Market page uses (most played, rising
 * games, rising themes), real games from Roblox, clickable like the dashboard. Nothing here is
 * made up: empty lists stay empty, and a game without history shows no chart.
 */

type Game = MarketTrendInsights['top'][number] & {
  spark?: number[];
  foundEarly?: boolean;
};
type Theme = MarketTrendInsights['themes'][number];
type TabId = 'top' | 'rising' | 'themes';

const num = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : formatCompact(Math.round(v));
const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? null : `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;

export function MarketDemo({ insights }: { insights: MarketTrendInsights }) {
  const tabs: { id: TabId; label: string; count: number }[] = [
    { id: 'top', label: 'Most played', count: insights.top.length },
    { id: 'rising', label: 'Rising', count: insights.rising.length },
    { id: 'themes', label: 'Rising themes', count: insights.themes.length },
  ];
  const visible = tabs.filter((t) => t.count > 0);
  const [tab, setTab] = useState<TabId>(visible[0]?.id ?? 'top');
  const [themeIndex, setThemeIndex] = useState(0);
  const games: Game[] =
    tab === 'top'
      ? insights.top.slice(0, 8)
      : tab === 'rising'
        ? insights.rising.slice(0, 8)
        : (insights.themes[themeIndex]?.top ?? []).slice(0, 8);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = games.find((g) => g.universeId === picked) ?? games[0] ?? null;
  const growthLabel = insights.risingBasis === '24h' ? 'vs yesterday' : 'vs last week';
  const change = (g: Game) => (insights.risingBasis === '24h' ? g.change1 : g.change7);

  return (
    <div className="site-bezel min-w-0">
      <div className="site-bezel-inner overflow-hidden">
        <div
          role="tablist"
          aria-label="Market lists"
          className="flex gap-1 overflow-x-auto border-b border-white/10 p-2"
        >
          {visible.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === tab}
              onClick={() => {
                setTab(t.id);
                setPicked(null);
              }}
              className={cn(
                'shrink-0 rounded-md px-3 py-1.5 text-[13px] transition-colors focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none',
                t.id === tab ? 'bg-white/[0.08] text-fg' : 'text-fg-3 hover:text-fg',
              )}
            >
              {t.label}
            </button>
          ))}
          <span className="ml-auto hidden shrink-0 items-center gap-1.5 self-center px-2 text-2xs text-fg-4 sm:flex">
            <span className="size-1.5 rounded-full bg-ok" aria-hidden />
            {insights.tracked.toLocaleString('en-US')} games tracked
          </span>
        </div>

        {tab === 'themes' ? (
          <div className="flex gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2">
            {insights.themes.slice(0, 8).map((theme: Theme, index) => (
              <button
                key={theme.theme}
                type="button"
                onClick={() => {
                  setThemeIndex(index);
                  setPicked(null);
                }}
                aria-pressed={index === themeIndex}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs capitalize transition-colors',
                  index === themeIndex
                    ? 'border-brand/50 bg-brand/10 text-fg'
                    : 'border-white/10 text-fg-3 hover:text-fg',
                )}
              >
                {theme.theme}
                {pct(theme.change) ? <span className="text-ok">{pct(theme.change)}</span> : null}
              </button>
            ))}
          </div>
        ) : null}

        <div className="grid md:grid-cols-[minmax(0,1fr)_280px]">
          <ul className="max-h-[420px] divide-y divide-white/[0.06] overflow-y-auto">
            {games.map((game, index) => {
              const delta = pct(change(game));
              return (
                <li key={game.universeId}>
                  <button
                    type="button"
                    onClick={() => setPicked(game.universeId)}
                    aria-pressed={selected?.universeId === game.universeId}
                    className={cn(
                      'flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.03] focus-visible:bg-white/[0.04] focus-visible:outline-none',
                      selected?.universeId === game.universeId && 'bg-white/[0.05]',
                    )}
                  >
                    <span className="w-4 text-right text-2xs tabular-nums text-fg-4">
                      {index + 1}
                    </span>
                    <Icon game={game} className="size-9 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-fg">{game.name}</span>
                      <span className="block truncate text-2xs text-fg-4">
                        {game.creatorName ?? 'Unknown creator'}
                        {game.genre ? ` · ${game.genre}` : ''}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block text-sm tabular-nums text-fg">
                        {num(game.playing)}
                      </span>
                      {tab !== 'top' && delta ? (
                        <span
                          className={cn(
                            'block text-2xs tabular-nums',
                            (change(game) ?? 0) >= 0 ? 'text-ok' : 'text-danger',
                          )}
                        >
                          {delta}
                        </span>
                      ) : (
                        <span className="block text-2xs text-fg-4">playing</span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {selected ? (
            <div className="border-t border-white/10 p-4 md:border-t-0 md:border-l">
              <div className="flex items-center gap-3">
                <Icon game={selected} className="size-12 rounded-xl" />
                <div className="min-w-0">
                  <p className="truncate font-medium text-fg">{selected.name}</p>
                  <p className="truncate text-xs text-fg-3">
                    {selected.creatorName ?? 'Unknown creator'}
                  </p>
                </div>
              </div>
              {selected.foundEarly ? (
                <p className="mt-3 inline-flex items-center gap-1 rounded-md bg-brand/15 px-2 py-0.5 text-2xs text-fg">
                  <Sparkles className="size-3" aria-hidden />
                  Spotted early by shipLua
                </p>
              ) : null}
              {selected.spark && selected.spark.length > 1 ? (
                <div className="mt-4">
                  <p className="text-2xs text-fg-4">Average players, last 7 days</p>
                  <Sparkline values={selected.spark} width={240} height={56} className="mt-1" />
                </div>
              ) : null}
              <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 text-xs">
                <Stat label="Playing now" value={num(selected.playing)} />
                <Stat label="Avg players, 7 days" value={num(selected.avg7)} />
                <Stat
                  label={`Change ${growthLabel}`}
                  value={pct(change(selected)) ?? 'Needs more data'}
                />
                <Stat
                  label="Likes"
                  value={
                    selected.likeRatio === null ? '—' : `${Math.round(selected.likeRatio * 100)}%`
                  }
                />
                <Stat label="Visits" value={num(selected.visits)} />
                <Stat label="Favorites" value={num(selected.favorites)} />
              </dl>
              {selected.tags.length ? (
                <p className="mt-4 flex flex-wrap gap-1.5">
                  {selected.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-white/10 px-2 py-0.5 text-2xs text-fg-3 capitalize"
                    >
                      {tag}
                    </span>
                  ))}
                </p>
              ) : null}
              <a
                href={selected.url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1 text-xs text-fg-2 underline-offset-4 hover:text-fg hover:underline"
              >
                Open on Roblox <ArrowUpRight className="size-3" aria-hidden />
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-fg-4">{label}</dt>
      <dd className="mt-0.5 tabular-nums text-fg">{value}</dd>
    </div>
  );
}

function Icon({ game, className }: { game: Pick<Game, 'iconUrl'>; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!game.iconUrl || failed) {
    return (
      <span
        className={cn('grid shrink-0 place-items-center bg-surface-3 text-fg-4', className)}
        aria-hidden
      >
        <Gamepad2 className="size-4" />
      </span>
    );
  }
  return (
    <img
      src={game.iconUrl}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('shrink-0 bg-surface-3 object-cover', className)}
    />
  );
}
