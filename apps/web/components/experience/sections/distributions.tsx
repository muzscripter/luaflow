'use client';

import { Suspense } from 'react';
import { DistributionsPage as View } from '@/components/analytics/distributions-page';
import { PageSkeleton } from '@/components/app/query-state';
import { useExperience } from '../experience-context';

export function DistributionsPage() {
  const { project } = useExperience();
  // Tabs and prefilled queries read the URL, which needs a Suspense boundary.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <View orgSlug="" projectId={project.id} />
    </Suspense>
  );
}
