import { ArrowRight, Search, TrendingUp, Users } from 'lucide-react';
import Link from 'next/link';
import { getPublicMarketInsights } from '@/lib/public-market-insights';
import { formatNumber } from '@/lib/format';
import { CountUp } from '@/components/site/fx/count-up';

const POINTS = [
  {
    icon: TrendingUp,
    title: 'Trending and rising',
    body: 'Games gaining players fastest, from player counts shipLua reads from Roblox through the day.',
  },
  {
    icon: Search,
    title: 'Game finder',
    body: 'Filter by genre, players, growth, visits, likes and age. Share the link to any search.',
  },
  {
    icon: Users,
    title: 'Compare and follow',
    body: 'Put up to four games side by side, save the ones to watch, and see which studios make them.',
  },
];

export async function MarketSection() {
  const insights = await getPublicMarketInsights();
  return (
    <section id="market" className="scroll-mt-14">
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 py-24 sm:px-6 md:py-28 lg:grid-cols-2 lg:gap-14">
        <div className="site-reveal order-2 lg:order-1">
          <figure
            aria-label="Market observations from Roblox"
            className="overflow-hidden rounded-xl bg-surface text-left hairline"
          >
            <figcaption className="border-b border-line px-4 py-3 text-sm font-medium text-fg">
              Market · Top observed players
            </figcaption>
            {insights?.top.length ? (
              <ul className="divide-y divide-line">
                {insights.top.slice(0, 4).map((game, index) => (
                  <li key={game.universeId} className="flex items-center gap-3 px-4 py-4">
                    <span className="font-mono text-xs text-fg-3">{index + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {game.name}
                      <span className="block text-xs text-fg-3">
                        {game.genre ?? 'Genre unavailable'}
                      </span>
                    </span>
                    <span className="text-right text-sm text-fg-2 tabular-nums">
                      <CountUp value={game.playing ?? 0} format="compact" /> playing
                      <span className="block text-xs text-fg-3">
                        {game.visits === null
                          ? 'Visits unavailable'
                          : `${formatNumber(game.visits)} lifetime visits`}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-10 text-sm leading-6 text-fg-2">
                Fresh Roblox observations are unavailable right now. Open Market for collected
                history; we never substitute sample numbers here.
              </p>
            )}
            <p className="border-t border-line px-4 py-3 text-xs text-fg-3">
              Tracked experiences only · player readings within the past hour
              {insights?.observedAt
                ? ` · Latest collection ${new Date(insights.observedAt).toISOString().replace('T', ' ').slice(0, 16)} UTC`
                : ''}
            </p>
          </figure>
        </div>
        <div className="site-reveal order-1 lg:order-2">
          <h2 className="t-hero-2 max-w-[14ch]">See what&rsquo;s taking off on Roblox.</h2>
          <p className="t-lead mt-4 max-w-[44ch]">
            Market tracks public Roblox games so you can spot a trend early, study what works, and
            find your next idea.
          </p>
          <div className="mt-6 border-l-2 border-accent pl-4">
            <h3 className="text-sm font-medium text-fg">Market trend insights</h3>
            <p className="mt-2 text-[15px] leading-6 text-fg-2">
              Read top tracked experiences, observed players and lifetime visits, rising weekly
              averages and genre trends from stored Roblox data. Comparisons appear only when enough
              history exists.
            </p>
            <Link
              href="/app"
              className="mt-3 inline-flex items-center gap-1.5 text-sm text-accent hover:text-fg"
            >
              Explore Market in your workspace <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <ul className="site-stagger mt-8 space-y-5">
            {POINTS.map((point) => (
              <li key={point.title} className="flex gap-3">
                <point.icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                <span className="text-[15px] leading-6 text-fg-2">
                  <span className="font-medium text-fg">{point.title}.</span> {point.body}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/signup"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white hover:bg-brand/90"
            >
              Start free <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium text-fg-2 hairline hover:bg-surface-2 hover:text-fg"
            >
              Sign in
            </Link>
          </div>
          <p className="mt-4 text-xs leading-5 text-fg-4">
            Search, trending and compare are free with any account. Public numbers only: no revenue
            or retention for other studios&rsquo; games.
          </p>
        </div>
      </div>
    </section>
  );
}
