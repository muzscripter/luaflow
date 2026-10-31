import { FlaskConical } from 'lucide-react';
import { DemoDataBadge } from '@/components/states/demo-data-badge';
import { cn } from '@/lib/cn';

/*
 * "Optimize": an A/B test result laid out like the Experiments page: per variant the players
 * exposed, the primary metric with its 95% interval, lift against control, the p-value and
 * guardrails, then one verdict. Results are frequentist; there is no "chance to be best".
 * Keep the fields in step with the analytics platform's experiment results. Illustrative numbers.
 */

const VARIANTS: {
  name: string;
  control?: boolean;
  players: string;
  metric: string;
  lift: string;
  p: string;
  guardrail: 'ok' | 'harmed';
}[] = [
  {
    name: 'Control',
    control: true,
    players: '20,412',
    metric: '28.1% ±0.6',
    lift: '—',
    p: '—',
    guardrail: 'ok',
  },
  {
    name: 'ShortTutorial',
    players: '20,377',
    metric: '30.9% ±0.6',
    lift: '+10.0% ±3.1',
    p: '<0.001',
    guardrail: 'ok',
  },
];

export function ExperimentPreview() {
  return (
    <figure
      aria-label="Example A/B test on a shorter tutorial"
      className="overflow-hidden rounded-xl bg-surface text-left hairline"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
        <FlaskConical className="size-3.5 text-fg-3" aria-hidden />
        <span className="text-[13px] font-medium text-fg">Shorter tutorial</span>
        <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-2xs text-fg-2 hairline">
          <span aria-hidden className="size-1.5 rounded-full bg-ok" />
          Variant better
        </span>
        <span className="text-2xs text-fg-3">50 / 50 · Day 1 retention · sample ratio OK</span>
        <span className="ml-auto">
          <DemoDataBadge />
        </span>
      </div>

      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full min-w-[640px] text-[12.5px]">
          <thead>
            <tr className="border-b border-line text-left text-2xs text-fg-4">
              <th className="px-4 py-2 font-normal">Variant</th>
              <th className="px-2 py-2 font-normal">Players</th>
              <th className="px-2 py-2 font-normal">Day 1 retention (95%)</th>
              <th className="px-2 py-2 font-normal">Lift vs control (95%)</th>
              <th className="px-2 py-2 font-normal">p-value</th>
              <th className="px-4 py-2 font-normal">Guardrails</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {VARIANTS.map((variant) => (
              <tr key={variant.name} className={cn(!variant.control && 'bg-white/[0.04]')}>
                <td className="px-4 py-2.5">
                  <span className="font-mono text-fg">{variant.name}</span>
                </td>
                <td className="px-2 py-2.5 font-mono text-fg-3 tabular-nums">{variant.players}</td>
                <td className="px-2 py-2.5 font-mono text-fg-2 tabular-nums">{variant.metric}</td>
                <td
                  className={cn(
                    'px-2 py-2.5 font-mono tabular-nums',
                    variant.control ? 'text-fg-4' : 'text-ok',
                  )}
                >
                  {variant.lift}
                </td>
                <td className="px-2 py-2.5 font-mono text-fg-2 tabular-nums">{variant.p}</td>
                <td className="px-4 py-2.5 text-2xs text-fg-3">
                  Payer conversion, error rate: {variant.guardrail === 'ok' ? 'no harm' : 'harmed'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-xs text-fg-2">
        <code className="font-mono text-2xs text-fg-3">
          ShipLua:GetVariant(player, &quot;Tutorial&quot;, &quot;Control&quot;)
        </code>
        <span>
          Each player keeps one variant; if shipLua is unreachable they get the default. Rolling out
          needs an owner&rsquo;s approval.
        </span>
      </div>
    </figure>
  );
}
