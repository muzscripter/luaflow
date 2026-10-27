'use client';

import { FeatureIntro } from '@/components/app/feature-intro';
import { RulesPreview } from '../previews';
import { BuildingNote, SectionPage } from '../section';

export function SegmentsPage() {
  return (
    <SectionPage title="Segments">
      <FeatureIntro
        title="Group players by who they are and what they do"
        description={
          <p>
            Roblox now segments players by new or returning, acquisition source, payer status,
            country, language, platform and engagement level. Build a segment once, then use it to
            filter charts, target experiments and serve different configs.
          </p>
        }
        actions={<BuildingNote>Segments are being built.</BuildingNote>}
        preview={<RulesPreview />}
        notes={[
          {
            title: 'Filter analytics',
            body: 'Look at retention or revenue for one group of players at a time.',
          },
          {
            title: 'Target experiments',
            body: 'Run a test only for new players, or only for one country.',
          },
          {
            title: 'Personal configs',
            body: 'Give a group its own config values, such as a starter offer for new players.',
          },
        ]}
      />
    </SectionPage>
  );
}
