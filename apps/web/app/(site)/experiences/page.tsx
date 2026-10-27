import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ExperienceSphere } from '@/components/site/experience-sphere';
import { Button } from '@/components/ui/button';
import { getExampleGames } from '@/lib/example-games';

export const metadata: Metadata = {
  title: 'Experiences',
  description: 'Popular Roblox games right now, with live public numbers and screenshots.',
};

export default async function ExperiencesPage() {
  const examples = await getExampleGames();

  return (
    <>
      <div className="mx-auto max-w-[1200px] px-4 pt-16 pb-6 sm:px-6 md:pt-24">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-end lg:gap-16">
          <div>
            <p className="t-eyebrow">Experiences</p>
            <h1 className="t-h2 mt-2 md:text-[2.75rem]">Popular on Roblox right now.</h1>
          </div>
          <p className="t-lead max-w-xl">
            Live player counts and screenshots from Roblox&rsquo;s most-played games. Public games
            shown as examples, not ShipLua customers.
          </p>
        </div>
      </div>

      {examples.length > 0 ? (
        <section className="pb-12 md:pb-16">
          <ExperienceSphere games={examples} />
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
