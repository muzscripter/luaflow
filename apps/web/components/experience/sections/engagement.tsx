'use client';

import Link from 'next/link';
import { FeatureIntro } from '@/components/app/feature-intro';
import { Button } from '@/components/ui/button';
import { useExperience } from '../experience-context';
import { CohortPreview } from '../previews';
import {
  BuildingNote,
  ConnectAnalyticsButton,
  SectionPage,
  analyticsNotice,
  useAnalyticsRow,
} from '../section';

export function EngagementPage() {
  const { href } = useExperience();
  const { row, connected } = useAnalyticsRow();
  return (
    <SectionPage title="Engagement">
      <FeatureIntro
        notice={analyticsNotice(row)}
        title="Find out who comes back, and for how long"
        description={
          <>
            <p>
              Day 1, day 7 and day 30 retention, average session length, playtime per player and
              daily-to-monthly stickiness, from Roblox’s analytics.
            </p>
            <p>Split retention by acquisition source to see which players stay.</p>
          </>
        }
        actions={
          connected ? (
            <>
              <Button asChild variant="secondary">
                <Link href={href()}>See retention on Game home</Link>
              </Button>
              <BuildingNote>Cohort tables are being built.</BuildingNote>
            </>
          ) : (
            <ConnectAnalyticsButton row={row} />
          )
        }
        preview={<CohortPreview />}
        notes={[
          {
            title: 'Retention',
            body: 'How many players return 1, 7 and 30 days after their first visit.',
          },
          {
            title: 'Sessions',
            body: 'Average session length and playtime per daily player, day by day.',
          },
          {
            title: 'Stickiness',
            body: 'Daily players as a share of monthly players: how often people come back.',
          },
        ]}
      />
    </SectionPage>
  );
}
