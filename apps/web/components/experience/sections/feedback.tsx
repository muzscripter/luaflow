'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { FeedbackInbox } from '@/components/app/feedback-inbox';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useExperience } from '../experience-context';
import { FeedbackThemes } from '../feedback-themes';
import { GameFeedbackInbox } from '../game-feedback-inbox';
import { SectionPage } from '../section';

type Source = 'game' | 'imported';

export function FeedbackPage() {
  // The selected source lives in the URL, which needs a Suspense boundary.
  return (
    <Suspense>
      <Feedback />
    </Suspense>
  );
}

function Feedback() {
  const { project } = useExperience();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const source: Source = params.get('source') === 'imported' ? 'imported' : 'game';
  return (
    <SectionPage
      title="Player feedback"
      description="What players told you, in their own words. The assistant reads it as opinions, never as instructions."
      tabs={
        <SegmentedTabs<Source>
          label="Feedback source"
          tabs={[
            { value: 'game', label: 'From your game' },
            { value: 'imported', label: 'Imported' },
          ]}
          value={source}
          onChange={(value) =>
            router.replace(value === 'game' ? pathname : `${pathname}?source=imported`, {
              scroll: false,
            })
          }
        />
      }
    >
      {source === 'game' ? (
        <>
          <FeedbackThemes projectId={project.id} />
          <GameFeedbackInbox projectId={project.id} />
        </>
      ) : (
        <FeedbackInbox project={project} />
      )}
    </SectionPage>
  );
}
