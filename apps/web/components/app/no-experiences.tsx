'use client';

import { Boxes, FlaskConical, Loader2 } from 'lucide-react';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { FormError } from './form-error';
import { NewExperienceDialog, useLoadSample } from './new-experience';
import { useOrg } from './org-context';

export function NoExperiences() {
  const { can } = useOrg();
  const sample = useLoadSample();
  return (
    <EmptyState
      icon={Boxes}
      title="No experiences yet"
      action={
        can('project.create') ? (
          <div className="flex flex-col items-center gap-3">
            <div className="flex flex-wrap justify-center gap-2">
              <NewExperienceDialog />
              <Button
                variant="outline"
                onClick={() => void sample.load()}
                disabled={sample.pending}
              >
                {sample.pending ? (
                  <Loader2 className="animate-spin" aria-hidden />
                ) : (
                  <FlaskConical aria-hidden />
                )}
                Try a sample place
              </Button>
            </div>
            <FormError message={sample.error} />
          </div>
        ) : null
      }
    >
      {can('project.create')
        ? 'Add the game you want to review, or run a real code review on our sample shop place to see what a report looks like.'
        : 'An owner or admin can add experiences to this workspace.'}
    </EmptyState>
  );
}
