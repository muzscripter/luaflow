'use client';

import { PageBody, PageHeader } from '@/components/app/page-header';
import { WorkLog } from '@/components/app/work-log';

export default function WorkLogPage() {
  return (
    <>
      <PageHeader
        title="Work log"
        description="What your coding agent did for you, and what’s left. Only you see your log."
      />
      <PageBody>
        <WorkLog />
      </PageBody>
    </>
  );
}
