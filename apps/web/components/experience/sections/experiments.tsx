'use client';

import { FeatureIntro } from '@/components/app/feature-intro';
import { SplitPreview } from '../previews';
import { BuildingNote, SectionPage } from '../section';

export function ExperimentsPage() {
  return (
    <SectionPage title="A/B testing">
      <FeatureIntro
        title="Test a change before everyone gets it"
        description={
          <>
            <p>
              Does a shorter tutorial keep more players? Does a cheaper starter pack earn more? Run
              two versions side by side and let the numbers decide.
            </p>
            <p>
              Experiments run on Roblox through its Experiments API: ShipLua will set them up, start
              them, and read the results with you.
            </p>
          </>
        }
        actions={<BuildingNote>Experiments are being built.</BuildingNote>}
        preview={<SplitPreview />}
        notes={[
          {
            title: 'Pick a goal',
            body: 'Playtime, revenue per player or payer conversion decides the winner.',
          },
          {
            title: 'Target an audience',
            body: 'Limit a test to a country, a language, new players or payers.',
          },
          {
            title: 'Trust the result',
            body: 'Roblox checks the split is fair and tells you the smallest change it can detect.',
          },
        ]}
      />
    </SectionPage>
  );
}
