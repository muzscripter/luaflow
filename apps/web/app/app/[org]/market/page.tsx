'use client';

import { Suspense } from 'react';
import { PageSkeleton } from '@/components/app/query-state';
import { DiscoverPage } from '@/components/market/discover-page';

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DiscoverPage />
    </Suspense>
  );
}
