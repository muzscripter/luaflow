'use client';

import type { ProjectDto } from '@luaflow/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { keys } from '@/lib/queries';
import { FormError } from './form-error';
import { useOrg } from './org-context';
import { formText } from '@/lib/form';

export function NewExperienceDialog({ trigger }: { trigger?: ReactNode }) {
  const { org, csrfToken, can, href } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        {trigger ?? (
          <Button variant="primary">
            <Plus aria-hidden />
            New experience
          </Button>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 rounded-lg bg-surface p-6 shadow-[0_24px_64px_rgb(0_0_0/0.6)] hairline">
          <Dialog.Title className="font-display text-lg font-semibold tracking-tight">
            New experience
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-fg-2">
            An experience holds the audits and findings for one Roblox game.
          </Dialog.Description>
          <Dialog.Close className="absolute top-4 right-4 rounded-md p-1 text-fg-3 hover:text-fg">
            <X className="size-4" aria-hidden />
            <span className="sr-only">Close</span>
          </Dialog.Close>
          <form onSubmit={(event) => void onSubmit(event)} className="mt-6 space-y-4">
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
            <div className="flex justify-end gap-2 pt-2">
              <Dialog.Close asChild>
                <Button variant="ghost">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" disabled={pending}>
                {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Create
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
