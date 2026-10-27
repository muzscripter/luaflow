'use client';

import { Suspense } from 'react';
import { PageSkeleton } from '@/components/app/query-state';
import { FinderPage } from '@/components/market/finder-page';

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FinderPage />
    </Suspense>
  );
}
