import type { ShowcaseGameDto, ShowcaseResponse } from '@luaflow/contracts';
import { ArrowUpRight } from 'lucide-react';
import { DemoDataBadge } from '@/components/states';
import { cn } from '@/lib/cn';
import { formatCompact, formatNumber } from '@/lib/format';

/**
 * Studios that build with LuaFlow, as a slow strip. The list is rendered twice so the loop is
 * seamless; the copy is hidden from assistive tech. Motion stops for reduced-motion users.
 */
export function StudioStrip({ studios }: { studios: string[] }) {
  if (studios.length === 0) {
    return null;
  }
  // A short list reads better standing still than looping.
  if (studios.length < 5) {
    return (
      <section aria-label="Studios building with LuaFlow" className="border-y border-line py-8">
        <p className="mb-6 text-center text-xs text-fg-3">Studios building with LuaFlow</p>
        <ul className="flex flex-wrap items-center justify-center gap-x-12 gap-y-4 px-4">
          {studios.map((studio) => (
            <li
              key={studio}
              className="text-[15px] font-semibold tracking-[-0.02em] whitespace-nowrap text-fg-2"
            >
              {studio}
            </li>
          ))}
        </ul>
      </section>
    );
  }
  const row = (hidden: boolean) => (
    <ul
      aria-hidden={hidden || undefined}
      className="flex shrink-0 items-center gap-12 pr-12 motion-reduce:flex-wrap motion-reduce:justify-center"
    >
      {studios.map((studio) => (
        <li
          key={studio}
          className="text-[15px] font-semibold tracking-[-0.02em] whitespace-nowrap text-fg-3"
        >
          {studio}
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label="Studios building with LuaFlow" className="border-y border-line py-8">
      <p className="mb-6 text-center text-xs text-fg-3">Studios building with LuaFlow</p>
      <div className="group overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
        <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:w-full motion-reduce:animate-none">
          {row(false)}
          <div className="motion-reduce:hidden">{row(true)}</div>
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value, live }: { label: string; value: string; live?: boolean }) {
  return (
    <div className="bg-bg px-5 py-6 sm:px-6">
      <p className="flex items-center gap-2 text-xs text-fg-3">
        {live ? (
          <span aria-hidden className="size-1.5 animate-pulse-dot rounded-full bg-ok" />
        ) : null}
        {label}
      </p>
      <p className="mt-2 text-[2rem] leading-none font-semibold tracking-[-0.04em] text-fg sm:text-[2.5rem]">
        {value}
      </p>
    </div>
  );
}

function GameCard({ game }: { game: ShowcaseGameDto }) {
  return (
    <li>
      <a
        href={game.url}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex h-full flex-col overflow-hidden rounded-xl bg-surface transition-colors hairline hover:bg-surface-2"
      >
        <div className="aspect-square w-full overflow-hidden bg-surface-2">
          {game.iconUrl ? (
            // Roblox serves icons from its CDN; next/image would proxy them for no gain.
            <img
              src={game.iconUrl}
              alt=""
              loading="lazy"
              className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-3xl font-semibold tracking-[-0.04em] text-fg-4">
              {game.name.slice(0, 1)}
            </div>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1 truncate text-[15px] font-medium text-fg">
              <span className="truncate">{game.name}</span>
              <ArrowUpRight
                className="size-3.5 shrink-0 text-fg-4 transition-colors group-hover:text-fg-2"
                aria-hidden
              />
            </p>
            <p className="truncate text-xs text-fg-3">{game.studio}</p>
          </div>
          <dl className="mt-auto grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt className="text-fg-4">Playing</dt>
              <dd className="mt-0.5 flex items-center gap-1.5 text-fg">
                {game.playing !== null ? (
                  <>
                    <span aria-hidden className="size-1.5 rounded-full bg-ok" />
                    {formatNumber(game.playing)}
                  </>
                ) : (
                  <span className="text-fg-3">Unavailable</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-fg-4">Visits</dt>
              <dd className="mt-0.5 text-fg">
                {game.visits !== null ? formatCompact(game.visits) : '—'}
              </dd>
            </div>
          </dl>
        </div>
      </a>
    </li>
  );
}

/** Live numbers and the experiences behind them. Every figure comes from Roblox at request time. */
export function LiveShowcase({ data }: { data: ShowcaseResponse }) {
  if (data.games.length === 0) {
    return null;
  }
  const { totals } = data;
  return (
    <section id="experiences" className="scroll-mt-14 border-t border-line">
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="t-eyebrow">Experiences</p>
            <h2 className="t-h2 mt-3">Games that run on LuaFlow.</h2>
            <p className="t-lead mt-4 max-w-xl">
              Experiences from studios that use LuaFlow. Player counts and visits come straight from
              Roblox and refresh every minute.
            </p>
          </div>
          {data.isDemo ? (
            <div className="self-start sm:self-end">
              <DemoDataBadge />
            </div>
          ) : null}
        </div>

        <div
          className={cn(
            'mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line hairline',
            'lg:grid-cols-4',
          )}
        >
          <Stat
            label="Playing right now"
            value={totals.playing !== null ? formatNumber(totals.playing) : '—'}
            live={totals.playing !== null}
          />
          <Stat
            label="Total visits"
            value={totals.visits !== null ? formatCompact(totals.visits) : '—'}
          />
          <Stat label="Experiences" value={formatNumber(data.games.length)} />
          <Stat label="Studios" value={formatNumber(data.studios.length)} />
        </div>

        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {data.games.map((game) => (
            <GameCard key={game.universeId} game={game} />
          ))}
        </ul>
      </div>
    </section>
  );
}
