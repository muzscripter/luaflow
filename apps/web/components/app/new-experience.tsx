'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';
import { keys } from '@/lib/queries';
import { FormError } from './form-error';
import { useOrg } from './org-context';

/**
 * Creates one experience by name and optional universe ID. The Add a game wizard is the only
 * place this form is shown.
 */
export function ExperienceIdForm({ onCreated }: { onCreated?: () => void }) {
  const { org, csrfToken, can, href } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  if (!can('project.create')) return null;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const universe = formText(form, 'robloxUniverseId').trim();
    setPending(true);
    setError(null);
    setFieldErrors({});
    try {
      const { project } = await apiFetch<{ project: ProjectDto }>(`/orgs/${org.id}/projects`, {
        method: 'POST',
        body: {
          name: formText(form, 'name'),
          ...(universe ? { robloxUniverseId: universe } : {}),
        },
        csrfToken,
      });
      await queryClient.invalidateQueries({ queryKey: keys.projects(org.id) });
      onCreated?.();
      router.push(href(`/experiences/${project.id}`));
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = Object.fromEntries(
          (caught.body.details ?? []).map((d) => [d.path, d.message]),
        );
        setFieldErrors(details);
        setError(Object.keys(details).length ? null : caught.body.message);
      } else {
        setError('Something went wrong. Try again.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="space-y-4">
      <FormError message={error} />
      <Field label="Name" htmlFor="exp-name" error={fieldErrors.name}>
        <Input
          id="exp-name"
          name="name"
          required
          maxLength={100}
          placeholder="Tycoon Simulator"
          autoFocus
        />
      </Field>
      <Field
        label="Universe ID"
        htmlFor="exp-universe"
        hint="Found in Creator Hub under the experience’s settings."
        error={fieldErrors.robloxUniverseId}
      >
        <Input
          id="exp-universe"
          name="robloxUniverseId"
          inputMode="numeric"
          pattern="[0-9]*"
          className="font-mono"
        />
      </Field>
      <div className="flex justify-end pt-1">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Add game
        </Button>
      </div>
    </form>
  );
}
