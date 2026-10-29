'use client';

import {
  apiKeyPasteProblem,
  type CheckApiKeyResponse,
  type ConnectionDto,
  type ProjectDto,
} from '@luaflow/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, KeyRound, Loader2, LogIn, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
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
  // Two main ways to add a game; Studio and a bare universe ID stay available as other ways.
  const methods: { id: Method; label: string; hint: string; show: boolean; main: boolean }[] = [
    {
      id: 'roblox',
      label: 'Pick on Roblox',
      hint: 'Recommended. Sign in to Roblox and tick the games shipLua may read.',
      show: can('connection.create') || can('connection.read'),
      main: true,
    },
    {
      id: 'key',
      label: 'Open Cloud key',
      hint: 'Paste a read-only key from Creator Hub. It is checked as you paste.',
      show: can('connection.create'),
      main: true,
    },
    {
      id: 'studio',
      label: 'From Roblox Studio',
      hint: 'Open the place and press Connect in the shipLua plugin.',
      show: true,
      main: false,
    },
    {
      id: 'id',
      label: 'Universe ID',
      hint: 'When you already have the id from Creator Hub.',
      show: true,
      main: false,
    },
  ];
  const visible = methods.filter((item) => item.show);
  const current = visible.some((item) => item.id === method) ? method : (visible[0]?.id ?? 'id');
  const main = visible.filter((item) => item.main);
  const other = visible.filter((item) => !item.main);

  return (
    <div className="mt-5 space-y-4">
      <div
        role="radiogroup"
        aria-label="How to add this game"
        className="grid gap-2 sm:grid-cols-2"
      >
        {main.map((item) => (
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
      {other.length > 0 ? (
        <p className="text-xs text-fg-3">
          Other ways:{' '}
          {other.map((item, index) => (
            <span key={item.id}>
              {index > 0 ? ' · ' : null}
              <button
                type="button"
                title={item.hint}
                aria-pressed={current === item.id}
                onClick={() => setMethod(item.id)}
                className={cn(
                  'underline-offset-4 hover:text-fg hover:underline',
                  current === item.id ? 'text-fg underline' : 'text-fg-2',
                )}
              >
                {item.label}
              </button>
            </span>
          ))}
        </p>
      ) : null}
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
  const [key, setKey] = useState('');
  const local = key ? apiKeyPasteProblem(key) : null;
  const check = useMutation({
    mutationFn: (apiKey: string) =>
      apiFetch<CheckApiKeyResponse>(`/orgs/${org.id}/connections/api-keys/check`, {
        method: 'POST',
        body: { apiKey },
        csrfToken,
      }),
  });
  const { mutate: runCheck, reset: resetCheck } = check;
  // Check with Roblox as soon as the pasted text looks like a key; typing waits a moment.
  useEffect(() => {
    resetCheck();
    if (!key || apiKeyPasteProblem(key)) return;
    const timer = setTimeout(() => runCheck(key.trim()), 400);
    return () => clearTimeout(timer);
  }, [key, runCheck, resetCheck]);
  const add = useMutation({
    mutationFn: (body: { label: string; apiKey: string; projectId?: string }) =>
      apiFetch<{ connection: ConnectionDto }>(`/orgs/${org.id}/connections/api-keys`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: async ({ connection }) => {
      setAdded(connection.label);
      setKey('');
      await queryClient.invalidateQueries({ queryKey: keys.connections(org.id) });
    },
  });
  const error = add.error instanceof ApiError ? add.error.body : null;
  const fieldErrors = Object.fromEntries((error?.details ?? []).map((d) => [d.path, d.message]));
  const checkError =
    check.error instanceof ApiError
      ? (check.error.body.details?.find((d) => d.path === 'apiKey')?.message ??
        check.error.body.message)
      : check.error
        ? 'Could not check the key. Try again.'
        : null;
  const keyError = local ?? checkError ?? fieldErrors.apiKey;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdded(null);
    const form = new FormData(event.currentTarget);
    const projectId = formText(form, 'projectId');
    add.mutate({
      label: formText(form, 'label') || check.data?.name || 'Open Cloud key',
      apiKey: key.trim(),
      ...(projectId ? { projectId } : {}),
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="text-sm text-fg-2">
        The key only reads game data. It is encrypted before it is stored and never shown again.
        Leave every write permission off.
      </p>
      <Field label="API key" htmlFor="wizard-key" error={keyError ?? undefined}>
        <Input
          id="wizard-key"
          name="apiKey"
          type="password"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste a read-only key"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          aria-invalid={keyError ? true : undefined}
        />
      </Field>
      {check.isPending ? (
        <p role="status" className="flex items-center gap-1.5 text-xs text-fg-2">
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          Checking the key with Roblox…
        </p>
      ) : null}
      {check.data ? <KeyCheckResult result={check.data} /> : null}
      <Field label="Name" htmlFor="wizard-key-label" error={fieldErrors.label}>
        <Input
          id="wizard-key-label"
          name="label"
          maxLength={100}
          placeholder={check.data?.name || 'Studio key'}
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
      <Button type="submit" disabled={add.isPending || !check.isSuccess}>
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

const SCOPE_LABEL: Record<string, string> = {
  'universe.analytics:read': 'analytics',
  'developer-product:read': 'developer products',
  'game-pass:read': 'game passes',
  'universe.place.instance:read': 'place instances',
};

function KeyCheckResult({ result }: { result: CheckApiKeyResponse }) {
  return (
    <div role="status" className="space-y-1.5 rounded-md bg-bg-subtle p-3 text-xs hairline">
      <p className="flex items-center gap-1.5 text-ok">
        <CheckCircle2 className="size-3.5" aria-hidden />
        Roblox accepted “{result.name}”
        {result.expiresAt ? `, valid until ${new Date(result.expiresAt).toLocaleDateString()}` : ''}
        .
      </p>
      {result.universeIds.length > 0 ? (
        <p className="text-fg-2">
          Limited to {result.universeIds.length === 1 ? 'experience' : 'experiences'}{' '}
          <span className="font-mono">{result.universeIds.join(', ')}</span>.
        </p>
      ) : null}
      {result.missingScopes.length > 0 ? (
        <p className="flex items-start gap-1.5 text-warn">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            It can’t read{' '}
            {result.missingScopes.map((scope) => SCOPE_LABEL[scope] ?? scope).join(', ')}. You can
            add it now and add those read permissions on Creator Hub later.
          </span>
        </p>
      ) : null}
      {result.writeScopes.length > 0 ? (
        <p className="flex items-start gap-1.5 text-danger">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            This key can change your game (
            <span className="font-mono">{result.writeScopes.join(', ')}</span>). shipLua never uses
            that. Remove those permissions on Creator Hub, or make a read-only key.
          </span>
        </p>
      ) : null}
    </div>
  );
}
