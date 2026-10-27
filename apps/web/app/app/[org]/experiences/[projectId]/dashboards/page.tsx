'use client';

import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { DashboardsPage } from '@/components/analytics/dashboards-page';
import { PageSkeleton } from '@/components/app/query-state';

export default function Page() {
  const { org, projectId } = useParams<{ org: string; projectId: string }>();
  // Tabs and prefilled queries read the URL, which needs a Suspense boundary.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardsPage orgSlug={org} projectId={projectId} />
    </Suspense>
  );
}
