'use client';

import dynamic from 'next/dynamic';
import { SoftGlow } from '@/components/ui/soft-glow';

/**
 * TrendChart in its own chunk: recharts loads when a chart first renders, not with the page.
 * The placeholder keeps the chart's height so nothing shifts.
 */
export const LazyTrendChart = dynamic(() => import('./trend-chart').then((m) => m.TrendChart), {
  ssr: false,
  loading: () => (
    <div className="relative isolate h-56 w-full rounded-md" aria-hidden>
      <SoftGlow at="center" />
    </div>
  ),
});
