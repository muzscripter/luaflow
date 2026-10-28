import { ArrowRight, Search, TrendingUp, Users } from 'lucide-react';
import Link from 'next/link';
import { DemoDataBadge } from '@/components/states';
import { CountUp } from '@/components/site/fx/count-up';

/*
 * Homepage: the Market, shipLua's game discovery. The preview is laid out like Market's "Rising
 * now" list; games and numbers are fictional and labelled. Claims stay inside what Market reads:
 * public player counts over time, visits, likes and genres, never other studios' revenue.
 */

const RISING = [
  { name: 'Bike Obby Rush', genre: 'Obby', players: 48_200, growth: '+412%', hue: 222 },
  { name: 'Garden Tycoon 2', genre: 'Tycoon', players: 131_000, growth: '+188%', hue: 152 },
  { name: 'Haunted Hotel', genre: 'Horror', players: 22_900, growth: '+164%', hue: 266 },
  { name: 'Pet Racing', genre: 'Simulator', players: 61_400, growth: '+97%', hue: 34 },
];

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

function Spark({ hue, seed }: { hue: number; seed: number }) {
  const values = Array.from({ length: 16 }, (_, i) => 4 + i * i * 0.06 + Math.sin(i + seed) * 1.2);
  const max = Math.max(...values);
  const points = values
    .map((v, i) => `${((i / 15) * 100).toFixed(1)},${(22 - (v / max) * 20).toFixed(1)}`)
    .join(' ');
  return (
    <svg viewBox="0 0 100 24" className="h-6 w-24" preserveAspectRatio="none" aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke={`hsl(${hue} 80% 70%)`}
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className="site-chart-line"
      />
    </svg>
  );
}

export function MarketSection() {
  return (
    <section id="market" className="scroll-mt-14">
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-center gap-10 px-4 py-20 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
        <div className="site-reveal order-2 lg:order-1">
          <figure
            aria-label="Example Market list of rising games"
            className="overflow-hidden rounded-xl bg-surface text-left hairline"
          >
            <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
              <span className="text-[13px] font-medium text-fg">Market</span>
              <span className="text-2xs text-fg-3">Rising now · last 7 days</span>
              <span className="ml-auto">
                <DemoDataBadge />
              </span>
            </div>
            <ul className="site-stagger divide-y divide-line">
              {RISING.map((game, index) => (
                <li key={game.name} className="flex items-center gap-3 px-4 py-3">
                  <span className="w-4 font-mono text-2xs text-fg-4">{index + 1}</span>
                  <span
                    aria-hidden
                    className="size-10 shrink-0 rounded-lg"
                    style={{
                      background: `linear-gradient(135deg, hsl(${game.hue} 70% 55%), hsl(${game.hue + 30} 60% 30%))`,
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-fg">{game.name}</span>
                    <span className="block text-2xs text-fg-4">{game.genre}</span>
                  </span>
                  <Spark hue={game.hue} seed={index} />
                  <span className="w-20 text-right">
                    <span className="block text-sm text-fg tabular-nums">
                      <CountUp value={game.players} format="compact" delay={index * 90} />
                    </span>
                    <span className="block text-2xs text-ok">{game.growth}</span>
                  </span>
                </li>
              ))}
            </ul>
          </figure>
          <p className="mt-3 text-center text-xs text-fg-3">
            Example list. Game names and numbers are made up.
          </p>
        </div>
        <div className="site-reveal order-1 lg:order-2">
          <p className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-2.5 py-1 text-xs font-medium text-accent">
            Free discovery · any account
          </p>
          <h2 className="t-hero-2 max-w-[14ch]">See what&rsquo;s taking off on Roblox.</h2>
          <p className="t-lead mt-4 max-w-[44ch]">
            Start with Market before you connect a game. Spot a trend early, study what works, and
            find your next idea &mdash; free with signup.
          </p>
          <div className="mt-6 border-l-2 border-accent pl-4">
            <h3 className="text-sm font-medium text-fg">Market trend insights · Coming soon</h3>
            <p className="mt-2 text-sm leading-6 text-fg-2">
              Go beyond discovery with upcoming insights into rising games, genre momentum and
              shifts in player interest across Roblox.
            </p>
            <Link
              href="/roadmap#market-insights"
              className="mt-3 inline-flex items-center gap-1.5 text-sm text-accent hover:text-fg"
            >
              Follow the roadmap <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <ul className="site-stagger mt-8 space-y-5">
            {POINTS.map((point) => (
              <li key={point.title} className="flex gap-3">
                <point.icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                <span className="text-sm leading-6 text-fg-2">
                  <span className="font-medium text-fg">{point.title}.</span> {point.body}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link
              href="/signup"
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white hover:bg-brand/90"
            >
              Browse Market free <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link href="/pricing" className="text-sm text-fg-2 underline underline-offset-4">
              What paid plans add
            </Link>
          </div>
          <p className="mt-4 text-xs leading-5 text-fg-4">
            Search, trending and compare are free. Some opportunity details unlock on paid plans.
            Public numbers only: no revenue or retention for other studios&rsquo; games.
          </p>
        </div>
      </div>
    </section>
  );
}
