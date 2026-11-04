'use client';

import type { MarketCardDto, MarketWindow } from '@luaflow/contracts';
import { Sparkles, Users } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { WINDOW_LABEL, changeFor } from '@/lib/market';
import { GameImage, Growth, MomentumChip, Stat, formatDay, likePct, num } from './bits';
import { SaveButton } from './save-button';

/**
 * A Roblox-style game card: wide thumbnail, title, creator and genre, live players, visits,
 * likes and growth over the chosen window. The whole card opens the game's page.
 */
export function GameCard({
  game,
  window = '7d',
  rank,
  className,
}: {
  game: MarketCardDto;
  window?: MarketWindow;
  rank?: number;
  className?: string;
}) {
  const { href } = useOrg();
  const change = changeFor(game, window);
  return (
    <article
      className={cn(
        'group relative flex min-w-0 flex-col overflow-hidden rounded-xl bg-surface hairline transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-pop',
        className,
      )}
    >
      <div className="relative aspect-video overflow-hidden bg-surface-3">
        <GameImage
          game={game}
          className="size-full transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between p-2">
          <div className="flex flex-wrap gap-1">
            {rank !== undefined ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-black/60 px-1.5 font-mono text-2xs text-white backdrop-blur">
                {rank}
              </span>
            ) : null}
            {game.foundEarly ? (
              <span className="inline-flex h-5 items-center gap-1 rounded-full bg-brand px-2 text-2xs font-medium text-white">
                <Sparkles className="size-3" aria-hidden />
                Found early
              </span>
            ) : (
              <MomentumChip momentum={game.momentum} className="backdrop-blur" />
            )}
          </div>
          <div className="pointer-events-auto opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
            <SaveButton universeId={game.universeId} name={game.name} />
          </div>
        </div>
        {game.playing !== null ? (
          <span className="absolute bottom-2 left-2 inline-flex h-5 items-center gap-1 rounded-full bg-black/60 px-2 text-2xs text-white backdrop-blur">
            <span className="size-1.5 rounded-full bg-ok" aria-hidden />
            {num(game.playing)} playing
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium">
            <Link
              href={href(`/market/${game.universeId}`)}
              className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline"
            >
              {game.name}
            </Link>
          </h3>
          <p className="truncate text-xs text-fg-3">
            {[game.creatorName, game.subgenre ?? game.genre].filter(Boolean).join(' · ') ||
              'Waiting for first reading'}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Visits" value={num(game.visits)} />
          <Stat label="Likes" value={likePct(game)} />
          <Stat
            label={WINDOW_LABEL[window]}
            value={<Growth value={change} needsData />}
            className={change === null ? 'col-span-3' : undefined}
          />
        </div>
        {game.why ? (
          <p className="line-clamp-2 text-2xs leading-snug text-fg-2" title={game.why}>
            {game.why}
          </p>
        ) : null}
        <p className="mt-auto flex items-center justify-between gap-2 text-2xs text-fg-3">
          <span className="truncate">
            {game.sampledAt
              ? `Read ${timeAgo(game.sampledAt)}`
              : `Created ${formatDay(game.createdAt)}`}
          </span>
          {game.opportunity !== null ? (
            <span className="shrink-0" title="Opportunity score (0-100)">
              Score <span className="font-mono text-fg-2">{Math.round(game.opportunity)}</span>
            </span>
          ) : null}
        </p>
      </div>
    </article>
  );
}

/** A compact list row for dense results, with the same data as the card. */
export function GameRow({
  game,
  window = '7d',
  rank,
}: {
  game: MarketCardDto;
  window?: MarketWindow;
  rank?: number;
}) {
  const { href } = useOrg();
  return (
    <li className="group relative flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0 hover:bg-surface-2">
      {rank !== undefined ? (
        <span className="w-6 shrink-0 text-right font-mono text-xs text-fg-3 tabular-nums">
          {rank}
        </span>
      ) : null}
      <GameImage game={game} wide={false} className="size-11 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1">
        <Link
          href={href(`/market/${game.universeId}`)}
          className="block truncate text-sm font-medium outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline"
        >
          {game.name}
        </Link>
        <p className="flex items-center gap-2 truncate text-xs text-fg-3">
          <span className="truncate">
            {[game.creatorName, game.subgenre ?? game.genre].filter(Boolean).join(' · ')}
          </span>
          <MomentumChip momentum={game.momentum} className="hidden sm:inline-flex" />
        </p>
      </div>
      <div className="hidden w-20 text-right md:block">
        <p className="inline-flex items-center gap-1 font-mono text-sm tabular-nums">
          <Users className="size-3 text-fg-3" aria-hidden />
          {num(game.playing)}
        </p>
        <p className="text-2xs text-fg-3">playing</p>
      </div>
      <div className="hidden w-20 text-right lg:block">
        <p className="font-mono text-sm tabular-nums">{num(game.visits)}</p>
        <p className="text-2xs text-fg-3">visits</p>
      </div>
      <div className="hidden w-14 text-right lg:block">
        <p className="font-mono text-sm tabular-nums">{likePct(game)}</p>
        <p className="text-2xs text-fg-3">likes</p>
      </div>
      <div className="w-20 text-right">
        <Growth value={changeFor(game, window)} needsData className="justify-end text-sm" />
        <p className="text-2xs text-fg-3">{window}</p>
      </div>
      <div className="relative z-10 hidden w-12 justify-end sm:flex">
        <SaveButton universeId={game.universeId} name={game.name} />
      </div>
    </li>
  );
}

export function GameCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl bg-surface hairline" aria-hidden>
      <div className="aspect-video animate-pulse bg-surface-3" />
      <div className="space-y-2 p-3">
        <div className="h-3.5 w-3/4 animate-pulse rounded bg-surface-3" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-surface-3" />
        <div className="h-7 w-full animate-pulse rounded bg-surface-3" />
      </div>
    </div>
  );
}
