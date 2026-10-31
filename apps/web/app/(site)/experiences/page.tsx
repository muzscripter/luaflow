import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ExperienceStage } from '@/components/site/experience-stage';
import { Button } from '@/components/ui/button';
import { getExampleGames } from '@/lib/example-games';
import { pageMetadata } from '@/lib/page-meta';

export const metadata: Metadata = pageMetadata('experiences');

export default async function ExperiencesPage() {
  const examples = await getExampleGames();

  return (
    <>
      {/* Touch devices may get the flat game strip: start its first icons with the HTML. */}
      {examples
        .slice(0, 2)
        .map((game) =>
          game.iconSmallUrl ? (
            <link
              key={game.universeId}
              rel="preload"
              as="image"
              href={game.iconSmallUrl}
              media="(pointer: coarse)"
            />
          ) : null,
        )}
      {examples.length > 0 ? (
        <ExperienceStage games={examples} />
      ) : (
        <div className="mx-auto max-w-[1200px] px-4 pt-24 pb-12 sm:px-6">
          <h1 className="t-hero mb-8">Popular on Roblox right now</h1>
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
              Run your studio on shipLua?
            </h2>
            <p className="mt-1.5 text-sm text-fg-2">
              Tell us about your game and we&rsquo;ll add it once you approve the listing.
            </p>
          </div>
          <Button asChild variant="primary" size="lg" className="min-h-11">
            <Link href="/contact">
              Feature your game <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
