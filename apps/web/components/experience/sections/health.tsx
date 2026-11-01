'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AnomalyList } from '@/components/analytics/anomalies-page';
import { GameHealth } from '@/components/app/game-health';
import { PageSkeleton } from '@/components/app/query-state';
import { AlertWebhook } from '@/components/insights/alerts';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useExperience } from '../experience-context';
import { SectionPage } from '../section';

/** Roblox's crash, memory and frame-rate numbers, and the unusual days shipLua found. */
export function HealthPage() {
  // The tab lives in the URL, which needs a Suspense boundary.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Health />
    </Suspense>
  );
}

function Health() {
  const { project } = useExperience();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = params.get('tab') === 'anomalies' ? 'anomalies' : 'health';
  return (
    <SectionPage
      title="Health"
      description={
        tab === 'anomalies'
          ? 'Days where a metric moved far from what its recent history predicted, and weeks where peak players fell 20% or more against the week before. A move lines up in time with a change; it does not prove a cause.'
          : 'Crash rate, memory and frame rate from Roblox. Roblox keeps these for 28 days.'
      }
      tabs={
        <SegmentedTabs
          label="Health"
          tabs={[
            { value: 'health', label: 'Game health' },
            { value: 'anomalies', label: 'Anomalies' },
          ]}
          value={tab}
          onChange={(value) =>
            router.replace(value === 'anomalies' ? `${pathname}?tab=anomalies` : pathname, {
              scroll: false,
            })
          }
        />
      }
    >
      {tab === 'anomalies' ? (
        <>
          <AnomalyList projectId={project.id} />
          <AlertWebhook project={project} />
        </>
      ) : (
        <GameHealth project={project} />
      )}
    </SectionPage>
  );
}
