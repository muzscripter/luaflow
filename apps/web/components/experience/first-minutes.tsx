'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DashCard, MoreFold } from '@/components/dash';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { rangeDays } from '@/components/dash/range';
import { cn } from '@/lib/cn';
import { STARTER_EVENTS, useFirstMinutes } from '@/lib/first-minutes';
import { shiftDay } from '@/lib/game-metrics';
import { useExperience } from './experience-context';
import { useMetricWindow } from './game-metrics';

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/**
 * First 10 minutes (needs the SDK): new players' most common path as a flow, with how many
 * stopped at each step, the top full paths, and, when the game tracks too little, the few
 * events worth adding with copy-paste Luau.
 */
export function FirstMinutes() {
  const { org, csrfToken } = useOrg();
  const { project, href } = useExperience();
  const { range } = useMetricWindow();
  const query = useMemo(() => {
    const to = new Date().toISOString().slice(0, 10);
    return { from: shiftDay(to, -(rangeDays(range) - 1)), to };
  }, [range]);
  const result = useFirstMinutes(org.id, project.id, csrfToken, query);
  const data = result.data;

  return (
    <DashCard
      title="First 10 minutes"
      description="What new players do first, from shipLua SDK events, and where they stop"
      padding="none"
    >
      {result.isPending ? (
        <p className="px-3 py-4 text-sm text-fg-3">Reading new players’ first minutes…</p>
      ) : !data || data.players === 0 ? (
        <div className="flex flex-wrap items-center gap-3 px-3 py-4">
          <p className="flex-1 text-sm text-fg-2">
            No new players from the shipLua SDK in this range. Install the SDK and this fills in as
            players join.
          </p>
          <Button asChild size="sm" variant="secondary">
            <Link href={href('integration')}>Set up the SDK</Link>
          </Button>
        </div>
      ) : (
        <>
          <p className="border-b border-line px-3 py-2.5 text-sm text-fg">{headline(data.steps)}</p>
          <ol
            className="flex flex-wrap items-stretch gap-1.5 px-3 py-3"
            aria-label="Most common path"
          >
            {data.steps.map((step, i) => {
              const kept = step.players - step.leftHere;
              return (
                <li key={step.label} className="flex items-stretch gap-1.5">
                  <div className="flex min-w-32 flex-col justify-between rounded-md p-2.5 hairline">
                    <span className="text-[13px] font-medium text-fg">{step.label}</span>
                    <span className="mt-1 text-xs text-fg-3 tabular-nums">
                      {step.players.toLocaleString('en')} players ·{' '}
                      {pct(step.players, data.players)}% of new
                    </span>
                    {i === data.steps.length - 1 ? (
                      <span className="mt-1 text-2xs text-fg-3">End of the main path</span>
                    ) : step.leftHere > 0 ? (
                      <span
                        className={cn(
                          'mt-1 text-2xs tabular-nums',
                          pct(step.leftHere, step.players) >= 40
                            ? 'text-danger'
                            : 'text-status-warn',
                        )}
                      >
                        {pct(step.leftHere, step.players)}% stopped here
                      </span>
                    ) : null}
                  </div>
                  {i < data.steps.length - 1 && kept > 0 ? (
                    <ArrowRight aria-hidden className="size-4 self-center text-fg-3" />
                  ) : null}
                </li>
              );
            })}
          </ol>
          {data.paths.length > 1 ? (
            <div className="border-t border-line px-3 py-2.5">
              <MoreFold foldKey="lf:first-minutes-paths" label="Top paths" hint="The 5 most common">
                <ul className="space-y-1 text-xs text-fg-2">
                  {data.paths.map((p) => (
                    <li key={p.steps.join('>')} className="flex gap-2">
                      <span className="w-14 shrink-0 text-right text-fg tabular-nums">
                        {pct(p.players, data.players)}%
                      </span>
                      <span className="min-w-0">{p.steps.join(' → ')}</span>
                    </li>
                  ))}
                </ul>
              </MoreFold>
            </div>
          ) : null}
          {data.tooFewEvents ? <StarterEvents median={data.medianSteps} /> : null}
          <p className="border-t border-line px-3 py-2 text-2xs text-fg-3">
            {data.players.toLocaleString('en')} new players
            {data.sampled ? ' (the first 5,000 read)' : ''}. Each path starts at a player’s first
            event and stops 10 minutes later.
          </p>
        </>
      )}
    </DashCard>
  );
}

function headline(steps: { label: string; players: number; leftHere: number }[]) {
  // The last step ends the path we follow, so everyone "stops" there: not a drop.
  const worst = steps
    .slice(0, -1)
    .filter((s) => s.players >= 10)
    .sort((a, b) => b.leftHere / b.players - a.leftHere / a.players)[0];
  if (!worst || worst.leftHere === 0) {
    return `Most new players follow: ${steps.map((s) => s.label).join(' → ')}.`;
  }
  return `Biggest drop: ${pct(worst.leftHere, worst.players)}% of new players stop after “${worst.label}”. Look at what comes right after it.`;
}

function StarterEvents({ median }: { median: number }) {
  return (
    <div className="space-y-2 border-t border-line px-3 py-2.5">
      <p className="text-sm text-fg">
        Your game tracks about {median} {median === 1 ? 'step' : 'steps'} in a new player’s first 10
        minutes, too few to see where they stop. Add these with the shipLua SDK:
      </p>
      <ul className="grid gap-2 lg:grid-cols-2">
        {STARTER_EVENTS.map((event) => (
          <li key={event.title} className="space-y-1">
            <p className="text-xs font-medium text-fg">{event.title}</p>
            <p className="text-2xs text-fg-3">{event.why}</p>
            <CopyBlock value={event.code} label={`Luau for ${event.title}`} scroll />
          </li>
        ))}
      </ul>
    </div>
  );
}
