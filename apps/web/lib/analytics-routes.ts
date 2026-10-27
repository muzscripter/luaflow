/**
 * The analytics sections of an experience, in sidebar order. `ready` turns true as each page gets
 * its data-backed view; until then the page shows what it will answer and what it needs.
 * The analytics-platform work owns the flags; the sidebar only reads them.
 */
export type AnalyticsGroup = 'Overview' | 'Analytics' | 'Experiments' | 'Configure';

export interface AnalyticsRoute {
  slug: string;
  label: string;
  group: AnalyticsGroup;
  ready: boolean;
}

export const ANALYTICS_ROUTES: readonly AnalyticsRoute[] = [
  { slug: 'realtime', label: 'Realtime', group: 'Overview', ready: true },
  { slug: 'dashboards', label: 'Dashboards', group: 'Overview', ready: true },
  { slug: 'explore', label: 'Explore', group: 'Analytics', ready: true },
  { slug: 'funnels', label: 'Funnels', group: 'Analytics', ready: true },
  { slug: 'engagement', label: 'Engagement', group: 'Analytics', ready: true },
  { slug: 'distributions', label: 'Distributions', group: 'Analytics', ready: true },
  { slug: 'monetization', label: 'Monetization', group: 'Analytics', ready: true },
  { slug: 'health', label: 'Health', group: 'Analytics', ready: true },
  { slug: 'anomalies', label: 'Anomalies', group: 'Analytics', ready: true },
  { slug: 'segments', label: 'Segments', group: 'Experiments', ready: true },
  { slug: 'experiments', label: 'A/B testing', group: 'Experiments', ready: true },
  { slug: 'configs', label: 'Remote configs', group: 'Experiments', ready: true },
  { slug: 'integration', label: 'Integration', group: 'Configure', ready: true },
];
