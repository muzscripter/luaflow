'use client';

import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { ExplorePage } from '@/components/analytics/explore-page';
import { PageSkeleton } from '@/components/app/query-state';

/** The metric explorer over Roblox and ShipLua SDK metrics, with splits and filters. */
export default function Page() {
  const { projectId } = useParams<{ projectId: string }>();
  // The query lives in the URL, which needs a Suspense boundary.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ExplorePage orgSlug="" projectId={projectId} />
    </Suspense>
  );
}
