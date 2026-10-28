'use client';

import { AnomalyList } from '@/components/analytics/anomalies-page';
import { AlertWebhook } from '@/components/insights/alerts';
import { useExperience } from '../experience-context';
import { SectionPage } from '../section';

/** Unusual days shipLua found, then Roblox's own alerts for this game. */
export function AnomaliesPage() {
  const { project } = useExperience();
  return (
    <SectionPage
      title="Anomalies"
      description="Days where a metric moved far from what its recent history predicted. A move lines up in time with a change; it does not prove a cause."
    >
      <AnomalyList projectId={project.id} />
      <AlertWebhook project={project} />
    </SectionPage>
  );
}
