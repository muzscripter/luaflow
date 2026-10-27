'use client';

import { FeedbackInbox } from '@/components/app/feedback-inbox';
import { useExperience } from '../experience-context';
import { SectionPage } from '../section';

export function FeedbackPage() {
  const { project } = useExperience();
  return (
    <SectionPage title="Player feedback">
      <FeedbackInbox project={project} />
    </SectionPage>
  );
}
