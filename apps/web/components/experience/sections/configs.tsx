'use client';

import { FeatureIntro } from '@/components/app/feature-intro';
import { ConfigPreview } from '../previews';
import { BuildingNote, SectionPage } from '../section';

export function ConfigsPage() {
  return (
    <SectionPage title="Remote configs">
      <FeatureIntro
        title="Change your game without a new release"
        description={
          <>
            <p>
              Keep values like prices, timers and difficulty in Roblox’s in-game configs, and change
              them live. Conditional configs give different players different values.
            </p>
            <p>
              Rules are checked top to bottom; the first match wins and everyone else gets the
              default.
            </p>
          </>
        }
        actions={<BuildingNote>Configs are being built.</BuildingNote>}
        preview={<ConfigPreview />}
        notes={[
          {
            title: 'Live values',
            body: 'Tune your game between updates without publishing a new place version.',
          },
          {
            title: 'Per audience',
            body: 'Country, language, acquisition source, new or returning, payer or not.',
          },
          {
            title: 'Ready for tests',
            body: 'Every experiment changes a config, so this is where tests start.',
          },
        ]}
      />
    </SectionPage>
  );
}
