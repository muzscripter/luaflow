'use client';

import { Suspense } from 'react';
import { FunnelDetailPage as Detail } from '@/components/analytics/funnel-detail';
import { FunnelsPage as View, NewFunnelPage as New } from '@/components/analytics/funnels-page';
import { PageSkeleton } from '@/components/app/query-state';
import { useExperience } from '../experience-context';

// Tabs and prefilled queries read the URL, which needs a Suspense boundary.
export function FunnelsPage() {
  const { project } = useExperience();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <View orgSlug="" projectId={project.id} />
    </Suspense>
  );
}

export function NewFunnelPage() {
  const { project } = useExperience();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <New projectId={project.id} />
    </Suspense>
  );
}

export function FunnelDetailPage() {
  const { project } = useExperience();
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Detail projectId={project.id} />
    </Suspense>
  );
}
