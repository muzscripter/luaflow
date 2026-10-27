'use client';

import { AddFromStudioDialog } from '@/components/app/add-from-studio';
import { AddableExperiences } from '@/components/app/addable-experiences';
import { GameCards } from '@/components/app/game-cards';
import { NewExperienceDialog } from '@/components/app/new-experience';
import { NoExperiences } from '@/components/app/no-experiences';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { PendingExperiences } from '@/components/app/pending-experiences';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { useProjects } from '@/lib/queries';
import { Plus, Radar } from 'lucide-react';
import Link from 'next/link';

export default function ExperiencesPage() {
  const { org, href } = useOrg();
  const projects = useProjects(org.id);
  return (
    <>
      <PageHeader
        title="Experiences"
        description="Each Roblox game you run, with its health, insights, releases and code reviews."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="primary">
              <Link href={href('/experiences/found')}>
                <Radar aria-hidden />
                Found on Roblox
              </Link>
            </Button>
            <AddFromStudioDialog />
            <NewExperienceDialog
              trigger={
                <Button variant="secondary">
                  <Plus aria-hidden />
                  Add by ID
                </Button>
              }
            />
          </div>
        }
      />
      <PageBody>
        <PendingExperiences />
        <AddableExperiences className="mb-8" />
        <QueryState query={projects}>
          {(items) => (items.length === 0 ? <NoExperiences /> : <GameCards projects={items} />)}
        </QueryState>
      </PageBody>
    </>
  );
}
