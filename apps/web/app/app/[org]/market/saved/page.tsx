'use client';

import { Suspense } from 'react';
import { PageSkeleton } from '@/components/app/query-state';
import { SavedPage } from '@/components/market/saved-page';

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SavedPage />
    </Suspense>
  );
}
