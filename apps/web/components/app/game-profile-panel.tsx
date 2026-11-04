'use client';

import type {
  GameProfileDto,
  GameProfileInput,
  ProjectDto,
  UpdateCadenceDto,
} from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';
import { keys, useGameProfile } from '@/lib/queries';

const CADENCES: { value: UpdateCadenceDto; label: string }[] = [
  { value: 'WEEKLY', label: 'Every week' },
  { value: 'BIWEEKLY', label: 'Every two weeks' },
  { value: 'MONTHLY', label: 'Every month' },
  { value: 'IRREGULAR', label: 'When it’s ready' },
];

export function GameProfilePanel({ project }: { project: ProjectDto }) {
  const { org, can } = useOrg();
  const profile = useGameProfile(org.id, project.id);
  const [editing, setEditing] = useState(false);
  const empty = profile.data && !profile.data.updatedAt;
  const editable = can('game_profile.update');

  return (
    <Panel
      title="About this game"
      description="The assistant uses this to fit its suggestions."
      actions={
        editable && profile.data && !editing && !empty ? (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            Edit
          </Button>
        ) : null
      }
    >
      {!profile.data ? (
        <LoadingState />
      ) : editing || (empty && editable) ? (
        <ProfileForm project={project} profile={profile.data} onDone={() => setEditing(false)} />
      ) : empty ? (
        <p className="text-sm text-fg-3">Not filled in yet.</p>
      ) : (
        <dl className="space-y-2 text-sm">
          {(
            [
              ['Genre', profile.data.genre],
              ['Players', profile.data.audience],
              ['Core loop', profile.data.coreLoop],
              ['Goals', profile.data.goals],
              ['Monetization', profile.data.monetizationNotes],
              [
                'Updates',
                CADENCES.find((c) => c.value === profile.data.updateCadence)?.label ?? null,
              ],
              ['Next update', profile.data.nextUpdateAt],
            ] as const
          )
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt className="text-2xs text-fg-3">{label}</dt>
                <dd className="whitespace-pre-line text-fg-2">{value}</dd>
              </div>
            ))}
        </dl>
      )}
    </Panel>
  );
}

function ProfileForm({
  project,
  profile,
  onDone,
}: {
  project: ProjectDto;
  profile: GameProfileDto;
  onDone: () => void;
}) {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (body: GameProfileInput) =>
      apiFetch<{ profile: GameProfileDto }>(`/orgs/${org.id}/projects/${project.id}/profile`, {
        method: 'PUT',
        body,
        csrfToken,
      }),
    onSuccess: ({ profile: saved }) => {
      queryClient.setQueryData(keys.profile(org.id, project.id), saved);
      onDone();
    },
  });
  const error = save.error instanceof ApiError ? save.error.body : null;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const cadence = formText(form, 'updateCadence');
    const next = formText(form, 'nextUpdateAt');
    save.mutate({
      genre: formText(form, 'genre'),
      audience: formText(form, 'audience'),
      coreLoop: formText(form, 'coreLoop'),
      goals: formText(form, 'goals'),
      monetizationNotes: formText(form, 'monetizationNotes'),
      updateCadence: cadence ? (cadence as UpdateCadenceDto) : null,
      nextUpdateAt: next || null,
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Field label="Genre" htmlFor="profile-genre">
        <Input
          id="profile-genre"
          name="genre"
          maxLength={100}
          defaultValue={profile.genre ?? ''}
          placeholder="Tycoon, obby, simulator…"
        />
      </Field>
      <Field label="Who plays it" htmlFor="profile-audience">
        <Input
          id="profile-audience"
          name="audience"
          maxLength={300}
          defaultValue={profile.audience ?? ''}
          placeholder="Ages 9 to 13, mostly mobile"
        />
      </Field>
      <Field label="What players do" htmlFor="profile-loop">
        <Textarea
          id="profile-loop"
          name="coreLoop"
          rows={2}
          maxLength={1000}
          defaultValue={profile.coreLoop ?? ''}
          placeholder="Hatch pets, train them, battle friends"
        />
      </Field>
      <Field label="What you want next" htmlFor="profile-goals">
        <Textarea
          id="profile-goals"
          name="goals"
          rows={2}
          maxLength={1000}
          defaultValue={profile.goals ?? ''}
          placeholder="More players coming back on day 2"
        />
      </Field>
      <Field label="How it makes money" htmlFor="profile-money">
        <Textarea
          id="profile-money"
          name="monetizationNotes"
          rows={2}
          maxLength={1000}
          defaultValue={profile.monetizationNotes ?? ''}
          placeholder="2x speed pass, egg packs"
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Updates" htmlFor="profile-cadence">
          <Select
            id="profile-cadence"
            name="updateCadence"
            defaultValue={profile.updateCadence ?? ''}
          >
            <option value="">Not set</option>
            {CADENCES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Next update" htmlFor="profile-next">
          <Input
            id="profile-next"
            name="nextUpdateAt"
            type="date"
            defaultValue={profile.nextUpdateAt ?? ''}
          />
        </Field>
      </div>
      <FormError message={error?.message ?? null} />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Save
        </Button>
        {profile.updatedAt ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
