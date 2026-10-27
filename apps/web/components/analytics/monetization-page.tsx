'use client';

import type { ProductsResultDto } from '@luaflow/contracts';
import { ArrowDown, ArrowUp, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { AnalyticsTabs, useAnalyticsTab } from '@/components/analytics/analytics-tabs';
import { ChartSkeleton } from '@/components/analytics/chart-card';
import { ControlsRow, DateRangeSelect } from '@/components/analytics/date-range-select';
import { KpiCard, KpiRow } from '@/components/analytics/kpi-card';
import { AnalyticsPageShell } from '@/components/analytics/page-shell';
import { Provenance } from '@/components/analytics/provenance';
import { NOT_AVAILABLE, QueryChart } from '@/components/analytics/query-chart';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { formatDateTime, formatNumber, timeAgo } from '@/lib/format';
import {
  defaultRange,
  formatMetricValue,
  formatPercent,
  resolveRange,
  sortProducts,
  useProducts,
  type DateRangeState,
  type DayRange,
  type ProductSortKey,
} from '@/lib/analytics';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'products', label: 'Products' },
] as const;

const TYPE_LABEL: Record<string, string> = {
  gamepass: 'Game pass',
  devproduct: 'Developer product',
  subscription: 'Subscription',
  other: 'Other',
};

/** Robux in and who pays: SDK purchase totals, Roblox's revenue series and every product. */
export function MonetizationPage({ projectId }: { orgSlug: string; projectId: string }) {
  const { href } = useOrg();
  const tab = useAnalyticsTab(TABS);
  const [range, setRange] = useState<DateRangeState>(() => defaultRange('30d'));
  const days = resolveRange(range);
  return (
    <AnalyticsPageShell
      projectId={projectId}
      title="Monetization"
      info="Purchase totals and products come from ShipLua SDK purchase events. Daily revenue, ARPPU and payer conversion series are Roblox’s own numbers from the Analytics Query API. Robux are shown before Roblox’s fees."
      tabs={
        <AnalyticsTabs
          tabs={TABS}
          active={tab}
          base={href(`/experiences/${projectId}/monetization`)}
          label="Monetization"
        />
      }
    >
      <ControlsRow>
        <DateRangeSelect value={range} onChange={setRange} />
      </ControlsRow>
      {tab === 'overview' ? (
        <Overview projectId={projectId} range={days} />
      ) : (
        <Products projectId={projectId} range={days} />
      )}
    </AnalyticsPageShell>
  );
}

function KpiSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="grid gap-px rounded-lg bg-line hairline sm:grid-cols-4"
    >
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="space-y-2 bg-surface px-4 py-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-6 w-24" />
        </div>
      ))}
    </div>
  );
}

function Overview({ projectId, range }: { projectId: string; range: DayRange }) {
  const { org } = useOrg();
  const products = useProducts(org.id, projectId, range.from, range.to);
  return (
    <div className="space-y-6">
      <QueryState
        query={products}
        loading={<KpiSkeleton />}
        notFound={NOT_AVAILABLE}
        permission="read analytics"
      >
        {(data) => <Totals data={data} />}
      </QueryState>
      <div className="grid gap-4 lg:grid-cols-2">
        <QueryChart
          projectId={projectId}
          query={{ metric: 'DailyRevenue', ...range }}
          title="Daily revenue"
          totalLabel="Total"
          kind="bar"
          className="lg:col-span-2"
        />
        <QueryChart
          projectId={projectId}
          query={{ metric: 'AverageRevenuePerPayingUser', ...range }}
          title="ARPPU"
          totalLabel="Average"
          kind="line"
          height={180}
        />
        <QueryChart
          projectId={projectId}
          query={{ metric: 'PayingUsersCVR', ...range }}
          title="Payer conversion"
          totalLabel="Average"
          kind="line"
          height={180}
        />
      </div>
    </div>
  );
}

function Totals({ data }: { data: ProductsResultDto }) {
  const t = data.totals;
  return (
    <div className="space-y-2">
      <KpiRow>
        <KpiCard
          label="Revenue"
          value={formatMetricValue('robux', t.robux)}
          source="sdk"
          hint={`${formatNumber(t.purchases)} purchases`}
        />
        <KpiCard
          label="Payers"
          value={formatNumber(t.payers)}
          source="sdk"
          hint={`${formatNumber(t.firstTimePayers)} paid for the first time`}
        />
        <KpiCard
          label="ARPPU"
          value={formatMetricValue('robux', t.arppu)}
          source="sdk"
          hint={`ARPDAU ${formatMetricValue('robux', t.arpdau)}`}
        />
        <KpiCard
          label="Payer conversion"
          value={t.payerConversion === null ? '—' : formatPercent(t.payerConversion, 2)}
          source="sdk"
          hint={`of ${formatNumber(t.activeUsers)} active players`}
        />
      </KpiRow>
      <Provenance
        isDemo={data.meta.isDemo}
        definition="From purchase events the SDK sent in this range. Robux are the price paid, before Roblox’s fees."
        notes={data.meta.notes}
      />
    </div>
  );
}

