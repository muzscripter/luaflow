'use client';

import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { MonetizationPage } from '@/components/analytics/monetization-page';
import { PageSkeleton } from '@/components/app/query-state';

export default function Page() {
  const { org, projectId } = useParams<{ org: string; projectId: string }>();
  // Tabs and prefilled queries read the URL, which needs a Suspense boundary.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MonetizationPage orgSlug={org} projectId={projectId} />
    </Suspense>
  );
}
