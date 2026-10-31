'use client';

import Link from 'next/link';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { DemoDataBadge } from '@/components/states';
import { Kpi, KpiRow } from '@/components/dash/kpi';
import { useOrg } from './org-context';
import type { FeatureHelpInfo } from './feature-help';

/** Clearly labelled stand-in numbers so an empty studio can see the product before Roblox is connected. */
export const SAMPLE_GAME = {
  name: 'Harbor Tycoon',
  playing: '1,284',
  retention: '28%',
  crash: '0.4%',
  revenue: '12.4k',
  spark: [820, 910, 880, 1040, 990, 1120, 1284],
};

export const SAMPLE_HELP: FeatureHelpInfo = {
  title: 'Sample data',
  body: 'These numbers are an example, not a game you own. They disappear from the home page once you add a real experience.',
  href: '/docs/what-shiplua-does',
};

/** A compact preview for Home and the empty Experiences tab. */
export function SamplePreview() {
  const { href } = useOrg();
  return (
    <section aria-label="Sample game" className="rounded-lg bg-surface p-4 hairline shadow-panel">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-medium text-fg">
          <Link href={href('/experiences/sample')} className="hover:underline">
            {SAMPLE_GAME.name}
          </Link>
        </h2>
        <DemoDataBadge />
      </div>
      <p className="mt-1 max-w-2xl text-xs leading-5 text-fg-2">
        An example of what this page looks like after a game is connected. Nothing here is yours,
        and shipLua is not reading a Roblox account.
      </p>
      <div className="mt-4">
        <SampleKpis />
      </div>
    </section>
  );
}

export function SampleKpis() {
  return (
    <KpiRow label="Sample, last 7 days" minTileWidth="9rem">
      <Kpi
        label="Playing now"
        family="players"
        delta={{ value: 0.12, period: 'sample' }}
        value={SAMPLE_GAME.playing}
        spark={SAMPLE_GAME.spark}
        hint="Sample"
      />
      <Kpi
        label="Day-1 retention"
        family="retention"
        value={SAMPLE_GAME.retention}
        delta={{ value: 0.04, period: 'sample' }}
        hint="Sample"
      />
      <Kpi
        label="Crash rate"
        family="stability"
        value={SAMPLE_GAME.crash}
        delta={{ value: -0.08, better: 'lower', period: 'sample' }}
        hint="Sample"
      />
      <Kpi
        label="Robux, 7 days"
        family="revenue"
        value={SAMPLE_GAME.revenue}
        delta={{ value: 0.09, period: 'sample' }}
        hint="Sample"
      />
    </KpiRow>
  );
}

/** A full page of the same sample, opened like a game but never stored. */
export function SampleGamePage() {
  return (
    <>
      <PageHeader
        title={SAMPLE_GAME.name}
        description="A preview of a connected game. These figures are sample data, not a live experience."
        help={SAMPLE_HELP}
        meta={<DemoDataBadge />}
      />
      <PageBody className="space-y-6">
        <SampleKpis />
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-lg bg-surface p-4 hairline shadow-panel">
            <h2 className="text-sm font-medium">Players by day</h2>
            <p className="mt-1 text-xs text-fg-2">
              Sample only. A real game uses Roblox analytics.
            </p>
            <ul className="mt-4 space-y-2">
              {[
                ['Mon', 82],
                ['Tue', 74],
                ['Wed', 90],
                ['Thu', 68],
                ['Fri', 100],
                ['Sat', 96],
                ['Sun', 88],
              ].map(([day, width]) => (
                <li key={String(day)} className="flex items-center gap-3 text-xs text-fg-2">
                  <span className="w-8">{day}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
                    <span
                      className="block h-full rounded-full bg-accent"
                      style={{ width: `${width}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-lg bg-surface p-4 hairline shadow-panel">
            <h2 className="text-sm font-medium">What a real game shows</h2>
            <ul className="mt-3 space-y-2 text-sm text-fg-2">
              <li>Daily players, retention and revenue from Roblox, labelled with their source.</li>
              <li>Crash rate and server health, once analytics access is granted.</li>
              <li>Updates, tasks and code reviews for that experience.</li>
            </ul>
            <p className="mt-4 text-xs text-fg-3">
              Add your game from Experiences. Signing in with Roblox does not do this by itself.
            </p>
          </section>
        </div>
      </PageBody>
    </>
  );
}
