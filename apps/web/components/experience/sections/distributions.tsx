'use client';

import { FeatureIntro } from '@/components/app/feature-intro';
import { BarsPreview } from '../previews';
import { BuildingNote, SectionPage } from '../section';

export function DistributionsPage() {
  return (
    <SectionPage title="Distributions">
      <FeatureIntro
        title="See the whole spread, not just the average"
        description={
          <>
            <p>
              Histograms of playtime, sessions and spend per player show where most of your players
              sit and where the outliers are.
            </p>
            <p>
              They need per-player numbers, which come from the ShipLua event SDK once it ships.
              Roblox’s analytics API reports totals and averages.
            </p>
          </>
        }
        actions={<BuildingNote>The event SDK is being built.</BuildingNote>}
        preview={<BarsPreview />}
        notes={[
          {
            title: 'Per-player metrics',
            body: 'Lifetime playtime, session count or Robux spent, bucketed so the shape is clear.',
          },
          {
            title: 'Flexible buckets',
            body: 'Change bucket sizes and filters to focus on the question you have.',
          },
          {
            title: 'Compare groups',
            body: 'Put new and returning players, or payers and non-payers, side by side.',
          },
        ]}
      />
    </SectionPage>
  );
}
