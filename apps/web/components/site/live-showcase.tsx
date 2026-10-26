import type { ShowcaseGameDto, ShowcaseResponse } from '@luaflow/contracts';
import {
  Activity,
  ArrowUpRight,
  Database,
  Play,
  Receipt,
  ShieldAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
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
  // A strip with one name reads as padding, so it waits until there are at least two studios.
  if (studios.length < 2) {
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
          className="[font-family:var(--font-hero)] text-xl font-bold tracking-[-0.03em] whitespace-nowrap text-fg"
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

/** Game art fills the card; name, studio and live numbers sit over the bottom of the image. */
function ArtCard({ game, large = false }: { game: ShowcaseGameDto; large?: boolean }) {
  return (
    <li>
      <a
        href={game.url}
        target="_blank"
        rel="noopener noreferrer"
        className="group relative block overflow-hidden rounded-2xl bg-surface-2 shadow-[0_0_0_1px_rgb(255_255_255/0.06)] transition-shadow hover:shadow-[0_0_0_1px_rgb(255_255_255/0.22),0_24px_60px_-24px_rgb(0_0_0/0.9)]"
      >
        <Artwork game={game} className="aspect-video w-full" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.85),rgb(0_0_0/0.15)_45%,transparent_70%)]"
        />
        <div
          className={cn(
            'absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-x-6 gap-y-2',
            large ? 'p-6 sm:p-8' : 'p-4',
          )}
        >
          <div className="min-w-0">
            <p className="text-xs text-white/70">{game.studio}</p>
            <p
              className={cn(
                'flex items-center gap-1.5 font-semibold tracking-[-0.03em] text-white',
                large ? 't-hero-2' : 'text-lg',
              )}
            >
              <span className="truncate">{game.name}</span>
              <ArrowUpRight
                className="size-4 shrink-0 text-white/60 transition-colors group-hover:text-white"
                aria-hidden
              />
            </p>
          </div>
          <dl className={cn('flex gap-6 text-white', large ? 'text-base' : 'text-xs')}>
            <div className="flex items-center gap-2">
              <Users
                className={cn('shrink-0 text-white/70', large ? 'size-5' : 'size-4')}
                aria-hidden
              />
              <div className="flex flex-col-reverse">
                <dt className="text-[11px] leading-tight text-white/60">playing now</dt>
                <dd className="font-semibold leading-tight">
                  <Playing value={game.playing} />
                </dd>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Play
                className={cn('shrink-0 text-white/70', large ? 'size-5' : 'size-4')}
                aria-hidden
              />
              <div className="flex flex-col-reverse">
                <dt className="text-[11px] leading-tight text-white/60">total visits</dt>
                <dd className="font-semibold leading-tight">
                  {game.visits !== null ? formatCompact(game.visits) : '—'}
                </dd>
              </div>
            </div>
          </dl>
        </div>
      </a>
    </li>
  );
}

/** The live games list: one large art card for a short list, a grid of art cards for a long one. */
export function ShowcaseGames({
  data,
  align = 'center',
}: {
  data: ShowcaseResponse;
  align?: 'center' | 'start';
}) {
  const featured = data.games.length <= FEATURE_MAX;
  const centered = featured && align === 'center';
  return (
    <div>
      <ul
        className={cn(
          'grid gap-4',
          featured
            ? cn('grid-cols-1', centered && 'mx-auto max-w-[960px]')
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
        )}
      >
        {data.games.map((game) => (
          <ArtCard key={game.universeId} game={game} large={featured} />
        ))}
      </ul>
      <p className={cn('mt-4 text-xs text-fg-3', centered && 'text-center')}>
        Live from Roblox, refreshed every minute. Shown with each studio&rsquo;s permission.
      </p>
    </div>
  );
}

const PROMISES: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: ShieldAlert,
    title: 'Exploitable remotes',
    body: 'Handlers that trust an amount, price or target sent by the client.',
  },
  {
    icon: Receipt,
    title: 'Lost purchases',
    body: 'Products sold without a receipt handler, or granted twice.',
  },
  {
    icon: Database,
    title: 'Rollbacks and lost saves',
    body: 'DataStore calls without retries, session locks or a save on shutdown.',
  },
  {
    icon: Activity,
    title: 'Crashes and memory leaks',
    body: 'Crash rate by version and memory by server age from Roblox analytics.',
  },
];

/** Homepage section: the experiences studios run on LuaFlow, from authorised entries only. */
export function LiveShowcase({ data }: { data: ShowcaseResponse }) {
  if (data.games.length === 0) {
    return null;
  }
  return (
    <section id="experiences" className="scroll-mt-14">
      <StudioStrip studios={data.studios} />
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-12 px-4 py-20 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:gap-16">
        <div>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="t-eyebrow flex items-center gap-3">
                Experiences
                {data.isDemo ? <DemoDataBadge /> : null}
              </p>
              <h2 className="t-hero-2 mt-2">Games running on LuaFlow</h2>
            </div>
            <Link
              href="/experiences"
              className="inline-flex items-center gap-1 text-sm text-fg-2 transition-colors hover:text-fg"
            >
              All experiences <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <ShowcaseGames data={data} align="start" />
        </div>
        <div className="lg:pt-14">
          <h3 className="text-xl font-semibold tracking-[-0.02em]">
            Catch issues before they reach your players.
          </h3>
          <ul className="mt-6 space-y-5">
            {PROMISES.map((item) => (
              <li key={item.title} className="flex gap-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-2 hairline">
                  <item.icon className="size-4" aria-hidden />
                </span>
                <div>
                  <p className="text-sm font-medium text-fg">{item.title}</p>
                  <p className="mt-0.5 text-sm leading-6 text-fg-2">{item.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
