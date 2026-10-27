'use client';

import { useParams } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { ExperienceBar } from '@/components/experience/experience-bar';
import { ExperienceProvider } from '@/components/experience/experience-context';
import { useActiveProject } from '@/lib/active-project';
import { useRememberExperience } from '@/lib/library';
import { useProject } from '@/lib/queries';

/**
 * Everything inside one game shares this frame: the game's own menu replaces the studio menu in
 * the sidebar (see the shell), and a bar on top says which studio and game you are in.
 */
export default function ExperienceLayout({ children }: { children: ReactNode }) {
  const { projectId } = useParams<{ projectId: string }>();
  const { org, csrfToken, href } = useOrg();
  const project = useProject(org.id, projectId);
  const { setProjectId } = useActiveProject(org.id);
  useRememberExperience(org.id, csrfToken, projectId);
  // The assistant follows the game you are looking at.
  useEffect(() => {
    if (project.data?.status === 'ACTIVE') setProjectId(project.data.id);
  }, [project.data, setProjectId]);
  return (
    <QueryState
      query={project}
      notFound="This experience doesn’t exist, or it belongs to another studio."
    >
      {(data) => (
        <ExperienceProvider project={data} base={href(`/experiences/${data.id}`)}>
          <ExperienceBar />
          {children}
        </ExperienceProvider>
      )}
    </QueryState>
  );
}
