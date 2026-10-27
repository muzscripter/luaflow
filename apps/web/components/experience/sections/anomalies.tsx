'use client';

import { AnomalyList } from '@/components/analytics/anomalies-page';
import { FeatureIntro } from '@/components/app/feature-intro';
import { AlertWebhook } from '@/components/insights/alerts';
import { useExperience } from '../experience-context';
import { AlertPreview } from '../previews';
import { SectionPage } from '../section';

export function AnomaliesPage() {
  const { project } = useExperience();
  return (
    <SectionPage
      title="Anomalies"
      description="Days where a metric moved far from what its recent history predicted. A move lines up in time with a change; it does not prove a cause."
    >
      <AnomalyList projectId={project.id} />
      <FeatureIntro
        title="Hear about a problem before your players tell you"
        description={
          <>
            <p>
              Roblox can watch a metric, such as crash rate or players online, and send an alert
              when it crosses a line you set. ShipLua receives those alerts through a webhook and
              records them for this game.
            </p>
            <p>
              Roblox’s alerts are in early access for experiences with 100 or more daily players.
            </p>
          </>
        }
        preview={<AlertPreview />}
        notes={[
          {
            title: 'Your thresholds',
            body: 'Above, below, or a change against the previous period, per metric.',
          },
          {
            title: 'Recorded, never acted on',
            body: 'Alerts are kept as a record next to your releases. Nothing changes in your game.',
          },
          {
            title: 'Verified',
            body: 'Each delivery must carry Roblox’s signature, made with the secret you save below.',
          },
        ]}
      />
      <AlertWebhook project={project} />
    </SectionPage>
  );
}
