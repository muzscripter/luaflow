'use client';

import type {
  ConnectionDto,
  ConnectionOptionsDto,
  ProjectDto,
  SignInMethods,
} from '@luaflow/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, Loader2, LogIn, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { ConnectionStatus, methodLabel } from '@/components/app/connections';
import { ConnectPaths } from '@/components/app/connect-paths';
import { FormError } from '@/components/app/form-error';
import { AddableExperiences } from '@/components/app/addable-experiences';
import { AnalyticsAccessList } from '@/components/insights/access';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge, EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { formText } from '@/lib/form';
import { timeAgo } from '@/lib/format';
import { keys, useConnections, useProjects } from '@/lib/queries';

const CONNECTION_ERRORS: Record<string, string> = {
  access_denied: 'You cancelled on Roblox, so nothing was connected.',
  invalid_state:
    'That Roblox sign-in link expired or was already used. Start again from this page.',
  invalid_identity: 'Roblox’s identity check did not match, so the connection was not saved.',
  exchange_failed: 'Roblox did not accept the request. Try again in a minute.',
};

export default function IntegrationsPage() {
  const { href } = useOrg();
  return (
    <>
      <PageHeader
        title="Integrations"
        actions={
          <Button asChild variant="secondary" size="sm">
            <Link href={href('/integrations/credentials')}>
              <KeyRound aria-hidden />
              Credentials and services
            </Link>
          </Button>
        }
        description="Give ShipLua read-only access to your games’ Roblox data. Accounts and keys here only read game data. Signing in is separate: each ShipLua account has one Roblox account for that, set in Account settings. ShipLua never asks for your Roblox password or cookie."
      />
      <PageBody className="space-y-6">
        <Suspense>
          <ReturnBanner />
        </Suspense>
        <Connections />
      </PageBody>
    </>
  );
}

/** The result of a round trip through Roblox, read once from the URL and then cleared. */
function ReturnBanner() {
  const params = useSearchParams();
  const router = useRouter();
  const { href } = useOrg();
  const connected = params.get('connected');
  const failed = params.get('connection_error');
  if (!connected && !failed) {
    return null;
  }
  const dismiss = (
    <Button size="sm" variant="ghost" onClick={() => router.replace(href('/integrations'))}>
      Dismiss
    </Button>
  );
  return connected ? (
    <div role="status" className="flex items-center gap-3 rounded-lg bg-ok/[0.06] p-4 hairline">
      <CheckCircle2 className="size-4 shrink-0 text-ok" aria-hidden />
      <p className="flex-1 text-sm text-fg">
        Roblox is connected. Experiences you picked on Roblox are linked; any that aren’t in ShipLua
        yet are ready to add below.
      </p>
      {dismiss}
    </div>
  ) : (
    <ErrorState title="Roblox was not connected" action={dismiss}>
      {CONNECTION_ERRORS[failed ?? ''] ?? 'Something went wrong while connecting. Try again.'}
    </ErrorState>
  );
}

function Connections() {
  const { org, can } = useOrg();
  const connections = useConnections(org.id);
  const projects = useProjects(org.id);
  return (
    <QueryState query={connections} permission="view connections" loading={<LoadingState />}>
      {({ items, options }) => {
        const live = items.filter((c) => c.status !== 'REVOKED');
        const usable = live.filter((c) => c.status === 'ACTIVE' || c.status === 'DEGRADED');
        const connect =
          can('connection.create') && options.secretsAvailable ? (
            <div id="connect-cloud" className="scroll-mt-20">
              <ConnectPanel options={options} projects={projects.data ?? []} connected={usable} />
            </div>
          ) : null;
        return (
          <>
            <ConnectPaths
              connections={live}
              projects={projects.data ?? []}
              onPickCloud={() =>
                document
                  .getElementById(connect ? 'connect-cloud' : 'connections')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            />
            <ServerNotice options={options} />
            {/* Nothing connected yet: how to connect comes first. Otherwise what is connected does. */}
            {usable.length === 0 ? connect : null}
            <AddableExperiences />
            <Panel
              title="Connections"
              bodyClassName="p-0"
              className="scroll-mt-20"
              id="connections"
            >
              {live.length === 0 ? (
                <EmptyState title="No Roblox connections yet" className="m-4">
                  {can('connection.create')
                    ? 'Connect a Roblox account or add an Open Cloud API key above.'
                    : 'An owner or admin can connect Roblox for this workspace.'}
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {live.map((connection) => (
                    <ConnectionRow
                      key={connection.id}
                      connection={connection}
                      projects={projects.data ?? []}
                    />
                  ))}
                </ul>
              )}
            </Panel>
            {usable.length > 0 ? connect : null}
            <AnalyticsAccessList />
          </>
        );
      }}
    </QueryState>
  );
}

function ServerNotice({ options }: { options: ConnectionOptionsDto }) {
  if (!options.secretsAvailable) {
    return (
      <ErrorState title="Connecting is turned off on this server">
        No key service is configured, so ShipLua cannot store Roblox tokens safely. Existing
        connections are shown below; new ones can be added once the server has a key service.
      </ErrorState>
    );
  }
  if (options.mock) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-lg bg-surface p-4 hairline sm:flex-row">
        <DemoDataBadge label="Demo mode" />
        <p className="text-sm text-fg-2">
          This server has no Roblox app configured, so connections use a stand-in that returns
          labelled demo data. Nothing here reflects a real Roblox account.
        </p>
      </div>
    );
  }
  return null;
}

