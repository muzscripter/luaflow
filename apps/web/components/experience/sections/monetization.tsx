'use client';

import type { InsightMetricId } from '@luaflow/contracts';
import { Coins } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { MonetizationTable } from '@/components/app/monetization-table';
import { GameStoreList, GameStoreStatus } from '../game-store-list';
import {
  MoneyAtAGlance,
  MoneyIdeas,
  PriceLadderCard,
  PurchaseCodeRow,
} from '../monetization-summary';
import {
  ChartFrame,
  ComposedChart,
  formatShortDate,
  DashCard,
  MoreFold,
  ToggleGroup,
} from '@/components/dash';
import { EmptyState } from '@/components/states';
import { joinByDate, lastDays, rangeDays } from '@/lib/game-metrics';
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
import { PriceSimulator } from '../price-simulator';
import { ConnectAnalyticsButton, SectionPage, useAnalyticsRow } from '../section';

const TABS = [
  { value: 'revenue', label: 'Overview' },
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
  const { data, insights, ready } = useGameInsights();
  // Not loading, not failed, just not readable yet: one card with the one way forward.
  const notConnected = !insights.isPending && !insights.isError && !ready;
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
      analyticsGated={tab === 'revenue'}
      description={
        tab === 'revenue'
          ? 'How this game earns Robux, what to fix first, and ideas worth testing.'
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
      ) : notConnected ? (
        <ConnectForSales />
      ) : (
        <>
          <AnalyticsGate>
            <MoneyAtAGlance />
          </AnalyticsGate>
          <PurchaseCodeRow />
          <div className="grid gap-4 xl:grid-cols-2">
            <PriceLadderCard />
            <MoneyIdeas />
          </div>
          <PriceSimulator />
          <Revenue />
        </>
      )}
    </SectionPage>
  );
}

/**
 * While Roblox can't be read for this game, the overview is one card with one action instead of
 * a page of empty panels.
 */
function ConnectForSales() {
  const { row } = useAnalyticsRow();
  return (
    <DashCard padding="none">
      <EmptyState
        icon={Coins}
        title="Connect Roblox to see sales"
        action={<ConnectAnalyticsButton row={row} />}
      >
        Robux earned, who buys, your price ladder and money ideas all fill in from Roblox.
      </EmptyState>
    </DashCard>
  );
}

/** The daily chart and table, below the summary; nothing while analytics can't be read. */
function Revenue() {
  const { metric, ready, hasData } = useGameInsights();
  const { range } = useMetricWindow();
  const revenue = metric('DailyRevenue');
  const conversion = metric('PayingUsersCVR');
  const dau = metric('DailyActiveUsers');
  if (!ready || !hasData || !revenue || !conversion || !dau) return null;
  const days = rangeDays(range);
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
      <ChartFrame
        title="Revenue and payer conversion"
        subtitle="Bars are Robux earned each day; the line is the share of players who bought something. Revenue up with a flat line means buyers spent more, not that more people bought."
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
      <MoreFold
        foldKey="lf:monetization-daily"
        label="Day by day"
        hint="Revenue, payer conversion and players per day"
      >
        <DailyMetricsTable id="monetization-daily" metrics={TABLE} />
      </MoreFold>
    </>
  );
}
