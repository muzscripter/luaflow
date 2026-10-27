'use client';

import { Suspense } from 'react';
import { PageSkeleton } from '@/components/app/query-state';
import { OpportunitiesPage } from '@/components/market/opportunities-page';

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OpportunitiesPage />
    </Suspense>
  );
}
