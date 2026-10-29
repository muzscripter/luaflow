'use client';

import dynamic from 'next/dynamic';

/**
 * TrendChart in its own chunk: recharts loads when a chart first renders, not with the page.
 * The placeholder keeps the chart's height so nothing shifts.
 */
export const LazyTrendChart = dynamic(() => import('./trend-chart').then((m) => m.TrendChart), {
  ssr: false,
  loading: () => <div className="h-56 w-full animate-pulse rounded-md bg-surface-2" aria-hidden />,
});
