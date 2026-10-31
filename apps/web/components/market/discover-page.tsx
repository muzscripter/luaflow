'use client';

import {
  MARKET_SECTION_PRESETS,
  MARKET_WINDOWS,
  type MarketCardDto,
  type MarketDiscoverResponse,
  type MarketSection,
  type MarketThemeDto,
  type MarketWindow,
} from '@luaflow/contracts';
import { ChevronLeft, ChevronRight, Info, Search, Sparkles, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { InfoTip } from '@/components/dash/hint';
import { ToggleGroup } from '@/components/dash/toggle-group';
import { EmptyState } from '@/components/states';
import { Input, Select } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import {
  SECTION_INFO,
  WINDOW_LABEL,
  useMarketDiscover,
  useMarketFacets,
  useMarketThemes,
} from '@/lib/market';
import { GameImage, Growth } from './bits';
import { GameCard, GameCardSkeleton } from './game-card';
import { useOpenRobloxLink } from './roblox-search';
import { MarketMeta, MarketShell } from './shell';

const isWindow = (v: string | null): v is MarketWindow =>
  v !== null && (MARKET_WINDOWS as readonly string[]).includes(v);

/** Finder link for a section's preset, with the page's window and genre carried over. */
export function sectionHref(
  base: string,
  key: MarketSection,
  window: MarketWindow,
  genre: string | null,
) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(MARKET_SECTION_PRESETS[key])) {
    if (typeof v === 'string' || typeof v === 'number') q.set(k, String(v));
  }
  q.set('window', window);
  if (genre) q.set('genre', genre);
  return `${base}?${q.toString()}`;
}

/** Market home: scrollable discovery rows, like Roblox Discover, built from our own readings. */
export function DiscoverPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { href } = useOrg();
  const window: MarketWindow = isWindow(params.get('window'))
    ? (params.get('window') as MarketWindow)
    : '7d';
  const genre = params.get('genre');
  const discover = useMarketDiscover(window, genre);
  const facets = useMarketFacets();
  const [q, setQ] = useState('');
  const go = (next: { window?: MarketWindow; genre?: string | null }) => {
    const s = new URLSearchParams();
    s.set('window', next.window ?? window);
    const g = next.genre === undefined ? genre : next.genre;
    if (g) s.set('genre', g);
    router.replace(`${href('/market')}?${s.toString()}`, { scroll: false });
  };
  const openLink = useOpenRobloxLink();
  const search = (e: FormEvent) => {
    e.preventDefault();
    if (openLink.open(q)) return;
    const s = new URLSearchParams({ sort: 'popularity', window });
    if (q.trim()) s.set('q', q.trim());
    if (genre) s.set('genre', genre);
    router.push(`${href('/market/finder')}?${s.toString()}`);
  };
  const data = discover.data;
  return (
    <MarketShell
      title="Market"
      description="Find Roblox games that are taking off, see why, and follow them. Built from shipLua's own readings of Roblox's public numbers."
      meta={
        data ? (
          <MarketMeta
            isDemo={data.isDemo}
            tracked={data.tracked}
            observedAt={data.observedAt}
            cadence={data.cadence}
          />
        ) : null
      }
      filters={
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <form onSubmit={search} className="relative min-w-0 flex-1 sm:max-w-md" role="search">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-3"
              aria-hidden
            />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search games, creators or links"
              aria-label="Search games or creators, or paste a Roblox game link"
              className="pl-8"
            />
          </form>
          <div className="flex h-9 items-center gap-2">
            <Select
              aria-label="Genre"
              value={genre ?? ''}
              onChange={(e) => go({ genre: e.target.value || null })}
              className="min-w-0 flex-1 sm:w-44 sm:flex-none"
            >
              <option value="">All genres</option>
              {(facets.data?.genres ?? []).map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name} ({g.games})
                </option>
              ))}
            </Select>
            <ToggleGroup
              label="Growth window"
              size="md"
              value={window}
              onChange={(w) => go({ window: w })}
              options={MARKET_WINDOWS.map((w) => ({
                value: w,
                label: w,
                title: `Last ${WINDOW_LABEL[w]}`,
              }))}
            />
          </div>
        </div>
      }
    >
      {discover.isPending ? (
        <div className="space-y-8" aria-busy="true" aria-label="Loading">
          {[0, 1].map((i) => (
            <div key={i} className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {[0, 1, 2, 3, 4].map((j) => (
                <GameCardSkeleton key={j} />
              ))}
            </div>
          ))}
        </div>
      ) : discover.isError ? (
        <EmptyState icon={TrendingUp} title="Market could not be loaded">
          {discover.error.message}
        </EmptyState>
      ) : (
        <DiscoverBody data={discover.data} window={window} genre={genre} />
      )}
    </MarketShell>
  );
}

