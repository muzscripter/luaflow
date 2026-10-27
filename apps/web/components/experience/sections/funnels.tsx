'use client';

import { FeatureIntro } from '@/components/app/feature-intro';
import { FunnelPreview } from '../previews';
import { BuildingNote, SectionPage } from '../section';

export function FunnelsPage() {
  return (
    <SectionPage title="Funnels">
      <FeatureIntro
        title="See how players move through your game"
        description={
          <>
            <p>
              Set up a funnel for each step of the player journey, from first join to first purchase
              or from level start to level complete, and see where players drop off.
            </p>
            <p>
              Funnels are built from step events your game sends to ShipLua with the event SDK,
              which is on the way.
            </p>
          </>
        }
        actions={<BuildingNote>The event SDK is being built.</BuildingNote>}
        preview={<FunnelPreview />}
        notes={[
          {
            title: 'Progression funnels',
            body: 'Find the levels with the most quits and failures, so you know what to fix first.',
          },
          {
            title: 'Steps from your events',
            body: 'Pick the events that matter and ShipLua turns them into ordered steps.',
          },
          {
            title: 'Answers in seconds',
            body: 'Save a funnel and come back to it after every release.',
          },
        ]}
      />
    </SectionPage>
  );
}
