import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ExperienceSphere } from '@/components/site/experience-sphere';
import { ShowcaseGames, StudioStrip } from '@/components/site/live-showcase';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { getExampleGames } from '@/lib/example-games';
import { getShowcase } from '@/lib/showcase';

export const metadata: Metadata = {
  title: 'Experiences',
  description: 'Roblox experiences from studios that use ShipLua, with live numbers from Roblox.',
};

export default async function ExperiencesPage() {
  const [showcase, examples] = await Promise.all([getShowcase(), getExampleGames()]);

  return (
    <>
      <div className="mx-auto max-w-[1200px] px-4 pt-16 pb-12 sm:px-6 md:pt-24">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-end lg:gap-16">
          <div>
            <p className="t-eyebrow flex items-center gap-3">
              Experiences
              {showcase?.isDemo ? <DemoDataBadge /> : null}
            </p>
            <h1 className="t-h2 mt-2 md:text-[2.75rem]">Games run on ShipLua.</h1>
          </div>
          <p className="t-lead max-w-xl">
            Roblox experiences from studios that use ShipLua and agreed to be listed. Player counts
            and visits come from Roblox, never from us.
          </p>
        </div>
      </div>

      {showcase && showcase.games.length > 0 ? (
        <>
          <StudioStrip studios={showcase.studios} />
          <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 md:py-16">
            <ShowcaseGames data={showcase} />
          </div>
        </>
      ) : (
        <div className="mx-auto max-w-[1200px] px-4 pb-12 sm:px-6">
          <div className="rounded-xl bg-surface px-6 py-14 text-center hairline">
            <p className="text-[15px] text-fg">No experiences are listed right now.</p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-fg-3">
              Listings appear here once a studio approves them and Roblox returns their numbers.
            </p>
          </div>
        </div>
      )}

      {examples.length > 0 ? (
        <section className="site-reveal pt-8 pb-12 md:pb-16">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
            <h2 className="t-h3">Popular on Roblox right now</h2>
            <p className="mt-1 text-sm text-fg-3">
              Public Roblox games shown as examples, not ShipLua customers.
            </p>
          </div>
          <ExperienceSphere games={examples} />
        </section>
      ) : null}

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
