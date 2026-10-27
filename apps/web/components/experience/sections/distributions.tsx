'use client';

import { BarChart3 } from 'lucide-react';
import { SdkToolPage } from '../sdk-tool';

export function DistributionsPage() {
  return (
    <SdkToolPage
      title="Distributions"
      description="The spread behind an average: playtime, sessions and spend per player."
      savedLabel="Saved views"
      savedEmpty="No views yet"
      icon={BarChart3}
      areaTitle="Histogram"
      areaDetail="Distributions need per-player numbers. Roblox’s analytics report totals and averages, so these come from the events your game sends."
      fills={[
        'Histograms of playtime, sessions and Robux spent per player',
        'Median and percentiles beside the average',
        'The same spread split by platform or new versus returning players',
      ]}
    />
  );
}
