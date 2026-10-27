'use client';

import { Suspense } from 'react';
import { PageSkeleton } from '@/components/app/query-state';
import { MarketChartsPage } from '@/components/market/market-page';

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MarketChartsPage />
    </Suspense>
  );
}
