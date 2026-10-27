import type { AnalyticsQuery, DashboardDto, DashboardWidget, MetricId } from '@luaflow/contracts';
import { addDays, dayString } from './time.js';

/**
 * Built-in, read-only dashboards. DashboardSchema needs a UUID id, so each has a fixed,
 * hand-picked UUID (version nibble 5, RFC variant) that never changes and never collides with
 * stored dashboards (those are UUIDv7). They belong to no member: createdById is the nil UUID.
 * Widget queries cover the 28 days ending today (UTC), filled in when the list is read.
 */
export const PREDEFINED_DASHBOARD_IDS = {
  overview: '5a1c0de0-0000-5000-8000-000000000001',
  engagement: '5a1c0de0-0000-5000-8000-000000000002',
  monetization: '5a1c0de0-0000-5000-8000-000000000003',
  health: '5a1c0de0-0000-5000-8000-000000000004',
} as const;

const SYSTEM_USER = '00000000-0000-0000-0000-000000000000';
const DEFINED_AT = '2026-10-27T00:00:00.000Z';
const RANGE_DAYS = 28;

type WidgetSpec = [
  id: string,
  title: string,
  chart: DashboardWidget['chart'],
  metric: MetricId,
  w: number,
  h: number,
];

const SPECS: Record<
  keyof typeof PREDEFINED_DASHBOARD_IDS,
  { name: string; widgets: WidgetSpec[] }
> = {
  overview: {
    name: 'Overview',
    widgets: [
      ['dau', 'Daily active users', 'kpi', 'DailyActiveUsers', 3, 2],
      ['revenue', 'Revenue (Robux)', 'kpi', 'DailyRevenue', 3, 2],
      ['d1', 'D1 retention', 'kpi', 'ForwardD1Retention', 3, 2],
      ['crash', 'Client crash rate', 'kpi', 'ClientCrashRate15m', 3, 2],
      ['sdk-active', 'Active users (SDK)', 'line', 'sdk.active_users', 6, 4],
      ['sdk-revenue', 'Revenue (SDK)', 'bar', 'sdk.revenue_robux', 6, 4],
    ],
  },
  engagement: {
    name: 'Engagement',
    widgets: [
      ['dau', 'Daily active users', 'line', 'DailyActiveUsers', 6, 4],
      ['new-returning', 'New users', 'area', 'sdk.new_users', 6, 4],
      ['sessions', 'Sessions', 'bar', 'sdk.sessions', 6, 4],
      ['session-length', 'Average session length', 'line', 'sdk.avg_session_seconds', 6, 4],
      ['stickiness', 'Stickiness (DAU/MAU)', 'line', 'DauMauStickiness', 6, 4],
      ['d7', 'D7 retention', 'line', 'ForwardD7Retention', 6, 4],
    ],
  },
  monetization: {
    name: 'Monetization',
    widgets: [
      ['revenue', 'Revenue (Robux)', 'bar', 'DailyRevenue', 6, 4],
      ['payers', 'Paying users', 'line', 'sdk.paying_users', 6, 4],
      ['conversion', 'Payer conversion', 'line', 'sdk.payer_conversion', 4, 4],
      ['arpdau', 'ARPDAU (Robux)', 'line', 'sdk.arpdau_robux', 4, 4],
      ['arppu', 'ARPPU (Robux)', 'line', 'sdk.arppu_robux', 4, 4],
    ],
  },
  health: {
    name: 'Health',
    widgets: [
      ['crash', 'Client crash rate', 'line', 'ClientCrashRate15m', 6, 4],
      ['errors', 'Errors', 'bar', 'sdk.errors', 6, 4],
      ['ccu', 'Peak concurrent players', 'line', 'PeakConcurrentPlayers', 6, 4],
      ['errors-by-version', 'Errors by place version', 'table', 'sdk.errors', 6, 4],
    ],
  },
};

function widgets(specs: readonly WidgetSpec[], from: string, to: string): DashboardWidget[] {
  let x = 0;
  let y = 0;
  return specs.map(([id, title, chart, metric, w, h]) => {
    if (x + w > 12) {
      x = 0;
      y += h;
    }
    const query: AnalyticsQuery = {
      metric,
      from,
      to,
      granularity: 'day',
      split: id === 'errors-by-version' ? 'place_version' : 'none',
      splitLimit: 5,
      filters: [],
      compare: 'none',
      environment: 'LIVE',
    };
    const widget = { id, title, chart, query, x, y, w, h };
    x += w;
    return widget;
  });
}

export function predefinedDashboards(now: Date): DashboardDto[] {
  const to = dayString(now);
  const from = addDays(to, -(RANGE_DAYS - 1));
  return (Object.keys(SPECS) as (keyof typeof SPECS)[]).map((key) => ({
    id: PREDEFINED_DASHBOARD_IDS[key],
    name: SPECS[key].name,
    widgets: widgets(SPECS[key].widgets, from, to),
    visibility: 'STUDIO',
    createdById: SYSTEM_USER,
    updatedAt: DEFINED_AT,
    predefined: true,
  }));
}

export function isPredefinedDashboard(id: string): boolean {
  return (Object.values(PREDEFINED_DASHBOARD_IDS) as string[]).includes(id);
}
