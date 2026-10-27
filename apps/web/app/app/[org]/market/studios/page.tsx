'use client';

import { Suspense } from 'react';
import { PageSkeleton } from '@/components/app/query-state';
import { StudiosPage } from '@/components/market/studios-page';

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudiosPage />
    </Suspense>
  );
}
