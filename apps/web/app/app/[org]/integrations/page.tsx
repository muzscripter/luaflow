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
import { Suspense } from 'react';
import { AddGameButton } from '@/components/app/add-game-wizard';
import { ConnectionStatus, methodLabel } from '@/components/app/connections';
import { AddableExperiences } from '@/components/app/addable-experiences';
import { AnalyticsAccessList } from '@/components/insights/access';
import { useOrg } from '@/components/app/org-context';
import { LearnMore } from '@/components/dash/hint';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge, EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { keys, useConnections, useProjects } from '@/lib/queries';
import { useConfirm } from '@/components/ui/confirm-dialog';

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
        help={{
          title: 'Integrations',
          body: 'Signing in with Roblox proves who you are. A connection here is separate: it is permission to read a game. shipLua never asks for a password or cookie.',
          href: '/docs/connect-roblox',
        }}
        actions={
          <>
            <AddGameButton size="sm" />
            <Button asChild variant="secondary" size="sm">
              <Link href={href('/integrations/credentials')}>
                <KeyRound aria-hidden />
                Credentials and services
              </Link>
            </Button>
          </>
        }
        description={
          <>
            Read-only access to your games. Signing in with Roblox does not grant this.{' '}
            <LearnMore href="/docs/integrations" />
          </>
        }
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
        Roblox is connected. Experiences you picked on Roblox are linked; any that aren’t in shipLua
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
        return (
          <>
            <ServerNotice options={options} />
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
                    ? 'Use Add a game to connect Roblox, open Studio, or paste a read-only key.'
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
        No key service is configured, so shipLua cannot store Roblox tokens safely. Existing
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

function ConnectionRow({
  connection,
  projects,
}: {
  connection: ConnectionDto;
  projects: ProjectDto[];
}) {
  const confirm = useConfirm();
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
                void confirm({
                  title: `Disconnect ${connection.label}?`,
                  description:
                    'shipLua deletes its stored tokens and stops reading from Roblox through it.',
                  confirmLabel: 'Disconnect',
                  tone: 'danger',
                }).then((ok) => {
                  if (ok) revoke.mutate();
                });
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
          <Select
            aria-label={`Link ${connection.label} to an experience`}
            value=""
            disabled={link.isPending}
            onChange={(event) => {
              if (event.target.value) {
                link.mutate({ projectId: event.target.value, linked: false });
              }
            }}
            className="w-fit [&_.field-select]:h-6 [&_.field-select]:w-auto [&_.field-select]:rounded-sm [&_.field-select]:px-1.5 [&_.field-select]:text-xs [&_.field-select]:text-fg-2"
          >
            <option value="">Link experience…</option>
            {unlinked.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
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