function ConnectPanel({
  options,
  projects,
  connected,
}: {
  options: ConnectionOptionsDto;
  projects: ProjectDto[];
  connected: ConnectionDto[];
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {options.oauth ? <OAuthCard projects={projects} connected={connected} /> : null}
      {options.apiKey ? <ApiKeyCard projects={projects} /> : null}
    </div>
  );
}

function ProjectSelect({ id, projects }: { id: string; projects: ProjectDto[] }) {
  return (
    <select
      id={id}
      name="projectId"
      defaultValue={projects.length === 1 ? projects[0]?.id : ''}
      className="h-9 w-full rounded-md bg-bg-subtle px-2 text-sm text-fg hairline"
    >
      <option value="">The ones I pick on Roblox</option>
      {projects
        .filter((p) => p.status !== 'ARCHIVED')
        .map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
    </select>
  );
}

function OAuthCard({
  projects,
  connected,
}: {
  projects: ProjectDto[];
  connected: ConnectionDto[];
}) {
  const { org, csrfToken, href } = useOrg();
  const start = useMutation({
    mutationFn: (projectId: string) =>
      apiFetch<{ authorizationUrl: string }>(`/orgs/${org.id}/connections/roblox/oauth/start`, {
        method: 'POST',
        body: { returnTo: href('/integrations'), ...(projectId ? { projectId } : {}) },
        csrfToken,
      }),
    onSuccess: ({ authorizationUrl }) => {
      window.location.assign(authorizationUrl);
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    start.mutate(formText(new FormData(event.currentTarget), 'projectId'));
  }

  const accounts = connected
    .filter((c) => c.method === 'ROBLOX_OAUTH')
    .map((c) => (c.robloxOwner?.name ? `@${c.robloxOwner.name}` : c.label));
  return (
    <Panel
      title={accounts.length ? 'Pick more experiences or add an account' : 'Roblox account'}
      description={
        accounts.length
          ? `${accounts.join(', ')} ${accounts.length === 1 ? 'is' : 'are'} already connected.`
          : 'Recommended. Pick your experiences on Roblox.'
      }
    >
      <form onSubmit={onSubmit} className="space-y-3">
        <p className="text-sm text-fg-2">
          {accounts.length
            ? 'Go through Roblox again with the same account to change which experiences ShipLua may read, or connect another account or group owner for data only. That never changes how you sign in.'
            : 'You’ll go to roblox.com, pick which experiences ShipLua may read, and come straight back. You can remove access from Roblox or here at any time.'}
        </p>
        <p className="text-xs text-fg-3">
          Roblox asks you to allow read access for the experiences you pick:{' '}
          <span className="font-mono">universe.analytics:read</span>,{' '}
          <span className="font-mono">developer-product:read</span> and{' '}
          <span className="font-mono">game-pass:read</span>.
        </p>
        <Field label="Link to experience" htmlFor="oauth-project">
          <ProjectSelect id="oauth-project" projects={projects} />
        </Field>
        <FormError message={start.error instanceof ApiError ? start.error.body.message : null} />
        <Button type="submit" variant="primary" disabled={start.isPending || start.isSuccess}>
          {start.isPending || start.isSuccess ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <LogIn aria-hidden />
          )}
          {accounts.length ? 'Go to Roblox' : 'Connect with Roblox'}
        </Button>
      </form>
    </Panel>
  );
}

function ApiKeyCard({ projects }: { projects: ProjectDto[] }) {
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
    // The key leaves the page as soon as it is sent.
    event.currentTarget.reset();
  }

  return (
    <Panel title="Open Cloud API key" description="For teams that manage keys on the Creator Hub.">
      <form onSubmit={onSubmit} className="space-y-3">
        <Field label="Name" htmlFor="key-label" error={fieldErrors.label}>
          <Input id="key-label" name="label" required maxLength={100} placeholder="Studio key" />
        </Field>
        <Field label="API key" htmlFor="key-value" error={fieldErrors.apiKey}>
          <Input
            id="key-value"
            name="apiKey"
            type="password"
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste a read-only key"
          />
        </Field>
        <Field label="Link to experience" htmlFor="key-project">
          <ProjectSelect id="key-project" projects={projects} />
        </Field>
        <details className="rounded-md bg-bg-subtle px-3 py-2 text-xs text-fg-2 hairline">
          <summary className="cursor-pointer text-fg">How to make the key</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4">
            <li>
              On the Creator Hub, open{' '}
              <a
                href="https://create.roblox.com/dashboard/credentials"
                target="_blank"
                rel="noopener noreferrer"
                className="text-fg underline underline-offset-4"
              >
                Open Cloud, API keys
              </a>{' '}
              and create a key. Make it as yourself, or as the group that owns the game.
            </li>
            <li>
              For a group game, switch the Creator Hub to the group first. If the group has no API
              keys page for you, ask the group owner to let your role manage API keys, or to make
              the key and send it to you.
            </li>
            <li>
              Add the experiences ShipLua should read, and give each only these read permissions:
              <ul className="mt-1 space-y-0.5 font-mono text-2xs text-fg-3">
                <li>universe.analytics:read (players, retention, revenue)</li>
                <li>developer-product:read</li>
                <li>game-pass:read</li>
              </ul>
            </li>
            <li>Leave every write permission off. ShipLua never needs one.</li>
            <li>
              Copy the key and paste it here. Roblox turns a key off after 60 days without use;
              ShipLua uses it daily, so that only happens if you disconnect it.
            </li>
          </ol>
          <p className="mt-2 text-fg-3">
            Creator Hub labels can differ slightly from the permission names above.
          </p>
        </details>
        <p className="text-xs text-fg-3">
          The key is encrypted before it is stored and never shown again.
        </p>
        <FormError
          message={error && Object.keys(fieldErrors).length === 0 ? error.message : null}
        />
        {added ? (
          <p role="status" className="text-xs text-ok">
            {added} added. ShipLua is checking what it can read.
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
    </Panel>
  );
}

function ConnectionRow({
  connection,
  projects,
}: {
  connection: ConnectionDto;
  projects: ProjectDto[];
}) {
  const { org, csrfToken, can, href } = useOrg();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['orgs', org.id] });
  const check = useMutation({
    mutationFn: () =>
      apiFetch(`/orgs/${org.id}/connections/${connection.id}/discover`, {
        method: 'POST',
        csrfToken,
      }),
    // Discovery runs in the background; look again once it has had a moment.
    onSuccess: () => setTimeout(() => void refresh(), 2500),
  });
  const link = useMutation({
    mutationFn: ({ projectId, linked }: { projectId: string; linked: boolean }) =>
      apiFetch(`/orgs/${org.id}/connections/${connection.id}/projects/${projectId}`, {
        method: linked ? 'DELETE' : 'POST',
        csrfToken,
      }),
    onSettled: refresh,
  });
  const revoke = useMutation({
    mutationFn: () =>
      apiFetch(`/orgs/${org.id}/connections/${connection.id}`, { method: 'DELETE', csrfToken }),
    onSettled: refresh,
  });
  // Going through Roblox again with the same account updates this connection in place.
  const reconnect = useMutation({
    mutationFn: () =>
      apiFetch<{ authorizationUrl: string }>(`/orgs/${org.id}/connections/roblox/oauth/start`, {
        method: 'POST',
        body: { returnTo: href('/integrations') },
        csrfToken,
      }),
    onSuccess: ({ authorizationUrl }) => window.location.assign(authorizationUrl),
  });
  const needsReconnect =
    connection.method === 'ROBLOX_OAUTH' &&
    (connection.status === 'EXPIRED' || connection.status === 'DEGRADED') &&
    can('connection.create');
  const methods = useQuery({
    queryKey: keys.signInMethods,
    queryFn: () => apiFetch<SignInMethods>('/auth/methods'),
  });
  // The same Roblox account this member signs in with, granting data access as well.
  const isYourSignIn =
    connection.robloxOwner !== null &&
    (methods.data?.identities ?? []).some(
      (i) => i.provider === 'roblox' && i.subject === connection.robloxOwner?.userId,
    );
  const error = check.error ?? link.error ?? revoke.error ?? reconnect.error;
  const linked = projects.filter((p) => connection.projectIds.includes(p.id));
  const unlinked = projects.filter(
    (p) => !connection.projectIds.includes(p.id) && p.status !== 'ARCHIVED',
  );

  return (
    <li className="space-y-3 px-4 py-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm text-fg">
            <span className="truncate">{connection.label}</span>
            {connection.isMock ? <DemoDataBadge label="Demo data" /> : null}
            {isYourSignIn ? <Tag>Your sign-in account</Tag> : null}
          </p>
          <p className="mt-0.5 text-xs text-fg-3">
            {methodLabel(connection.method)}
            {connection.robloxOwner
              ? ` · ${connection.robloxOwner.name ?? `user ${connection.robloxOwner.userId}`}`
              : ''}
            {' · '}
            {connection.lastVerifiedAt
              ? `checked ${timeAgo(connection.lastVerifiedAt)}`
              : 'not checked yet'}
          </p>
          {connection.lastError ? (
            <p className="mt-1 text-xs text-warn">{connection.lastError}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <ConnectionStatus status={connection.status} />
          {needsReconnect ? (
            <Button
              variant="primary"
              size="sm"
              disabled={reconnect.isPending || reconnect.isSuccess}
              onClick={() => reconnect.mutate()}
            >
              {reconnect.isPending || reconnect.isSuccess ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <LogIn aria-hidden />
              )}
              Reconnect
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            disabled={check.isPending}
            onClick={() => check.mutate()}
          >
            <RefreshCw className={check.isPending ? 'animate-spin' : undefined} aria-hidden />
            Check again
          </Button>
          {can('connection.revoke') ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={revoke.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    `Disconnect ${connection.label}? ShipLua deletes its stored tokens and stops reading from Roblox through it.`,
                  )
                ) {
                  revoke.mutate();
                }
              }}
            >
              Disconnect
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-2xs text-fg-3">Experiences</span>
        {linked.length === 0 ? <span className="text-xs text-fg-3">None linked</span> : null}
        {linked.map((project) => (
          <span
            key={project.id}
            className="inline-flex h-6 items-center gap-1 rounded-sm bg-surface-3 pl-2 text-xs text-fg-2 hairline"
          >
            <Link href={href(`/experiences/${project.id}/integration`)} className="hover:text-fg">
              {project.name}
            </Link>
            {can('connection.revoke') ? (
              <button
                type="button"
                aria-label={`Unlink ${project.name}`}
                disabled={link.isPending}
                onClick={() => link.mutate({ projectId: project.id, linked: true })}
                className="px-1.5 text-fg-3 hover:text-fg"
              >
                ×
              </button>
            ) : (
              <span className="pr-2" />
            )}
          </span>
        ))}
        {can('connection.create') && unlinked.length > 0 ? (
          <select
            aria-label={`Link ${connection.label} to an experience`}
            value=""
            disabled={link.isPending}
            onChange={(event) => {
              if (event.target.value) {
                link.mutate({ projectId: event.target.value, linked: false });
              }
            }}
            className="h-6 rounded-sm bg-bg-subtle px-1.5 text-xs text-fg-2 hairline"
          >
            <option value="">Link experience…</option>
            {unlinked.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error instanceof ApiError ? error.body.message : 'Something went wrong.'}
        </p>
      ) : null}
    </li>
  );
}
