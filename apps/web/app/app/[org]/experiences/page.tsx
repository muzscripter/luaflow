'use client';

import { GameCards } from '@/components/app/game-cards';
import { NewExperienceDialog } from '@/components/app/new-experience';
import { NoExperiences } from '@/components/app/no-experiences';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { useProjects } from '@/lib/queries';

export default function ExperiencesPage() {
  const { org } = useOrg();
  const projects = useProjects(org.id);
  return (
    <>
      <PageHeader
        title="Experiences"
        description="Each experience keeps its own code review history and findings."
        actions={<NewExperienceDialog />}
      />
      <PageBody>
        <QueryState query={projects}>
          {(items) => (items.length === 0 ? <NoExperiences /> : <GameCards projects={items} />)}
        </QueryState>
      </PageBody>
    </>
  );
}