const COLUMNS: { key: ProductSortKey; label: string; numeric: boolean }[] = [
  { key: 'name', label: 'Product', numeric: false },
  { key: 'robux', label: 'Robux', numeric: true },
  { key: 'purchases', label: 'Purchases', numeric: true },
  { key: 'buyers', label: 'Buyers', numeric: true },
  { key: 'conversion', label: 'Conversion', numeric: true },
  { key: 'revenueShare', label: 'Share of revenue', numeric: true },
];

function Products({ projectId, range }: { projectId: string; range: DayRange }) {
  const { org } = useOrg();
  const products = useProducts(org.id, projectId, range.from, range.to);
  const [sort, setSort] = useState<{ key: ProductSortKey; direction: 'asc' | 'desc' }>({
    key: 'robux',
    direction: 'desc',
  });
  return (
    <QueryState
      query={products}
      loading={<ChartSkeleton height={240} />}
      notFound={NOT_AVAILABLE}
      permission="read analytics"
    >
      {(data) =>
        data.products.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="No purchases in this range">
            Purchases appear here once the SDK sends purchase events, for example from
            ProcessReceipt and PromptGamePassPurchaseFinished.
          </EmptyState>
        ) : (
          <div className="space-y-2">
            <div className="relative overflow-x-auto rounded-lg bg-surface hairline">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-fg-3">
                    {COLUMNS.map((col) => {
                      const active = sort.key === col.key;
                      return (
                        <th
                          key={col.key}
                          scope="col"
                          aria-sort={
                            active
                              ? sort.direction === 'asc'
                                ? 'ascending'
                                : 'descending'
                              : 'none'
                          }
                          className={cn('px-3 py-2 font-normal', col.numeric && 'text-right')}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setSort((s) => ({
                                key: col.key,
                                direction:
                                  s.key === col.key
                                    ? s.direction === 'asc'
                                      ? 'desc'
                                      : 'asc'
                                    : col.numeric
                                      ? 'desc'
                                      : 'asc',
                              }))
                            }
                            className={cn(
                              'inline-flex items-center gap-1 hover:text-fg',
                              active && 'text-fg',
                            )}
                          >
                            {col.label}
                            {active ? (
                              sort.direction === 'asc' ? (
                                <ArrowUp aria-hidden className="size-3" />
                              ) : (
                                <ArrowDown aria-hidden className="size-3" />
                              )
                            ) : null}
                          </button>
                        </th>
                      );
                    })}
                    <th scope="col" className="px-3 py-2 font-normal">
                      First sold
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortProducts(data.products, sort.key, sort.direction).map((p) => (
                    <tr key={p.name} className="border-t border-line hover:bg-surface-2">
                      <td className="px-3 py-2">
                        <span className="block font-mono text-xs text-fg">{p.name}</span>
                        <span className="text-2xs text-fg-3">
                          {TYPE_LABEL[p.productType]}
                          {p.productId ? ` · ${p.productId}` : ''}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-fg tabular-nums">
                        {formatMetricValue('robux', p.robux)}
                      </td>
                      <td className="px-3 py-2 text-right text-fg-2 tabular-nums">
                        {formatNumber(p.purchases)}
                      </td>
                      <td className="px-3 py-2 text-right text-fg-2 tabular-nums">
                        {formatNumber(p.buyers)}
                      </td>
                      <td className="px-3 py-2 text-right text-fg-2 tabular-nums">
                        {p.conversion === null ? '—' : formatPercent(p.conversion, 2)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        <span className="inline-flex items-center gap-2 text-fg-2">
                          <span aria-hidden className="h-1.5 w-12 rounded-sm bg-surface-3">
                            <span
                              className="block h-1.5 rounded-sm bg-accent"
                              style={{ width: `${p.revenueShare * 100}%` }}
                            />
                          </span>
                          {formatPercent(p.revenueShare)}
                        </span>
                      </td>
                      <td
                        className="px-3 py-2 text-xs whitespace-nowrap text-fg-3"
                        title={p.firstPurchaseAt ? formatDateTime(p.firstPurchaseAt) : undefined}
                      >
                        {p.firstPurchaseAt ? timeAgo(p.firstPurchaseAt) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Provenance
              source="sdk"
              isDemo={data.meta.isDemo}
              definition="Conversion is buyers divided by active players in the range."
              notes={data.meta.notes}
            />
          </div>
        )
      }
    </QueryState>
  );
}
