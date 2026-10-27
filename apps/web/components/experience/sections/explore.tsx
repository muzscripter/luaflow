'use client';

import { AskAiButton } from '@/components/ai/ask-button';
import { FeatureIntro } from '@/components/app/feature-intro';
import { useExperience } from '../experience-context';
import { QueryPreview } from '../previews';
import {
  BuildingNote,
  ConnectAnalyticsButton,
  SectionPage,
  analyticsNotice,
  useAnalyticsRow,
} from '../section';

export function ExplorePage() {
  const { project } = useExperience();
  const { row, connected } = useAnalyticsRow();
  return (
    <SectionPage title="Explore">
      <FeatureIntro
        notice={analyticsNotice(row)}
        title="Ask your game data anything"
        description={
          <>
            <p>
              Pick any metric Roblox tracks, choose a date range, and split it by platform, country,
              place version or new versus returning players.
            </p>
            <p>
              Until the query builder is here, the agent can answer the same questions in words.
            </p>
          </>
        }
        actions={
          connected ? (
            <>
              <AskAiButton
                variant="brand"
                projectId={project.id}
                question={`How have daily active users for ${project.name} changed over the last 28 days, split by platform?`}
              >
                Ask the agent
              </AskAiButton>
              <BuildingNote>The query builder is being built.</BuildingNote>
            </>
          ) : (
            <ConnectAnalyticsButton row={row} />
          )
        }
        preview={<QueryPreview />}
        notes={[
          {
            title: 'Every Roblox metric',
            body: 'Players, retention, session length, revenue, payers, acquisition and performance.',
          },
          {
            title: 'Split and compare',
            body: 'Break a metric down by a dimension, or put two date ranges side by side.',
          },
          {
            title: 'Save what you find',
            body: 'Keep a query and pin it to a dashboard for the whole studio.',
          },
        ]}
      />
    </SectionPage>
  );
}
