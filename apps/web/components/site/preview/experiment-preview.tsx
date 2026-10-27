import { FlaskConical } from 'lucide-react';
import { DemoDataBadge } from '@/components/states';
import { cn } from '@/lib/cn';

/*
 * "Optimize": an A/B test result as the experiments page lays it out, variants in a table with
 * the chance each one is best, and the config value it sets. Illustrative numbers.
 */

const VARIANTS: {
  name: string;
  value: string;
  players: string;
  conversion: string;
  revenue: string;
  best: number;
}[] = [
  {
    name: 'Control',
    value: '99 R$',
    players: '41,210',
    conversion: '3.1%',
    revenue: '3.07',
    best: 4,
  },
  { name: 'B', value: '149 R$', players: '40,988', conversion: '2.2%', revenue: '3.28', best: 21 },
  {
    name: 'C',
    value: '79 R$ + bonus egg',
    players: '41,102',
    conversion: '4.6%',
    revenue: '3.63',
    best: 75,
  },
];

export function ExperimentPreview() {
  return (
    <figure
      aria-label="Example A/B test on the starter pack price"
      className="overflow-hidden rounded-xl bg-surface text-left hairline"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
        <FlaskConical className="size-3.5 text-fg-3" aria-hidden />
        <span className="text-[13px] font-medium text-fg">Starter pack price</span>
        <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-2xs text-fg-2 hairline">
          <span aria-hidden className="size-1.5 rounded-full bg-ok" />
          Running, day 9 of 14
        </span>
        <span className="font-mono text-2xs text-fg-4">config: starter_pack.offer</span>
        <span className="ml-auto">
          <DemoDataBadge />
        </span>
      </div>

      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[620px] text-[12.5px]">
          <thead>
            <tr className="border-b border-line text-left text-2xs text-fg-4">
              <th className="px-4 py-2 font-normal">Variant</th>
              <th className="px-2 py-2 font-normal">Players</th>
              <th className="px-2 py-2 font-normal">Bought</th>
              <th className="px-2 py-2 font-normal">R$ per player</th>
              <th className="w-[30%] px-4 py-2 font-normal">Chance to be best</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {VARIANTS.map((variant) => {
              const leader = variant.best === Math.max(...VARIANTS.map((v) => v.best));
              return (
                <tr key={variant.name} className={cn(leader && 'bg-white/[0.04]')}>
                  <td className="px-4 py-2.5">
                    <span className="text-fg">{variant.name}</span>
                    <span className="ml-2 text-2xs text-fg-3">{variant.value}</span>
                  </td>
                  <td className="px-2 py-2.5 font-mono text-fg-3 tabular-nums">
                    {variant.players}
                  </td>
                  <td className="px-2 py-2.5 font-mono text-fg-2 tabular-nums">
                    {variant.conversion}
                  </td>
                  <td className="px-2 py-2.5 font-mono text-fg-2 tabular-nums">
                    {variant.revenue}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                        <span
                          className={cn(
                            'block h-full rounded-full',
                            leader ? 'bg-brand' : 'bg-fg-4',
                          )}
                          style={{ width: `${variant.best}%` }}
                        />
                      </span>
                      <span className="w-8 text-right font-mono text-2xs text-fg-2">
                        {variant.best}%
                      </span>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="border-t border-line px-4 py-2.5 text-xs leading-5 text-fg-2">
        C leads on revenue per player. Five more days reach the sample size you set; rolling it out
        changes one config value and needs an owner&rsquo;s approval.
      </p>
    </figure>
  );
}
