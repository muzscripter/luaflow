'use client';

import { Suspense } from 'react';
import { PageSkeleton } from '@/components/app/query-state';
import { ComparePage } from '@/components/market/compare-page';

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ComparePage />
    </Suspense>
  );
}
