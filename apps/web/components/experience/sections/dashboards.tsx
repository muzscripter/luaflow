'use client';

import { Suspense } from 'react';
import { DashboardsPage as View } from '@/components/analytics/dashboards-page';
import { PageSkeleton } from '@/components/app/query-state';
import { useExperience } from '../experience-context';

export function DashboardsPage() {
  const { project } = useExperience();
  // Tabs and prefilled queries read the URL, which needs a Suspense boundary.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <View orgSlug="" projectId={project.id} />
    </Suspense>
  );
}
