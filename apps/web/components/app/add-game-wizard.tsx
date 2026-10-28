'use client';

import type { ConnectionDto, ProjectDto } from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Loader2, LogIn, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { StudioConnectPanel } from '@/components/app/add-from-studio';
import { AddableExperiences } from '@/components/app/addable-experiences';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';
import { cn } from '@/lib/cn';
import { keys, useProjects } from '@/lib/queries';

type Method = 'roblox' | 'studio' | 'id' | 'key';

/**
 * The one way to add a game. Signing in with Roblox and granting game access are explained here,
 * once, and every former entry point (Studio, found games, universe ID, Open Cloud) is a step of
 * this wizard rather than its own button.
 */
export function AddGameButton({
  size = 'md',
  variant = 'primary',
  label = 'Add a game',
  className,
}: {
  size?: 'sm' | 'md';
  variant?: 'primary' | 'secondary' | 'ghost';
  label?: string;
  className?: string;
}) {
  const { can } = useOrg();
  if (!can('project.create')) return null;
  return (
    <AddGameWizard
      trigger={
        <Button size={size} variant={variant} className={className}>
          <Plus aria-hidden />
          {label}
        </Button>
      }
    />
  );
}

export function AddGameWizard({ trigger }: { trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed top-[6vh] left-1/2 z-50 max-h-[88vh] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-y-auto rounded-lg bg-surface p-6 shadow-pop hairline">
          <Dialog.Title className="font-display text-lg font-semibold tracking-tight">
            Add a game
          </Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-6 text-fg-2">
            Signing in with Roblox only tells shipLua who you are. It does not let shipLua read a
            game. Adding a game is separate: you choose which experiences shipLua may read. shipLua
            never asks for your Roblox password or cookie.
          </Dialog.Description>
          <Dialog.Close className="absolute top-4 right-4 rounded-md p-1 text-fg-3 hover:text-fg">
            <X className="size-4" aria-hidden />
            <span className="sr-only">Close</span>
          </Dialog.Close>
          {open ? <WizardBody onDone={() => setOpen(false)} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function WizardBody({ onDone }: { onDone: () => void }) {
  const { org, can } = useOrg();
  const projects = useProjects(org.id);
  const [method, setMethod] = useState<Method>('roblox');
  const methods: { id: Method; label: string; hint: string; show: boolean }[] = [
    {
      id: 'roblox',
      label: 'Pick it on Roblox',
      hint: 'Recommended. You tick the games on Roblox’s own screen.',
      show: can('connection.create') || can('connection.read'),
    },
    {
      id: 'studio',
      label: 'From Roblox Studio',
      hint: 'Open the place and press Connect in the shipLua plugin.',
      show: true,
    },
    {
      id: 'id',
      label: 'Universe ID',
      hint: 'When you already have the id from Creator Hub.',
      show: true,
    },
    {
      id: 'key',
      label: 'Open Cloud key',
      hint: 'A read-only key, for teams that manage keys on the Creator Hub.',
      show: can('connection.create'),
    },
  ];
  const visible = methods.filter((item) => item.show);
  const current = visible.some((item) => item.id === method) ? method : (visible[0]?.id ?? 'id');

  return (
    <div className="mt-5 space-y-4">
      <div
        role="radiogroup"
        aria-label="How to add this game"
        className="grid gap-2 sm:grid-cols-2"
      >
        {visible.map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={current === item.id}
            onClick={() => setMethod(item.id)}
            className={cn(
              'rounded-md bg-bg-subtle px-3 py-2.5 text-left hairline hover:bg-surface-2',
              current === item.id && 'bg-surface-2 shadow-[inset_0_0_0_1px_var(--color-accent)]',
            )}
          >
            <span className="block text-sm font-medium text-fg">{item.label}</span>
            <span className="mt-0.5 block text-xs leading-5 text-fg-2">{item.hint}</span>
          </button>
        ))}
      </div>
      {current === 'roblox' ? <RobloxStep projects={projects.data ?? []} onDone={onDone} /> : null}
      {current === 'studio' ? <StudioConnectPanel onDone={onDone} /> : null}
      {current === 'id' ? <UniverseStep onDone={onDone} /> : null}
      {current === 'key' ? <ApiKeyStep projects={projects.data ?? []} /> : null}
      <p className="text-xs leading-5 text-fg-3">
        Can’t grant analytics access, for example a group game you don’t own? Add the game anyway,
        then{' '}
        <Link href="/docs/install-sdk" className="text-fg-2 underline underline-offset-4">
          install the shipLua SDK
        </Link>
        . It sends the events you choose, and it is not a second way to sign in.{' '}
        <Link href="/docs/connect-roblox" className="text-fg-2 underline underline-offset-4">
          Learn more
        </Link>
      </p>
    </div>
  );
}

function RobloxStep({ projects, onDone }: { projects: ProjectDto[]; onDone: () => void }) {
  const { org, csrfToken, href, can } = useOrg();
  const start = useMutation({
    mutationFn: () =>
      apiFetch<{ authorizationUrl: string }>(`/orgs/${org.id}/connections/roblox/oauth/start`, {
        method: 'POST',
        body: { returnTo: href('/experiences/found') },
        csrfToken,
      }),
    onSuccess: ({ authorizationUrl }) => {
      window.location.assign(authorizationUrl);
    },
  });
  return (
    <div className="space-y-3">
      <AddableExperiences onAdded={onDone} />
      {can('connection.create') ? (
        <div className="rounded-md bg-bg-subtle p-3 hairline">
          <p className="text-sm text-fg-2">
            You’ll go to roblox.com and tick the experiences shipLua may read. That permission is
            not your shipLua sign-in, and you can remove it later from Roblox or from Integrations.
          </p>
          <FormError message={start.error instanceof ApiError ? start.error.body.message : null} />
          <Button
            className="mt-3"
            variant="primary"
            disabled={start.isPending || start.isSuccess}
            onClick={() => start.mutate()}
          >
            {start.isPending || start.isSuccess ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <LogIn aria-hidden />
            )}
            Connect with Roblox
          </Button>
          {projects.length === 0 ? null : (
            <p className="mt-2 text-xs text-fg-3">
              Games you already added stay linked. Connecting again only changes which experiences
              Roblox shares.
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-fg-3">An owner or admin connects the Roblox account.</p>
      )}
    </div>
  );
}

function UniverseStep({ onDone }: { onDone: () => void }) {
  const { org, csrfToken, href } = useOrg();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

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
      onDone();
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
    <form onSubmit={(event) => void onSubmit(event)} className="space-y-3">
      <FormError message={error} />
      <Field label="Name" htmlFor="wizard-name" error={fieldErrors.name}>
        <Input id="wizard-name" name="name" required maxLength={100} placeholder="Harbor Tycoon" />
      </Field>
      <Field
        label="Universe ID"
        htmlFor="wizard-universe"
        hint="Creator Hub → the experience → settings. Optional if you only want a placeholder."
        error={fieldErrors.robloxUniverseId}
      >
        <Input
          id="wizard-universe"
          name="robloxUniverseId"
          inputMode="numeric"
          pattern="[0-9]*"
          className="font-mono"
        />
      </Field>
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
        Create
      </Button>
    </form>
  );
}

function ApiKeyStep({ projects }: { projects: ProjectDto[] }) {
  const { org, csrfToken } = useOrg();
  const queryClient = useQueryClient();
  const [added, setAdded] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: (body: { label: string; apiKey: string; projectId?: string }) =>
      apiFetch<{ connection: ConnectionDto }>(`/orgs/${org.id}/connections/api-keys`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: async ({ connection }) => {
      setAdded(connection.label);
      await queryClient.invalidateQueries({ queryKey: keys.connections(org.id) });
    },
  });
  const error = add.error instanceof ApiError ? add.error.body : null;
  const fieldErrors = Object.fromEntries((error?.details ?? []).map((d) => [d.path, d.message]));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdded(null);
    const form = new FormData(event.currentTarget);
    const projectId = formText(form, 'projectId');
    add.mutate({
      label: formText(form, 'label'),
      apiKey: formText(form, 'apiKey'),
      ...(projectId ? { projectId } : {}),
    });
    event.currentTarget.reset();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="text-sm text-fg-2">
        The key only reads game data. It is encrypted before it is stored and never shown again.
        Leave every write permission off.
      </p>
      <Field label="Name" htmlFor="wizard-key-label" error={fieldErrors.label}>
        <Input
          id="wizard-key-label"
          name="label"
          required
          maxLength={100}
          placeholder="Studio key"
        />
      </Field>
      <Field label="API key" htmlFor="wizard-key" error={fieldErrors.apiKey}>
        <Input
          id="wizard-key"
          name="apiKey"
          type="password"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste a read-only key"
        />
      </Field>
      <Field label="Link to experience" htmlFor="wizard-key-project">
        <Select id="wizard-key-project" name="projectId" defaultValue="">
          <option value="">The ones I pick on Roblox</option>
          {projects
            .filter((project) => project.status !== 'ARCHIVED')
            .map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
        </Select>
      </Field>
      <FormError message={error && Object.keys(fieldErrors).length === 0 ? error.message : null} />
      {added ? (
        <p role="status" className="text-xs text-ok">
          {added} added. shipLua is checking what it can read.
        </p>
      ) : null}
      <Button type="submit" disabled={add.isPending}>
        {add.isPending ? (
          <Loader2 className="animate-spin" aria-hidden />
        ) : (
          <KeyRound aria-hidden />
        )}
        Add key
      </Button>
    </form>
  );
}