function DiscoverBody({
  data,
  window,
  genre,
}: {
  data: MarketDiscoverResponse;
  window: MarketWindow;
  genre: string | null;
}) {
  if (!data.collecting) {
    return (
      <EmptyState icon={TrendingUp} title="Market is not collecting on this server yet">
        Market reads Roblox&apos;s public charts and game pages in the background. An admin turns it
        on with MARKET_SOURCE=roblox on the worker and API.
      </EmptyState>
    );
  }
  const byKey = new Map(data.sections.map((s) => [s.key, s]));
  const found = byKey.get('found-early');
  return (
    <div className="space-y-9 pb-16">
      {data.tracked > 0 && data.scored < data.tracked * 0.5 ? (
        <p className="flex items-start gap-2 rounded-lg bg-surface px-3 py-2.5 text-xs text-fg-2 hairline">
          <Info className="mt-px size-3.5 shrink-0 text-fg-3" aria-hidden />
          {data.scored.toLocaleString('en')} of {data.tracked.toLocaleString('en')} tracked games
          have a comparable week of readings. Until a game has one, the week lists rank it on its
          last 24 hours against the day before, at half weight. Nothing is estimated.
        </p>
      ) : null}
      {found && found.games.length > 0 ? (
        <Row
          sectionKey="found-early"
          games={found.games}
          total={found.total}
          window={window}
          genre={genre}
          featured
        />
      ) : null}
      <Themes />
      {(
        [
          'trending',
          'fastest',
          'rising',
          'recent',
          'popular',
          'gainers',
          'visit-gainers',
          'drops',
          'gems',
        ] as const
      ).map((key) => {
        const s = byKey.get(key);
        if (key === 'fastest' && s && s.games.length === 0) return null;
        return s ? (
          <Row
            key={key}
            sectionKey={key}
            games={s.games}
            total={s.total}
            window={window}
            genre={genre}
            fallback={s.fallback}
          />
        ) : null;
      })}
      {found && found.games.length === 0 ? (
        <p className="text-xs text-fg-3">
          <Sparkles className="mr-1 inline size-3.5" aria-hidden />
          Found early is empty for now. A game qualifies once our first stored reading shows it
          under 1,000 players and it has since tripled; no game is labelled early without that
          record.
        </p>
      ) : null}
    </div>
  );
}

function Row({
  sectionKey,
  games,
  total,
  window,
  genre,
  featured = false,
  fallback = null,
}: {
  sectionKey: MarketSection;
  games: MarketCardDto[];
  total: number;
  window: MarketWindow;
  genre: string | null;
  featured?: boolean;
  fallback?: MarketDiscoverResponse['sections'][number]['fallback'];
}) {
  const { href } = useOrg();
  const info = SECTION_INFO[sectionKey];
  const scroller = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) =>
    scroller.current?.scrollBy({
      left: dir * scroller.current.clientWidth * 0.9,
      behavior: 'smooth',
    });
  const id = `market-section-${sectionKey}`;
  return (
    <section
      aria-labelledby={id}
      className={cn(
        featured && 'rounded-2xl bg-gradient-to-b from-brand/10 to-transparent p-4 hairline',
      )}
    >
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id={id}
            className="flex items-center gap-1.5 text-base font-semibold tracking-[-0.01em]"
          >
            {featured ? <Sparkles className="size-4 text-brand" aria-hidden /> : null}
            {info.title}
            <span className="font-mono text-xs font-normal text-fg-3 tabular-nums">{total}</span>
            <InfoTip title={info.title}>
              {info.about}
              {fallback ? (
                <>
                  {' '}
                  Topped up from Roblox&apos;s{' '}
                  {fallback === 'roblox-trending' ? 'Trending' : 'Up-and-coming'} chart while our
                  own history builds.
                </>
              ) : null}
            </InfoTip>
          </h2>
          <p className="mt-0.5 truncate text-xs text-fg-3">{info.summary}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {games.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => scroll(-1)}
                className="hidden size-7 items-center justify-center rounded-md text-fg-2 hover:bg-surface-2 sm:inline-flex"
                aria-label={`Scroll ${info.title} left`}
              >
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => scroll(1)}
                className="hidden size-7 items-center justify-center rounded-md text-fg-2 hover:bg-surface-2 sm:inline-flex"
                aria-label={`Scroll ${info.title} right`}
              >
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </>
          ) : null}
          <Link
            href={sectionHref(href('/market/finder'), sectionKey, window, genre)}
            className="h-7 rounded-md px-2 text-xs leading-7 font-medium text-fg hover:bg-surface-2"
          >
            See all
          </Link>
        </div>
      </div>
      {games.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-xs text-fg-3">
          No games here yet for this window. Lists fill in as readings build up.
        </p>
      ) : (
        <ScrollRow scrollerRef={scroller}>
          {games.map((g, i) => (
            <GameCard
              key={g.universeId}
              game={g}
              window={window}
              rank={i + 1}
              className="w-[220px] shrink-0 snap-start sm:w-[250px]"
            />
          ))}
        </ScrollRow>
      )}
    </section>
  );
}

