'use client';

import { AccessState } from '@/components/app/access-state';
import type { ProjectDto, UpdateProjectRequest } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';
import { FormError } from './form-error';
import { useOrg } from './org-context';
import { formText } from '@/lib/form';
import { useConfirm } from '@/components/ui/confirm-dialog';

export function ExperienceSettings({ project }: { project: ProjectDto }) {
  const confirm = useConfirm();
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

  if (!can('project.create') && !can('project.notes')) {
    return <AccessState reason="role" action="change experience settings" />;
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
      {can('project.notes') ? <NotesPanel project={project} save={mutation} /> : null}
      {can('project.create') ? (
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
      ) : null}
      {can('project.archive') ? (
        <Panel title={archived ? 'Restore experience' : 'Archive experience'}>
          <p className="text-sm text-fg-2">
            {archived
              ? 'Restoring makes the experience active again.'
              : 'Archiving hides the experience from the overview. Code review history and findings are kept.'}
          </p>
          <Button
            className="mt-4"
            variant={archived ? 'secondary' : 'danger'}
            disabled={mutation.isPending}
            onClick={() => {
              const run = () => {
                setSaved(false);
                mutation.mutate({ status: archived ? 'ACTIVE' : 'ARCHIVED' });
              };
              if (archived) return run();
              void confirm({
                title: `Archive ${project.name}?`,
                description: 'It leaves your lists. History is kept and you can restore it.',
                confirmLabel: 'Archive',
                tone: 'danger',
              }).then((ok) => {
                if (ok) run();
              });
            }}
          >
            {archived ? 'Restore' : 'Archive'}
          </Button>
        </Panel>
      ) : null}
    </div>
  );
}

/**
 * Notes the assistant and connected AI tools read as this experience's context: conventions,
 * what not to touch, who owns what. Saves when the field loses focus.
 */
function NotesPanel({
  project,
  save,
}: {
  project: ProjectDto;
  save: { mutate: (body: UpdateProjectRequest) => void; isPending: boolean };
}) {
  const [savedNotes, setSavedNotes] = useState(project.notes ?? '');
  return (
    <Panel
      title="Notes for AI"
      description="The assistant and your connected AI tools read these when they work on this experience. Write the conventions, what not to touch, and who owns what."
    >
      <Field
        label="Notes"
        htmlFor="settings-notes"
        hint="Saved when you click away. Up to 10,000 characters."
      >
        <Textarea
          id="settings-notes"
          name="notes"
          rows={8}
          maxLength={10000}
          className="font-sans text-sm leading-6"
          defaultValue={project.notes ?? ''}
          placeholder="For example: combat code lives in ServerScriptService/Combat. Never edit the DataStore schema without Sam."
          onBlur={(event) => {
            const value = event.currentTarget.value.trim();
            if (value === savedNotes) return;
            setSavedNotes(value);
            save.mutate({ notes: value || null });
          }}
        />
      </Field>
    </Panel>
  );
}
