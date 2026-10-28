'use client';

import { DashCard, Kpi, KpiRow } from '@/components/dash';
import { DemoDataBadge } from '@/components/states';

/**
 * A labelled preview so Home is not an empty checklist before a studio has its own Roblox data.
 * Every figure here is invented sample data. It is never mixed with the studio's numbers.
 */
export function SampleStudioPreview() {
  return (
    <section aria-labelledby="sample-studio-title" className="space-y-3">
      <header className="flex flex-wrap items-center gap-2 px-0.5">
        <h2 id="sample-studio-title" className="text-[13px] font-medium text-fg">
          Sample game
        </h2>
        <DemoDataBadge label="Sample data" />
      </header>
      <p className="max-w-2xl text-xs leading-5 text-fg-2">
        These numbers are an example, not this studio’s. Connect Roblox, add a game, and wait for
        Roblox’s daily data. Home will replace this preview with your players, retention and
        crashes.
      </p>
      <KpiRow label="Sample players and health" minTileWidth="9rem">
        <Kpi label="Playing now" value="1,284" hint="Sample" spark={[40, 55, 48, 70, 66, 80, 74]} />
        <Kpi label="Day-1 retention" value="32%" hint="Sample" />
        <Kpi label="Crash rate" value="0.4%" hint="Sample" />
        <Kpi label="Avg session" value="14 min" hint="Sample" />
      </KpiRow>
      <DashCard
        title="Sample Obby"
        description="Example only. Not a game in this studio."
        actions={<DemoDataBadge label="Sample data" />}
      >
        <ul className="space-y-2 text-sm text-fg-2">
          <li>Players are up on the weekend and dip on Monday.</li>
          <li>The last update held retention. Crashes stayed flat.</li>
          <li>A code review finding is waiting for a task.</li>
        </ul>
      </DashCard>
    </section>
  );
}
