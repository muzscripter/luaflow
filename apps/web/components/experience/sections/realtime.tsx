'use client';

import Link from 'next/link';
import { FeatureIntro } from '@/components/app/feature-intro';
import { Button } from '@/components/ui/button';
import { useExperience } from '../experience-context';
import { LinesPreview } from '../previews';
import {
  BuildingNote,
  ConnectAnalyticsButton,
  SectionPage,
  analyticsNotice,
  useAnalyticsRow,
} from '../section';

export function RealtimePage() {
  const { href } = useExperience();
  const { row, connected } = useAnalyticsRow();
  return (
    <SectionPage title="Realtime">
      <FeatureIntro
        notice={analyticsNotice(row)}
        title="See how your game is doing right now"
        description={
          <>
            <p>
              Concurrent players, server frame rate and crash rate for the last 24 hours, in
              half-hour steps, straight from Roblox’s Analytics Query API.
            </p>
            <p>Roblox keeps these performance numbers for 28 days.</p>
          </>
        }
        actions={
          connected ? (
            <>
              <Button asChild variant="secondary">
                <Link href={href('health')}>Open Health</Link>
              </Button>
              <BuildingNote />
            </>
          ) : (
            <ConnectAnalyticsButton row={row} />
          )
        }
        preview={<LinesPreview label="Concurrent players" />}
        notes={[
          {
            title: 'Players online',
            body: 'Peak concurrent players per half hour, so a spike or a drop shows the moment it happens.',
          },
          {
            title: 'Server health',
            body: 'Frame rate, memory and crashes beside the player count, by place version.',
          },
          {
            title: 'Releases marked',
            body: 'Releases you ship from ShipLua appear on the timeline, so cause and effect sit together.',
          },
        ]}
      />
    </SectionPage>
  );
}
