import type { ShowcaseGameDto, ShowcaseResponse } from '@luaflow/contracts';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { DemoDataBadge } from '@/components/states';
import { cn } from '@/lib/cn';
import { formatCompact, formatNumber } from '@/lib/format';

/** Below this many studios a moving strip looks empty, so the names sit still in a row. */
const MARQUEE_MIN = 6;
/** Up to this many games, each one gets a large featured card instead of a grid tile. */
const FEATURE_MAX = 2;

/**
 * Studios that build with LuaFlow. A slow strip when there are enough names to fill it (the list
 * is rendered twice for a seamless loop, the copy hidden from assistive tech), otherwise a row.
 */
export function StudioStrip({ studios }: { studios: string[] }) {
  if (studios.length === 0) {
    return null;
  }
  const marquee = studios.length >= MARQUEE_MIN;
  const row = (hidden: boolean) => (
    <ul
      aria-hidden={hidden || undefined}
      className={cn(
        'flex items-center gap-x-12 gap-y-3',
        marquee
          ? 'shrink-0 pr-12 motion-reduce:flex-wrap motion-reduce:justify-center'
          : 'flex-wrap justify-center',
      )}
    >
      {studios.map((studio) => (
        <li
          key={studio}
          className="text-[15px] font-semibold tracking-[-0.02em] whitespace-nowrap text-fg-2"
        >
          {studio}
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label="Studios building with LuaFlow" className="border-y border-line py-8">
      <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-4 px-4 sm:flex-row sm:justify-center sm:gap-10 sm:px-6">
        <p className="shrink-0 text-xs text-fg-3">Studios building with LuaFlow</p>
        {marquee ? (
          <div className="group w-full overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
            <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:w-full motion-reduce:animate-none">
              {row(false)}
              <div className="motion-reduce:hidden">{row(true)}</div>
            </div>
          </div>
        ) : (
          row(false)
        )}
      </div>
    </section>
  );
}

function Playing({ value }: { value: number | null }) {
  if (value === null) {
    return <span className="text-fg-3">Unavailable</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-1.5 rounded-full bg-ok" />
      {formatNumber(value)}
    </span>
  );
}

/** The 16:9 game picture when Roblox has one, otherwise the square icon cropped to fit. */
function Artwork({ game, className }: { game: ShowcaseGameDto; className?: string }) {
  const src = game.thumbnailUrl ?? game.iconUrl;
  return (
    <div className={cn('overflow-hidden bg-surface-2', className)}>
      {src ? (
        // Roblox serves artwork from its CDN; next/image would proxy it for no gain.
        <img
          src={src}
          alt=""
          loading="lazy"
          className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
        />
      ) : (
        <div className="flex size-full items-center justify-center text-4xl font-semibold tracking-[-0.04em] text-fg-4">
          {game.name.slice(0, 1)}
        </div>
      )}
    </div>
  );
}

/** One game given the full width: artwork on the left, live numbers on the right. */
function FeaturedGame({ game }: { game: ShowcaseGameDto }) {
  return (
    <li>
      <a
        href={game.url}
        target="_blank"
        rel="noopener noreferrer"
        className="group grid grid-cols-1 overflow-hidden rounded-xl bg-surface transition-colors hairline hover:bg-surface-2 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"
      >
        <Artwork game={game} className="aspect-video" />
        <div className="flex flex-col justify-between gap-8 p-5 sm:p-7">
          <div>
            <p className="text-xs text-fg-3">{game.studio}</p>
            <p className="mt-1 flex items-center gap-1.5 text-2xl font-semibold tracking-[-0.03em] text-fg">
              {game.name}
              <ArrowUpRight
                className="size-4 text-fg-4 transition-colors group-hover:text-fg-2"
                aria-hidden
              />
            </p>
            <p className="mt-1 text-xs text-fg-3">Opens on roblox.com</p>
          </div>
          <dl className="grid grid-cols-2 gap-6 border-t border-line pt-5">
            <div>
              <dt className="text-xs text-fg-3">Playing now</dt>
              <dd className="mt-1 text-[1.75rem] leading-none font-semibold tracking-[-0.03em] text-fg">
                <Playing value={game.playing} />
              </dd>
            </div>
            <div>
              <dt className="text-xs text-fg-3">Visits</dt>
              <dd className="mt-1 text-[1.75rem] leading-none font-semibold tracking-[-0.03em] text-fg">
                {game.visits !== null ? formatCompact(game.visits) : '—'}
              </dd>
            </div>
          </dl>
        </div>
      </a>
    </li>
  );
}

function GameTile({ game }: { game: ShowcaseGameDto }) {
  return (
    <li>
      <a
        href={game.url}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex h-full flex-col overflow-hidden rounded-xl bg-surface transition-colors hairline hover:bg-surface-2"
      >
        <Artwork game={game} className="aspect-video w-full" />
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
              <dd className="mt-0.5 text-fg">
                <Playing value={game.playing} />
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

/** The live games list: featured cards for a short list, a grid with totals for a long one. */
export function ShowcaseGames({ data }: { data: ShowcaseResponse }) {
  const featured = data.games.length <= FEATURE_MAX;
  const { totals } = data;
  return (
    <div>
      {!featured ? (
        <dl className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line hairline lg:grid-cols-4">
          {[
            ['Playing right now', totals.playing !== null ? formatNumber(totals.playing) : '—'],
            ['Total visits', totals.visits !== null ? formatCompact(totals.visits) : '—'],
            ['Experiences', formatNumber(data.games.length)],
            ['Studios', formatNumber(data.studios.length)],
          ].map(([label, value]) => (
            <div key={label} className="bg-bg px-5 py-6 sm:px-6">
              <dt className="text-xs text-fg-3">{label}</dt>
              <dd className="mt-2 text-[2rem] leading-none font-semibold tracking-[-0.04em] text-fg">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <ul
        className={cn(
          'grid gap-3',
          featured ? 'max-w-[1040px] grid-cols-1' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4',
        )}
      >
        {data.games.map((game) =>
          featured ? (
            <FeaturedGame key={game.universeId} game={game} />
          ) : (
            <GameTile key={game.universeId} game={game} />
          ),
        )}
      </ul>
      <p className="mt-3 text-xs text-fg-3">
        Live from Roblox, refreshed every minute. Shown with each studio&rsquo;s permission.
      </p>
    </div>
  );
}

/** Homepage section: the experiences studios run on LuaFlow, from authorised entries only. */
export function LiveShowcase({ data }: { data: ShowcaseResponse }) {
  if (data.games.length === 0) {
    return null;
  }
  return (
    <section id="experiences" className="scroll-mt-14">
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
        <div className="mb-10 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-end lg:gap-16">
          <div>
            <p className="t-eyebrow flex items-center gap-3">
              Experiences
              {data.isDemo ? <DemoDataBadge /> : null}
            </p>
            <h2 className="t-h2 mt-2">Games run on LuaFlow.</h2>
          </div>
          <p className="max-w-xl text-[15px] leading-7 text-fg-2">
            Experiences from studios that use LuaFlow, with player numbers straight from Roblox.{' '}
            <Link
              href="/experiences"
              className="text-fg underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-fg-3"
            >
              See all experiences
            </Link>
          </p>
        </div>
        <ShowcaseGames data={data} />
      </div>
    </section>
  );
}
