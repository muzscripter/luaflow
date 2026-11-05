'use client';

import {
  DEFAULT_VALUATION,
  DEVEX_RATE_CHECKED,
  TREND_CAP,
  valueGame,
  type Valuation,
} from '@luaflow/playbook';
import { useId, useMemo, useState } from 'react';
import { Kpi, KpiRow } from '@/components/dash';
import { EmptyState } from '@/components/states';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { formatNumber } from '@/lib/format';
import { AnalyticsGate, GameFilters, InsightsStatus, useGameInsights } from '../game-metrics';
import { SectionPage } from '../section';

const usd = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: value >= 100 ? 0 : 2,
  }).format(value);
const robux = (value: number) => `R$ ${formatNumber(Math.round(value))}`;
const percent = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(Math.round(value * 100))}%`;
const num = (text: string, fallback: number) => {
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

export function ValuationPage() {
  return (
    <GameFilters>
      <Valuation />
    </GameFilters>
  );
}

function Valuation() {
  const { data } = useGameInsights();
  return (
    <>
      <SectionPage
        title="Valuation"
        analyticsGated
        description="An estimate, not an appraisal or a sale price: a rough range worked out from this game’s own Robux revenue. Every number shows its inputs; change the assumptions to see how much they matter."
        actions={<InsightsStatus data={data} />}
      >
        <AnalyticsGate>
          <ValuationBody />
        </AnalyticsGate>
      </SectionPage>
    </>
  );
}

function ValuationBody() {
  const id = useId();
  const { metric } = useGameInsights();
  const revenue = metric('DailyRevenue');
  const [share, setShare] = useState('100');
  const [rate, setRate] = useState(String(DEFAULT_VALUATION.devexRate));
  const [low, setLow] = useState(String(DEFAULT_VALUATION.multiples[0]));
  const [high, setHigh] = useState(String(DEFAULT_VALUATION.multiples[1]));
  const result: Valuation | null = useMemo(
    () =>
      revenue
        ? valueGame(revenue.points, {
            earnedShare: num(share, 100) / 100,
            devexRate: num(rate, DEFAULT_VALUATION.devexRate),
            multiples: [num(low, 1), num(high, 3)],
          })
        : null,
    [revenue, share, rate, low, high],
  );

  if (!result || result.state === 'not_enough_data') {
    return (
      <EmptyState title="Not enough revenue history yet">
        A value range needs at least 21 days of final Roblox revenue in the last four weeks
        {result ? ` (this game has ${result.daysFound})` : ''}. Check back once Roblox has reported
        more days.
      </EmptyState>
    );
  }

  const fields = [
    {
      key: 'share',
      label: 'Earned share (%)',
      value: share,
      set: setShare,
      hint: '100 if Roblox’s revenue is already what you earn',
    },
    {
      key: 'rate',
      label: 'DevEx rate (USD per Robux)',
      value: rate,
      set: setRate,
      hint: `Standard rate, checked ${DEVEX_RATE_CHECKED}`,
    },
    { key: 'low', label: 'Low multiple', value: low, set: setLow, hint: 'Years of earnings' },
    { key: 'high', label: 'High multiple', value: high, set: setHigh, hint: 'Years of earnings' },
  ] as const;
  const basis = result.scenarios.find((s) => s.id === result.range.basis);

  return (
    <>
      <KpiRow label="Valuation" minTileWidth="11rem">
        <Kpi
          label="Estimated value range"
          className="max-sm:col-span-full"
          value={`${usd(result.range.low)} – ${usd(result.range.high)}`}
          hint={`One year of “${basis?.label.toLowerCase() ?? 'flat'}” × ${low}–${high}`}
        />
        <Kpi
          label="Earned per month"
          value={robux(result.robuxPerMonth)}
          hint={`${usd(result.robuxPerMonth * result.assumptions.devexRate)} at DevEx`}
        />
        <Kpi
          label="Trend"
          value={result.trend === null ? 'Not enough history' : percent(result.trend)}
          hint="Last 28 days against the 28 before"
        />
      </KpiRow>

      <Panel
        title="Next 12 months"
        description={`From ${result.days} final days (${result.window.from} to ${result.window.to}, UTC). Projected days are left out.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-2xs text-fg-3">
                <th className="py-1.5 font-normal">If revenue…</th>
                <th className="py-1.5 text-right font-normal">Earned Robux</th>
                <th className="py-1.5 text-right font-normal">At DevEx</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {result.scenarios.map((s) => (
                <tr key={s.id} className={s.id === result.range.basis ? 'text-fg' : 'text-fg-2'}>
                  <td className="py-2">
                    {s.label}
                    {s.id === 'trend' ? ` (${percent(s.monthlyChange)} a month)` : ''}
                    {s.id === result.range.basis ? (
                      <span className="ml-2 text-2xs text-fg-3">used for the range</span>
                    ) : null}
                  </td>
                  <td className="py-2 text-right tabular-nums whitespace-nowrap">
                    {robux(s.robux)}
                  </td>
                  <td className="py-2 pl-3 text-right tabular-nums whitespace-nowrap">
                    {usd(s.usd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs leading-5 text-fg-3">
          The recent trend is capped at {Math.round(TREND_CAP * 100)}% a month either way, because a
          single month rarely repeats for a year.
        </p>
      </Panel>

      <Panel title="Assumptions" description="Nothing here is saved; reload to reset.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {fields.map((field) => (
            <Field
              key={field.key}
              label={field.label}
              htmlFor={`${id}-${field.key}`}
              hint={field.hint}
            >
              <Input
                id={`${id}-${field.key}`}
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={field.value}
                onChange={(event) => field.set(event.target.value)}
              />
            </Field>
          ))}
        </div>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-xs leading-5 text-fg-2">
          <li>
            Revenue is Roblox’s daily revenue for this game. If your Creator Hub shows less earned
            Robux, lower the earned share to match.
          </li>
          <li>
            DevEx pays out only from 30,000 earned Robux, and Roblox can change the rate. Some
            purchases by verified adult US players cash out at a higher rate; this page uses the
            standard one.
          </li>
          <li>
            Roblox game sales are private deals. Buyers also weigh retention, the team, the brand
            and how much the game depends on its creator. Treat this as a starting point, not an
            appraisal or an offer.
          </li>
        </ul>
      </Panel>
    </>
  );
}
