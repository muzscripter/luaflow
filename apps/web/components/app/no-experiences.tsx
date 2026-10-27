'use client';

import { Boxes } from 'lucide-react';
import { EmptyState } from '@/components/states';
import { NewExperienceDialog } from './new-experience';
import { useOrg } from './org-context';

export function NoExperiences() {
  const { can } = useOrg();
  return (
    <EmptyState
      icon={Boxes}
      title="No experiences yet"
      action={can('project.create') ? <NewExperienceDialog /> : null}
    >
      {can('project.create')
        ? 'Add your Roblox game to see its players, analytics and code reviews here.'
        : 'An owner or admin can add experiences to this workspace.'}
    </EmptyState>
  );
}