/** A horizontal snap row that fades out at the right edge while more is off-screen. */
function ScrollRow({
  children,
  scrollerRef,
}: {
  children: ReactNode;
  scrollerRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const own = useRef<HTMLDivElement>(null);
  const ref = scrollerRef ?? own;
  const [more, setMore] = useState(false);
  const check = useCallback(() => {
    const el = ref.current;
    if (el) setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, [ref]);
  useEffect(() => {
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [check]);
  return (
    <div
      ref={ref}
      onScroll={check}
      className={cn(
        'scrollbar-thin -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2',
        more && '[mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)]',
      )}
    >
      {children}
    </div>
  );
}

/** Themes gaining players across several games, e.g. every "bike" game at once. */
function Themes() {
  const themes = useMarketThemes();
  const list = themes.data?.themes ?? [];
  if (list.length === 0) return null;
  return (
    <section aria-labelledby="market-themes">
      <div className="mb-3">
        <h2
          id="market-themes"
          className="flex items-center gap-1.5 text-base font-semibold tracking-[-0.01em]"
        >
          <TrendingUp className="size-4 text-brand" aria-hidden />
          Trending themes
          <InfoTip title="Trending themes">
            Words and Roblox subgenres shared by three or more tracked games, ranked by their
            combined week-over-week players and how many are on Roblox&apos;s Trending and
            Up-and-coming charts.
          </InfoTip>
        </h2>
        <p className="mt-0.5 text-xs text-fg-3">Themes gaining players across several games.</p>
      </div>
      <ScrollRow>
        {list.map((t) => (
          <ThemeCard key={`${t.kind}:${t.theme}`} theme={t} />
        ))}
      </ScrollRow>
    </section>
  );
}

function ThemeCard({ theme }: { theme: MarketThemeDto }) {
  const { href } = useOrg();
  const q = new URLSearchParams({ sort: 'trending' });
  // Stored tags filter on the tag; name words search names; subgenres filter on Roblox's tag.
  if (theme.kind === 'tag') q.set('tag', theme.theme);
  else if (theme.kind === 'word') q.set('q', theme.theme);
  else q.set('subgenre', theme.theme);
  return (
    <Link
      href={`${href('/market/finder')}?${q.toString()}`}
      className="group w-[230px] shrink-0 snap-start rounded-xl bg-surface p-3 hairline transition-shadow hover:shadow-pop"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="truncate text-sm font-medium capitalize">
          {theme.kind === 'subgenre' ? theme.theme : `${theme.theme} games`}
        </p>
        {theme.change7 !== null ? (
          <Growth value={theme.change7} className="shrink-0 text-xs" />
        ) : null}
      </div>
      <p className="mt-0.5 text-2xs text-fg-3">
        {theme.games} games
        {theme.onCharts > 0 ? ` · ${theme.onCharts} on Roblox charts` : ''}
      </p>
      {theme.change7 === null ? <Growth value={null} needsData className="mt-1 block" /> : null}
      <div className="mt-2 flex -space-x-1.5">
        {theme.top.map((g) => (
          <GameImage
            key={g.universeId}
            game={{ ...g, thumbnailUrl: null }}
            wide={false}
            className="size-8 rounded-md ring-2 ring-surface"
          />
        ))}
      </div>
    </Link>
  );
}
