import { ChevronDown, Sparkles } from 'lucide-react';
import { DemoDataBadge } from '@/components/states/demo-data-badge';
import { CountUp } from '@/components/site/fx/count-up';
import { cn } from '@/lib/cn';

/*
 * "Understand": the Funnels page as the app lays it out, with filters, a step table, a detail
 * panel and the agent's reading of the biggest drop. Illustrative numbers.
 */

const STEPS: { name: string; players: number; median: string }[] = [
  { name: 'Joined the game', players: 100_000, median: '0s' },
  { name: 'Finished the tutorial', players: 71_200, median: '3m 40s' },
  { name: 'Hatched a first pet', players: 58_100, median: '6m 05s' },
  { name: 'Joined a trade', players: 22_900, median: '18m' },
  { name: 'First purchase', players: 3_100, median: '41m' },
];

const SELECTED = 3;

function pct(value: number, of: number) {
  return `${((value / of) * 100).toFixed(1)}%`;
}

export function FunnelPreview() {
  const first = STEPS[0]?.players ?? 1;
  const step = STEPS[SELECTED];
  const before = STEPS[SELECTED - 1];
  return (
    <figure
      aria-label="Example funnel from first join to first purchase"
      className="overflow-hidden rounded-xl bg-surface text-left hairline"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5 text-2xs">
        <span className="mr-1 text-[13px] font-medium text-fg">Funnels</span>
        <span className="text-fg-4">/</span>
        <span className="text-[13px] text-fg-2">First session</span>
        {['New players', 'All platforms', 'Last 7 days'].map((chip) => (
          <span
            key={chip}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-fg-3 hairline"
          >
            {chip}
            <ChevronDown className="size-3" aria-hidden />
          </span>
        ))}
        <span className="ml-auto">
          <DemoDataBadge />
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px]">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="border-b border-line text-left text-2xs text-fg-4">
              <th className="px-4 py-2 font-normal">Step</th>
              <th className="hidden px-2 py-2 font-normal sm:table-cell">Players</th>
              <th className="w-[38%] px-2 py-2 font-normal">Converted</th>
              <th className="hidden px-4 py-2 text-right font-normal md:table-cell">Median time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {STEPS.map((row, index) => (
              <tr
                key={row.name}
                className={cn(index === SELECTED && 'bg-white/[0.04]')}
                aria-current={index === SELECTED || undefined}
              >
                <td className="px-4 py-2.5">
                  <span className="flex items-center gap-2 text-fg-2">
                    <span className="w-3 font-mono text-2xs text-fg-4">{index + 1}</span>
                    <span className="truncate">{row.name}</span>
                  </span>
                </td>
                <td className="hidden px-2 py-2.5 font-mono text-fg-3 tabular-nums sm:table-cell">
                  <CountUp value={row.players} format="integer" delay={index * 80} />
                </td>
                <td className="px-2 py-2.5">
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                      <span
                        className={cn(
                          'site-bar-grow block h-full rounded-full',
                          index === SELECTED ? 'bg-brand' : 'bg-[#6f8dff]/60',
                        )}
                        style={{ width: pct(row.players, first) }}
                      />
                    </span>
                    <span className="w-11 text-right font-mono text-2xs text-fg-2 tabular-nums">
                      {pct(row.players, first)}
                    </span>
                  </span>
                </td>
                <td className="hidden px-4 py-2.5 text-right font-mono text-2xs text-fg-3 md:table-cell">
                  {row.median}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {step && before ? (
          <aside className="border-t border-line bg-bg-subtle/50 p-4 lg:border-t-0 lg:border-l">
            <p className="text-2xs text-fg-4">Step {SELECTED + 1}</p>
            <p className="mt-1 text-[13px] text-fg">{step.name}</p>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-2xs">
              <div>
                <dt className="text-fg-3">From previous step</dt>
                <dd className="mt-0.5 text-base text-fg tabular-nums">
                  {pct(step.players, before.players)}
                </dd>
              </div>
              <div>
                <dt className="text-fg-3">Dropped here</dt>
                <dd className="mt-0.5 text-base text-danger tabular-nums">
                  {(before.players - step.players).toLocaleString('en')}
                </dd>
              </div>
            </dl>
            <div className="mt-4 rounded-lg bg-white/[0.03] p-2.5 text-2xs leading-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.07)]">
              <p className="flex items-center gap-1.5 text-accent">
                <Sparkles className="size-3" aria-hidden />
                Brain
              </p>
              <p className="mt-1.5 text-fg-2">
                Players who never open the trading board leave here. Mobile players find it two
                menus deep. Worth testing a prompt after the first hatch.
              </p>
              <p className="mt-2 text-fg-4">Read from 7 days of events. A pattern, not a proof.</p>
            </div>
          </aside>
        ) : null}
      </div>
    </figure>
  );
}
