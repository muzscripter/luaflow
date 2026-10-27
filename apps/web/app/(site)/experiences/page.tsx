import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ExperienceSphere } from '@/components/site/experience-sphere';
import { GameMarquee } from '@/components/site/game-marquee';
import { Button } from '@/components/ui/button';
import { getExampleGames } from '@/lib/example-games';

export const metadata: Metadata = {
  title: 'Experiences',
  description: 'Popular Roblox games right now, with live player counts from Roblox.',
};

export default async function ExperiencesPage() {
  const examples = await getExampleGames();

  return (
    <>
      <div className="mx-auto max-w-[1200px] px-4 pt-16 pb-6 sm:px-6 md:pt-24">
        <h1 className="t-h2 md:text-[2.75rem]">Experiences</h1>
      </div>

      {examples.length > 0 ? (
        <section className="pt-6 pb-16 md:pb-24">
          <ExperienceSphere games={examples} fallback={<GameMarquee games={examples} />} />
        </section>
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
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center">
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
