'use client';

import { Suspense } from 'react';
import { PageSkeleton } from '@/components/app/query-state';
import { MarketPage } from '@/components/market/market-page';

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MarketPage />
    </Suspense>
  );
}
