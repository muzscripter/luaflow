'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { DialogFooter, DialogShell } from '@/components/ui/dialog';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from '@/lib/api';
import { friendlyError } from '@/lib/api-errors';
import { keys } from '@/lib/queries';
import { FormError, type FormErrorValue } from './form-error';
import { useOrg } from './org-context';
import { formText } from '@/lib/form';

export function NewExperienceDialog({ trigger }: { trigger?: ReactNode }) {
  const { org, csrfToken, can, href } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const [error, setError] = useState<FormErrorValue | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  if (!can('project.create')) {
    return null;
  }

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
      setOpen(false);
      toast.success('Experience created', project.name);
      router.push(href(`/experiences/${project.id}`));
    } catch (caught) {
      if (caught instanceof ApiError) {
        const details = Object.fromEntries(
          (caught.body.details ?? []).map((d) => [d.path, d.message]),
        );
        setFieldErrors(details);
        setError(Object.keys(details).length ? null : friendlyError(caught));
      } else {
        setError(friendlyError(caught));
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <DialogShell
      open={open}
      onOpenChange={setOpen}
      trigger={
        trigger ?? (
          <Button variant="primary">
            <Plus aria-hidden />
            New experience
          </Button>
        )
      }
      title="New experience"
      description="An experience holds the code reviews and findings for one Roblox game."
    >
      <form onSubmit={(event) => void onSubmit(event)} className="mt-5 space-y-4">
        <FormError error={error} />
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
          label="Universe ID (optional)"
          htmlFor="exp-universe"
          hint="Found in Creator Hub under the experience’s settings. Used later for Roblox connections."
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
        <DialogFooter pending={pending} submitLabel="Create" className="mt-0 pt-2" />
      </form>
    </DialogShell>
  );
}
