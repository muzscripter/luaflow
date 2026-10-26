'use client';

import type { ProjectDto, UpdateProjectRequest } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { PermissionDeniedState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';
import { FormError } from './form-error';
import { useOrg } from './org-context';
import { formText } from '@/lib/form';

export function ExperienceSettings({ project }: { project: ProjectDto }) {
  const { org, csrfToken, can } = useOrg();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const mutation = useMutation({
    mutationFn: (body: UpdateProjectRequest) =>
      apiFetch<{ project: ProjectDto }>(`/orgs/${org.id}/projects/${project.id}`, {
        method: 'PATCH',
        body,
        csrfToken,
      }),
    onSuccess: async ({ project: updated }) => {
      queryClient.setQueryData(keys.project(org.id, project.id), updated);
      await queryClient.invalidateQueries({ queryKey: keys.projects(org.id) });
      setSaved(true);
    },
  });

  if (!can('project.create')) {
    return <PermissionDeniedState action="change experience settings" />;
  }

  const error = mutation.error instanceof ApiError ? mutation.error.body : null;
  const fieldErrors = Object.fromEntries((error?.details ?? []).map((d) => [d.path, d.message]));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const universe = formText(form, 'robloxUniverseId').trim();
    mutation.mutate({ name: formText(form, 'name'), robloxUniverseId: universe || null });
  }

  const archived = project.status === 'ARCHIVED';

  return (
    <div className="max-w-2xl space-y-6">
      <Panel title="General">
        <form onSubmit={onSubmit} className="space-y-4">
          <FormError
            message={error && Object.keys(fieldErrors).length === 0 ? error.message : null}
          />
          <Field label="Name" htmlFor="settings-name" error={fieldErrors.name}>
            <Input
              id="settings-name"
              name="name"
              defaultValue={project.name}
              required
              maxLength={100}
            />
          </Field>
          <Field
            label="Roblox universe ID"
            htmlFor="settings-universe"
            hint="Optional. Leave empty to unlink."
            error={fieldErrors.robloxUniverseId}
          >
            <Input
              id="settings-universe"
              name="robloxUniverseId"
              defaultValue={project.robloxUniverseId ?? ''}
              inputMode="numeric"
              className="font-mono"
            />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Save changes
            </Button>
            {saved ? (
              <span role="status" className="text-xs text-ok">
                Saved
              </span>
            ) : null}
          </div>
        </form>
      </Panel>
      {can('project.archive') ? (
        <Panel title={archived ? 'Restore experience' : 'Archive experience'}>
          <p className="text-sm text-fg-2">
            {archived
              ? 'Restoring makes the experience active again.'
              : 'Archiving hides the experience from the overview. Audit history and findings are kept.'}
          </p>
          <Button
            className="mt-4"
            variant={archived ? 'secondary' : 'danger'}
            disabled={mutation.isPending}
            onClick={() => {
              if (archived || window.confirm(`Archive ${project.name}?`)) {
                setSaved(false);
                mutation.mutate({ status: archived ? 'ACTIVE' : 'ARCHIVED' });
              }
            }}
          >
            {archived ? 'Restore' : 'Archive'}
          </Button>
        </Panel>
      ) : null}
    </div>
  );
}
