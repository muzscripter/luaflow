import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { getPublicMarketInsights } from '@/lib/public-market-insights';
import { MarketDemo } from './market-demo';

/** Homepage Market row: real readings, clickable like the dashboard. Hidden when there are none. */
export async function MarketShowcase() {
  const insights = await getPublicMarketInsights();
  if (!insights || (insights.top.length === 0 && insights.rising.length === 0)) return null;
  return (
    <section id="market" aria-labelledby="market-title" className="scroll-mt-14">
      <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 md:py-24">
        <div className="site-reveal flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="t-eyebrow text-brand">Market</p>
            <h2 id="market-title" className="t-hero-2 mt-3 max-w-[20ch]">
              See what’s rising on Roblox before it peaks.
            </h2>
            <p className="t-lead mt-4 max-w-[56ch]">
              shipLua reads player counts from Roblox through the day, so you can spot rising games
              and themes early. Click a game to see what the Market page shows.
            </p>
          </div>
          <Link
            href="/market"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-fg-2 hover:text-fg"
          >
            Open Market <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="site-reveal mt-10">
          <MarketDemo insights={insights} />
          <p className="mt-3 text-center text-xs text-fg-3">
            Live public Roblox games and player counts, read by shipLua. They are examples, not
            shipLua customers.
          </p>
        </div>
      </div>
    </section>
  );
}
