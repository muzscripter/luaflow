'use client';

import type { InsightMetricId } from '@luaflow/contracts';
import { useRouter, useSearchParams } from 'next/navigation';
import { MonetizationTable } from '@/components/app/monetization-table';
import { GameStoreList, GameStoreStatus } from '../game-store-list';
import {
  ChartFrame,
  ComposedChart,
  formatShortDate,
  Kpi,
  KpiRow,
  ToggleGroup,
} from '@/components/dash';
import {
  joinByDate,
  lastDays,
  rangeDays,
  revenuePerDailyUser,
  summarize,
  summarizes,
} from '@/lib/game-metrics';
import { MetricMeaningTip } from '@/components/learn/metric-meaning';
import { chartValue, formatMetric } from '@/lib/insights';
import { useExperience } from '../experience-context';
import {
  AnalyticsGate,
  DailyMetricsTable,
  GameFilterBar,
  GameFilters,
  InsightsStatus,
  useGameInsights,
  useMetricWindow,
} from '../game-metrics';
import { SectionPage } from '../section';

const TABS = [
  { value: 'revenue', label: 'Revenue' },
  { value: 'products', label: 'Products' },
  { value: 'code', label: 'Purchase code' },
] as const;
type Tab = (typeof TABS)[number]['value'];

const TABLE: InsightMetricId[] = ['DailyRevenue', 'PayingUsersCVR', 'DailyActiveUsers'];

export function MonetizationPage() {
  return (
    <GameFilters>
      <Monetization />
    </GameFilters>
  );
}

function Monetization() {
  const { project, href } = useExperience();
  const params = useSearchParams();
  const router = useRouter();
  const { data } = useGameInsights();
  // "store" is the old name of the code tab, kept so earlier links still land there.
  const requested = params.get('tab') ?? '';
  const tab: Tab = ['code', 'store'].includes(requested)
    ? 'code'
    : requested === 'products'
      ? 'products'
      : 'revenue';
  return (
    <SectionPage
      title="Monetization"
      description={
        tab === 'revenue'
          ? 'Robux earned and the share of players who pay, as Roblox reports them.'
          : tab === 'products'
            ? 'This game’s game passes and developer products on Roblox, with their prices.'
            : 'How this game’s scripts handle purchases, from its latest code review.'
      }
      tabs={
        <ToggleGroup
          label="Monetization view"
          options={TABS}
          value={tab}
          onChange={(value) =>
            router.replace(
              value === 'revenue' ? href('monetization') : `${href('monetization')}?tab=${value}`,
              { scroll: false },
            )
          }
        />
      }
      filters={
        tab === 'revenue' ? (
          <GameFilterBar right={<InsightsStatus data={data} />} />
        ) : tab === 'products' ? (
          <div className="flex justify-end">
            <GameStoreStatus />
          </div>
        ) : undefined
      }
    >
      {tab === 'code' ? (
        <MonetizationTable projects={[project]} />
      ) : tab === 'products' ? (
        <GameStoreList />
      ) : (
        <AnalyticsGate>
          <Revenue />
        </AnalyticsGate>
      )}
    </SectionPage>
  );
}

function Revenue() {
  const { metric } = useGameInsights();
  const { range, compare } = useMetricWindow();
  const revenue = metric('DailyRevenue');
  const conversion = metric('PayingUsersCVR');
  const dau = metric('DailyActiveUsers');
  if (!revenue || !conversion || !dau) return null;
  const days = rangeDays(range);
  const perPlayer = revenuePerDailyUser(revenue.points, dau.points);
  const tile = (id: InsightMetricId, label?: string) => {
    const m = metric(id)!;
    const summary = summarize(m.points, range, summarizes(id));
    const spark = lastDays(m.points, days);
    return (
      <Kpi
        key={id}
        label={<MetricMeaningTip metricId={id} label={label ?? m.label} />}
        value={formatMetric(m.unit, summary.value)}
        tentative={summary.tentative}
        spark={spark.map((p) => chartValue(m.unit, p.value))}
        {...(compare
          ? { delta: { value: summary.change, better: m.better, period: `previous ${days} days` } }
          : {})}
        state={summary.value === null ? 'empty' : 'ready'}
        stateText="No data"
      />
    );
  };
  const arpdau = summarize(perPlayer, range, 'average');
  const rows = joinByDate([
    { key: 'revenue', points: lastDays(revenue.points, days) },
    {
      key: 'conversion',
      points: lastDays(conversion.points, days).map((p) => ({
        date: p.date,
        value: chartValue(conversion.unit, p.value),
      })),
    },
  ])
    .reverse()
    .map((row) => ({ date: row.date, ...row.values }));
  return (
    <>
      <KpiRow label="Revenue numbers">
        {tile('DailyRevenue', 'Revenue, total')}
        {tile('PayingUsersCVR')}
        <Kpi
          label="Revenue per daily player"
          value={arpdau.value === null ? '—' : `R$${arpdau.value.toFixed(2)}`}
          hint="Revenue ÷ daily active users, per day"
          tentative={arpdau.tentative}
          spark={lastDays(perPlayer, days).map((p) => p.value)}
          {...(compare
            ? { delta: { value: arpdau.change, better: 'higher', period: `previous ${days} days` } }
            : {})}
          state={arpdau.value === null ? 'empty' : 'ready'}
          stateText="Needs revenue and daily players"
        />
        {tile('DailyActiveUsers')}
      </KpiRow>
      <ChartFrame
        title="Revenue and payer conversion"
        subtitle="Robux per day as bars, the share of players who paid as a line."
        legend={[
          { label: 'Revenue' },
          { label: 'Payer conversion', color: 'var(--color-chart-3)' },
        ]}
        height={280}
        state={rows.length === 0 ? 'empty' : 'ready'}
        stateTitle="No days reported in this range"
      >
        <ComposedChart
          data={rows}
          xKey="date"
          xFormat={formatShortDate}
          bar={{ key: 'revenue', label: 'Revenue', format: (v) => formatMetric('robux', v) }}
          line={{
            key: 'conversion',
            label: 'Payer conversion',
            format: (v) => `${v.toFixed(2)}%`,
          }}
          label="Revenue and payer conversion by day"
        />
      </ChartFrame>
      <DailyMetricsTable id="monetization-daily" metrics={TABLE} />
    </>
  );
}
