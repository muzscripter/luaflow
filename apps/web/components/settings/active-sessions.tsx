'use client';

import type {
  AgentTokenListDto,
  RevokeOtherSessionsResult,
  StudioTokenDto,
} from '@luaflow/contracts';
import { useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { Bot, Monitor, MonitorSmartphone, Terminal, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { Panel, Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';
import {
  DEVICE_GROUPS,
  deviceRows,
  emptyCopy,
  tokenGroupStatus,
  type GroupStatus,
  type DeviceKind,
  type DeviceRow,
  type StudioCredentials,
} from '@/lib/devices';
import { timeAgo } from '@/lib/format';
import { keys, useOrgs, useSessions } from '@/lib/queries';

// Same keys and shapes as Settings › AI tools and Settings › Studio, so the lists stay in step.
const agentTokensKey = (orgId: string) => ['orgs', orgId, 'agent-tokens'] as const;
const studioTokensKey = (orgId: string) => ['orgs', orgId, 'studio'] as const;
// Own tokens only, so it is its own entry under the studio key (revokes invalidate both).
const myStudioTokensKey = (orgId: string) => [...studioTokensKey(orgId), 'mine'] as const;
const SHOWN = 5;

const ICONS: Record<DeviceKind, LucideIcon> = {
  browser: Monitor,
  cli: Terminal,
  plugin: MonitorSmartphone,
  mcp: Bot,
};

const REVOKE: Record<DeviceKind, { button: string; title: string; description: string }> = {
  browser: {
    button: 'Sign out',
    title: 'Sign out this browser?',
    description: 'It has to sign in again to use shipLua.',
  },
  cli: {
    button: 'Sign out',
    title: 'Sign out the shipLua CLI here?',
    description: 'That computer has to run shiplua login again.',
  },
  plugin: {
    button: 'Disconnect',
    title: 'Disconnect this Roblox Studio?',
    description: 'The plugin stops working until you sign it in again.',
  },
  mcp: {
    button: 'Revoke',
    title: 'Revoke this AI tool token?',
    description: 'The tool using it stops working at once. Remove shipLua from that tool too.',
  },
};

/**
 * Settings › Security: everything signed in as you, in one list. Browsers come from your account;
 * CLI, Studio plugin and AI tool tokens are read from each of your studios. Only your own.
 */
export function ActiveSessions() {
  const { csrfToken } = useOrg();
  const confirm = useConfirm();
  const toast = useToast();
  const queryClient = useQueryClient();
  const sessions = useSessions();
  const orgs = useOrgs();
  const studios = (orgs.data ?? []).map(({ org }) => ({ id: org.id, name: org.name }));
  const agentTokens = useQueries({
    queries: studios.map((org) => ({
      queryKey: agentTokensKey(org.id),
      queryFn: () => apiFetch<AgentTokenListDto>(`/orgs/${org.id}/agent-tokens`),
      retry: false,
    })),
  });
  const studioTokens = useQueries({
    queries: studios.map((org) => ({
      queryKey: myStudioTokensKey(org.id),
      // Own tokens only, filtered by the server before its cap.
      queryFn: async () =>
        (await apiFetch<{ items: StudioTokenDto[] }>(`/orgs/${org.id}/studio/tokens?mine=1`)).items,
      retry: false,
    })),
  });
  const loaded: StudioCredentials[] = [];
  const missing: string[] = [];
  studios.forEach((org, index) => {
    const tokens = agentTokens[index];
    const plugins = studioTokens[index];
    if (tokens?.data && plugins?.data) {
      loaded.push({ org, agentTokens: tokens.data.items, studioTokens: plugins.data });
    } else if (tokens?.fetchStatus !== 'fetching' && plugins?.fetchStatus !== 'fetching') {
      // An error, or a studio held back until two-step sign-in is on.
      missing.push(org.name);
    }
  });
  const tokenStatus = tokenGroupStatus({
    orgsPending: orgs.isPending,
    orgsFailed: orgs.isError,
    loading: [...agentTokens, ...studioTokens].some((q) => q.fetchStatus === 'fetching'),
  });

  const refreshAgentTokens = () =>
    queryClient.invalidateQueries({
      predicate: (query) => query.queryKey[0] === 'orgs' && query.queryKey[2] === 'agent-tokens',
    });

  const revoke = useMutation({
    mutationFn: (row: DeviceRow) =>
      apiFetch(
        row.kind === 'browser'
          ? `/auth/sessions/${row.id}`
          : row.kind === 'plugin'
            ? `/orgs/${row.org!.id}/studio/tokens/${row.id}`
            : `/orgs/${row.org!.id}/agent-tokens/${row.id}`,
        { method: 'DELETE', csrfToken },
      ),
    onSuccess: (_, row) =>
      toast.success(row.kind === 'mcp' ? `Revoked ${row.name}` : `Signed out ${row.name}`),
    onError: (error) => toast.fromError(error, 'That could not be signed out'),
    onSettled: (_, __, row) =>
      queryClient.invalidateQueries({
        queryKey:
          row.kind === 'browser'
            ? keys.sessions
            : row.kind === 'plugin'
              ? studioTokensKey(row.org!.id)
              : agentTokensKey(row.org!.id),
      }),
  });

  const others = useMutation({
    mutationFn: () =>
      apiFetch<RevokeOtherSessionsResult>('/auth/sessions/revoke-others', {
        method: 'POST',
        csrfToken,
      }),
    onSuccess: (result) =>
      toast.success(
        result.sessions + result.cliTokens === 0
          ? 'Nothing else was signed in'
          : 'Signed out everywhere else',
        signedOutSummary(result),
      ),
    onError: (error) => toast.fromError(error, 'That did not work'),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.sessions }),
        refreshAgentTokens(),
      ]),
  });

  function onRevoke(row: DeviceRow) {
    const copy = REVOKE[row.kind];
    void confirm({
      title: copy.title,
      description: `${row.name}${row.org ? ` in ${row.org.name}` : ''}. ${copy.description}`,
      confirmLabel: copy.button,
      tone: 'danger',
    }).then((ok) => {
      if (ok) revoke.mutate(row);
    });
  }

  function onSignOutOthers() {
    void confirm({
      title: 'Sign out everywhere else?',
      description:
        'Signs out your other browsers and the shipLua CLI on every computer. This browser stays signed in. Studio plugins and AI tool tokens keep working; revoke those one by one.',
      confirmLabel: 'Sign out everywhere else',
      tone: 'danger',
    }).then((ok) => {
      if (ok) others.mutate();
    });
  }

  return (
    <section id="devices" className="scroll-mt-16">
      {/* Old links to #sessions land here too. */}
      <span id="sessions" className="block scroll-mt-16" aria-hidden />
      <Panel
        title="Active sessions and devices"
        description="Everything signed in as you. Sign out anything you don’t recognise."
        bodyClassName="p-0"
      >
        <QueryState query={sessions} loading={<LoadingState />}>
          {(items) => {
            const groups = deviceRows(items, loaded);
            return (
              <div className="divide-y divide-line">
                {DEVICE_GROUPS.map((group) => (
                  <DeviceGroup
                    key={group.kind}
                    title={group.title}
                    empty={emptyCopy(group.empty, missing.length)}
                    status={group.kind === 'browser' ? 'ready' : tokenStatus}
                    onRetry={() => void orgs.refetch()}
                    rows={groups[group.kind]}
                    pendingId={revoke.isPending ? revoke.variables?.id : undefined}
                    onRevoke={onRevoke}
                  />
                ))}
                {missing.length > 0 ? (
                  <p className="px-4 py-3 text-xs text-fg-3">
                    Couldn’t read tokens from {missing.join(', ')}. Open that studio’s settings to
                    check them.
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <p className="min-w-0 flex-1 text-xs text-fg-3">
                    Other browsers and the shipLua CLI. This browser stays signed in.
                  </p>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={others.isPending}
                    onClick={onSignOutOthers}
                  >
                    Sign out everywhere else
                  </Button>
                </div>
              </div>
            );
          }}
        </QueryState>
      </Panel>
    </section>
  );
}

function signedOutSummary(result: RevokeOtherSessionsResult): string | undefined {
  const parts = [
    result.sessions > 0
      ? `${result.sessions} ${result.sessions === 1 ? 'browser' : 'browsers'}`
      : '',
    result.cliTokens > 0
      ? `${result.cliTokens} CLI ${result.cliTokens === 1 ? 'sign-in' : 'sign-ins'}`
      : '',
  ].filter(Boolean);
  return parts.length > 0 ? `${parts.join(' and ')}.` : undefined;
}

function DeviceGroup({
  title,
  empty,
  status,
  onRetry,
  rows,
  pendingId,
  onRevoke,
}: {
  title: string;
  empty: string;
  status: GroupStatus;
  onRetry: () => void;
  rows: DeviceRow[];
  pendingId: string | undefined;
  onRevoke: (row: DeviceRow) => void;
}) {
  const [all, setAll] = useState(false);
  return (
    <div>
      <h3 className="flex items-center gap-2 px-4 pt-3 pb-1 text-xs font-medium text-fg-2">
        {title}
        {rows.length > 0 ? (
          <span className="font-mono text-2xs text-fg-4">{rows.length}</span>
        ) : null}
      </h3>
      {status === 'error' ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 px-4 pb-3">
          <p className="text-xs text-fg-3">Couldn’t load your studios, so this wasn’t checked.</p>
          <Button variant="ghost" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 pb-3 text-xs text-fg-3">{status === 'loading' ? 'Loading…' : empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {(all ? rows : rows.slice(0, SHOWN)).map((row) => (
            <DeviceItem
              key={row.id}
              row={row}
              pending={pendingId === row.id}
              onRevoke={() => onRevoke(row)}
            />
          ))}
        </ul>
      )}
      {rows.length > SHOWN ? (
        <div className="px-4 pb-2">
          <Button variant="ghost" size="sm" onClick={() => setAll((v) => !v)}>
            {all ? 'Show fewer' : `Show all (${rows.length})`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function DeviceItem({
  row,
  pending,
  onRevoke,
}: {
  row: DeviceRow;
  pending: boolean;
  onRevoke: () => void;
}) {
  const Icon = ICONS[row.kind];
  const meta = [
    row.org?.name,
    row.detail ?? (row.kind === 'browser' ? 'Unknown address' : null),
    row.lastActiveAt ? `active ${timeAgo(row.lastActiveAt)}` : 'not used yet',
    `${row.kind === 'browser' ? 'signed in' : 'created'} ${timeAgo(row.createdAt)}`,
  ].filter(Boolean);
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Icon className="size-4 shrink-0 text-fg-3" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2 text-sm text-fg">
          <span className="truncate">{row.name}</span>
          {row.current ? <Tag className="shrink-0">This device</Tag> : null}
        </p>
        <p className="text-xs break-words text-fg-3">{meta.join(' · ')}</p>
      </div>
      {!row.current ? (
        <Button
          variant="ghost"
          size="sm"
          loading={pending}
          onClick={onRevoke}
          aria-label={`${REVOKE[row.kind].button} ${row.name}`}
        >
          {REVOKE[row.kind].button}
        </Button>
      ) : null}
    </li>
  );
}
