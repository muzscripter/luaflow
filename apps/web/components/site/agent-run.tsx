import { Check } from 'lucide-react';
import { DemoDataBadge } from '@/components/states';
import { cn } from '@/lib/cn';

/*
 * One sample agent run, stopped at the approval step. It shows the lifecycle ShipLua agents
 * follow and makes clear that nothing after "Approve" has happened yet.
 */

type StageState = 'done' | 'waiting' | 'pending';

const STAGES: { name: string; state: StageState; note: string }[] = [
  { name: 'Observe', state: 'done', note: 'Day 1 retention below its 4-week range for 5 days' },
  { name: 'Investigate', state: 'done', note: 'Compared funnels before and after v1.8' },
  { name: 'Plan', state: 'done', note: 'Two explanations, one testable this week' },
  { name: 'Propose', state: 'done', note: '3 tasks and a 20% experiment' },
  { name: 'Approve', state: 'waiting', note: 'Waiting for Alex Rivera, studio owner' },
  { name: 'Execute', state: 'pending', note: 'Create tasks and assign the gameplay team' },
  { name: 'Verify', state: 'pending', note: 'Check retention 7 days after release' },
  { name: 'Report', state: 'pending', note: 'Summary in the Monday briefing' },
];

const EVIDENCE = [
  ['Day 1 retention', '31.2% to 27.1%', 'Analytics, 14 days'],
  ['Tutorial completion', '82% to 73%', 'Opt-in game telemetry'],
  ['Step 3 drop-off', '2.4x previous release', 'Opt-in game telemetry'],
  ['Changes in v1.8', 'Tutorial step 3 reworked', 'Release notes'],
];

const ACTIONS = [
  ['Shorten tutorial step 3 to one objective', 'Create task, assign Mia K.'],
  ['Add a skip option behind a 20% flag', 'Create task, assign Jon R.'],
  ['Compare retention cohorts after 7 days', 'Schedule a follow-up run'],
];

function StageMarker({ state }: { state: StageState }) {
  if (state === 'done') {
    return (
      <span className="flex size-5 items-center justify-center rounded-full bg-surface-3 text-fg-2">
        <Check className="size-3" aria-hidden />
      </span>
    );
  }
  if (state === 'waiting') {
    return (
      <span className="flex size-5 items-center justify-center rounded-full shadow-[inset_0_0_0_1.5px_var(--color-warn)]">
        <span className="size-1.5 rounded-full bg-warn" />
      </span>
    );
  }
  return (
    <span className="block size-5 rounded-full shadow-[inset_0_0_0_1px_var(--color-line-strong)]" />
  );
}

export function AgentRun() {
  return (
    <figure
      aria-label="Sample AI operations run waiting for approval"
      className="overflow-hidden rounded-xl bg-surface hairline"
    >
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
        <span className="text-[13px] text-fg">Why did Day 1 retention drop?</span>
        <span className="font-mono text-2xs text-fg-3">Analytics agent, run 214</span>
        <span className="ml-auto">
          <DemoDataBadge />
        </span>
      </figcaption>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)]">
        <ol className="border-b border-line px-4 py-4 lg:border-r lg:border-b-0">
          {STAGES.map((stage, index) => (
            <li key={stage.name} className="relative flex gap-3 pb-4 last:pb-0">
              {index < STAGES.length - 1 ? (
                <span
                  aria-hidden
                  className={cn(
                    'absolute top-6 bottom-1 left-[9.5px] w-px',
                    stage.state === 'done' ? 'bg-fg-4' : 'bg-line-strong',
                  )}
                />
              ) : null}
              <StageMarker state={stage.state} />
              <div className="min-w-0">
                <p
                  className={cn(
                    'text-[13px] leading-5',
                    stage.state === 'pending' ? 'text-fg-3' : 'text-fg',
                    stage.state === 'waiting' && 'text-warn',
                  )}
                >
                  {stage.name}
                  <span className="sr-only">
                    ,{' '}
                    {stage.state === 'done'
                      ? 'done'
                      : stage.state === 'waiting'
                        ? 'waiting'
                        : 'not started'}
                  </span>
                </p>
                <p className="text-2xs leading-4 text-fg-3">{stage.note}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="min-w-0 space-y-5 p-4 md:p-5">
          <section>
            <h4 className="text-2xs font-medium text-fg-3">Conclusion</h4>
            <p className="mt-1.5 max-w-[60ch] text-[13px] leading-6 text-fg">
              The drop lines up with the reworked tutorial step 3, where drop-off more than doubled.
              This is a correlation; a 20% experiment would show whether the step is the cause.
            </p>
          </section>

          <section>
            <h4 className="text-2xs font-medium text-fg-3">Evidence used</h4>
            <table className="mt-1.5 w-full text-left text-xs">
              <tbody className="divide-y divide-line">
                {EVIDENCE.map(([metric, change, source]) => (
                  <tr key={metric}>
                    <th scope="row" className="py-2 pr-3 font-normal text-fg-2">
                      {metric}
                    </th>
                    <td className="py-2 pr-3 font-mono text-fg">{change}</td>
                    <td className="hidden py-2 text-right text-fg-3 sm:table-cell">{source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <h4 className="text-2xs font-medium text-fg-3">Proposed actions</h4>
            <ul className="mt-1.5 divide-y divide-line rounded-md bg-bg hairline">
              {ACTIONS.map(([title, effect]) => (
                <li
                  key={title}
                  className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2.5"
                >
                  <span className="min-w-0 flex-1 text-[13px] text-fg">{title}</span>
                  <span className="text-2xs text-fg-3">{effect}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-fg-2">
              <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warn" />
              Needs approval from an owner or admin. No tasks are created and nothing in the game
              changes until someone approves.
            </p>
          </section>
        </div>
      </div>
    </figure>
  );
}
