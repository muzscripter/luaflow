import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ExperienceGrid } from '@/components/site/experience-grid';
import { ExperienceSphere } from '@/components/site/experience-sphere';
import { CountUp } from '@/components/site/fx/count-up';
import { GameMarquee } from '@/components/site/game-marquee';
import { Button } from '@/components/ui/button';
import { getExampleGames } from '@/lib/example-games';

export const metadata: Metadata = {
  title: 'Experiences',
  description: 'Popular Roblox games right now, with live player counts from Roblox.',
};

export default async function ExperiencesPage() {
  const examples = await getExampleGames();
  const playing = examples.reduce((total, game) => total + game.playing, 0);

  return (
    <>
      <div className="mx-auto max-w-[1200px] px-4 pt-16 pb-6 sm:px-6 md:pt-24">
        <p className="t-eyebrow motion-safe:animate-fade-up">Experiences</p>
        <h1 className="t-hero mt-3 max-w-[18ch] motion-safe:animate-fade-up motion-safe:[animation-delay:80ms]">
          Popular on Roblox right now
        </h1>
        {examples.length > 0 ? (
          <p className="t-lead mt-5 max-w-xl text-fg-3 motion-safe:animate-fade-up motion-safe:[animation-delay:160ms]">
            <CountUp
              value={playing}
              format="integer"
              delay={200}
              duration={1800}
              className="font-medium text-fg tabular-nums"
            />{' '}
            people are playing these {examples.length} games this minute. Drag the sphere to look
            around. They are public Roblox games shown as examples, not ShipLua customers.
          </p>
        ) : null}
      </div>

      {examples.length > 0 ? (
        <>
          <section className="site-reveal pt-6 pb-10 md:pb-16">
            <ExperienceSphere games={examples} fallback={<GameMarquee games={examples} />} />
          </section>
          <section className="mx-auto max-w-[1200px] px-4 pb-20 sm:px-6 md:pb-28">
            <div className="site-reveal mb-8 flex flex-wrap items-end justify-between gap-3">
              <h2 className="t-h2">Most played this minute</h2>
              <p className="text-xs text-fg-4">Live from Roblox, refreshed every two minutes</p>
            </div>
            <ExperienceGrid games={examples} />
          </section>
        </>
      ) : (
        <div className="mx-auto max-w-[1200px] px-4 pb-12 sm:px-6">
          <div className="rounded-xl bg-surface px-6 py-14 text-center hairline">
            <p className="text-[15px] text-fg">Roblox did not answer just now.</p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-fg-3">
              The games load from Roblox&rsquo;s public numbers. Try again in a minute.
            </p>
          </div>
        </div>
      )}

      <section className="border-t border-line bg-bg-subtle">
        <div className="site-reveal mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center">
          <div>
            <h2 className="text-xl font-semibold tracking-[-0.02em]">
              Run your studio on ShipLua?
            </h2>
            <p className="mt-1.5 text-sm text-fg-2">
              Tell us about your game and we&rsquo;ll add it once you approve the listing.
            </p>
          </div>
          <Button asChild variant="primary" size="lg">
            <Link href="/contact">
              Feature your game <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
