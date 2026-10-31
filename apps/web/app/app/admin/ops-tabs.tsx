'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormError } from '@/components/app/form-error';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { Panel, StatusDot, Tag } from '@/components/ui/misc';
import { errorMessage, useToast } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';

/*
 * Admin tabs for running the beta: the waitlist, one person's account, Roblox connections
 * across studios, and the platform audit log. The API re-checks admin access on every call.
 */

type AccessRequestRow = {
  id: string;
  email: string;
  name: string;
  note: string | null;
  status: 'PENDING' | 'APPROVED' | 'DECLINED';
  decidedAt: string | null;
  createdAt: string;
};
type ConnectionRow = {
  id: string;
  studioId: string;
  studio: string;
  studioName: string;
  method: string;
  status: string;
  label: string;
  isMock: boolean;
  robloxAccount: string | null;
  createdAt: string;
  lastVerifiedAt: string | null;
  lastError: string | null;
};
type UserDetail = {
  id: string;
  email: string;
  displayName: string;
  status: string;
  emailVerified: boolean;
  isAdmin: boolean;
  createdAt: string;
  activeSessions: number;
  joinedWith: string | null;
  signIn: { provider: string; label: string | null; lastUsedAt: string | null }[];
  studios: { id: string; slug: string; name: string; role: string }[];
  connections: ConnectionRow[];
};
type Integrations = {
  counts: { status: string; method: string; count: number }[];
  attention: ConnectionRow[];
  active: ConnectionRow[];
};
type AuditRow = {
  id: string;
  at: string;
  action: string;
  outcome: string;
  actorType: string;
  actor: string | null;
  studio: string | null;
  targetType: string | null;
  targetId: string | null;
  details: Record<string, string>;
};

const STATUS_TONE: Record<string, 'ok' | 'warn' | 'danger' | 'idle'> = {
  ACTIVE: 'ok',
  DEGRADED: 'warn',
  EXPIRED: 'danger',
  ERROR: 'danger',
  REVOKED: 'idle',
};

export function WaitlistTab({ csrfToken }: { csrfToken: string }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const requests = useQuery({
    queryKey: ['admin', 'access-requests'],
    queryFn: async () =>
      (await apiFetch<{ items: AccessRequestRow[] }>('/admin/access/requests')).items,
  });
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) =>
      apiFetch<{ approved: boolean; emailed: boolean }>(`/admin/access/requests/${id}/decision`, {
        method: 'POST',
        body: { approve, expiresInDays: 14 },
        csrfToken,
      }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'access-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'access'] });
      if (result.approved && !result.emailed) {
        toast.warning(
          'Approved, but the invite email didn’t send',
          'Email isn’t set up. Find the invite under Sign-up access and share it by hand.',
        );
      } else if (result.approved) {
        toast.success('Invite sent', 'It only works for that email, once, for 14 days.');
      }
    },
    onError: (error) => toast.error('Couldn’t save the decision', errorMessage(error)),
  });
  const items = requests.data ?? [];
  const pending = items.filter((row) => row.status === 'PENDING');
  const answered = items.filter((row) => row.status !== 'PENDING');

  return (
    <div className="space-y-6">
      <Panel
        title={`Waiting (${pending.length})`}
        description="People who asked for access from the sign-up page. Approving emails them an invite bound to their address."
        bodyClassName="p-0"
      >
        {pending.length === 0 ? (
          <p className="px-4 py-3 text-sm text-fg-3">Nobody is waiting.</p>
        ) : (
          <ul>
            {pending.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-start justify-between gap-3 border-t border-line px-4 py-3 first:border-t-0"
              >
                <div className="min-w-0">
                  <p className="text-sm">
                    {row.name} <span className="text-fg-3">{row.email}</span>
                  </p>
                  {row.note ? <p className="mt-0.5 text-xs text-fg-2">{row.note}</p> : null}
                  <p className="mt-1 text-2xs text-fg-3">asked {timeAgo(row.createdAt)}</p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: row.id, approve: true })}
                  >
                    Approve and invite
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: row.id, approve: false })}
                  >
                    Decline
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {answered.length > 0 ? (
        <Panel title="Answered" bodyClassName="p-0">
          <ul>
            {answered.map((row) => (
              <li key={row.id} className="border-t border-line px-4 py-2 text-sm first:border-t-0">
                {row.name} <span className="text-fg-3">{row.email}</span>
                <Tag className="ml-2">{row.status.toLowerCase()}</Tag>
                {row.decidedAt ? (
                  <span className="ml-2 text-2xs text-fg-3">{formatDateTime(row.decidedAt)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}

/** One person: studios, sign-in methods and their Roblox connections, with disconnect. */
export function UserPanel({ id, csrfToken }: { id: string; csrfToken: string }) {
  const user = useQuery({
    queryKey: ['admin', 'user', id],
    queryFn: async () => (await apiFetch<{ user: UserDetail }>(`/admin/users/${id}`)).user,
  });
  if (user.isPending) return <p className="text-sm text-fg-3">Loading…</p>;
  if (user.isError) return <FormError message={errorMessage(user.error)} />;
  const u = user.data;
  return (
    <Panel
      title={u.displayName}
      description={`${u.email} · ${u.status.toLowerCase()} · ${u.emailVerified ? 'verified' : 'unverified'} · ${u.activeSessions} active session${u.activeSessions === 1 ? '' : 's'} · joined ${formatDateTime(u.createdAt)}${u.joinedWith ? ` with ${u.joinedWith}` : ''}`}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="text-xs font-medium text-fg-3">Studios</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {u.studios.length === 0 ? <li className="text-fg-3">None</li> : null}
            {u.studios.map((studio) => (
              <li key={studio.id}>
                {studio.name} <span className="text-fg-3">/{studio.slug}</span>
                <Tag className="ml-2">{studio.role.toLowerCase().replace('_', ' ')}</Tag>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-xs font-medium text-fg-3">Signs in with</h3>
          <ul className="mt-1 space-y-1 text-sm">
            <li>Email and password</li>
            {u.signIn.map((identity) => (
              <li key={identity.provider}>
                {identity.provider.toLowerCase()}
                {identity.label ? <span className="text-fg-3"> · {identity.label}</span> : null}
                {identity.lastUsedAt ? (
                  <span className="text-2xs text-fg-3"> · used {timeAgo(identity.lastUsedAt)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <h3 className="mt-5 text-xs font-medium text-fg-3">Roblox connections they created</h3>
      {u.connections.length === 0 ? (
        <p className="mt-1 text-sm text-fg-3">None.</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {u.connections.map((connection) => (
            <ConnectionItem key={connection.id} connection={connection} csrfToken={csrfToken} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ConnectionItem({
  connection,
  csrfToken,
}: {
  connection: ConnectionRow;
  csrfToken: string;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const revoke = useMutation({
    mutationFn: (body: { reason: string; confirmSlug: string }) =>
      apiFetch<{ remoteRevoked: boolean; secretsDestroyed: number }>(
        `/admin/studios/${connection.studioId}/connections/${connection.id}/revoke`,
        { method: 'POST', body, csrfToken },
      ),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      toast.success(
        'Disconnected',
        result.remoteRevoked
          ? `${result.secretsDestroyed} stored secrets destroyed and the grant revoked at Roblox.`
          : `${result.secretsDestroyed} stored secrets destroyed. Roblox didn’t confirm the revoke: the person should remove ShipLua on roblox.com under Settings › Security › Authorized apps.`,
      );
    },
    onError: (error) => toast.error('Couldn’t disconnect', errorMessage(error)),
  });
  function onRevoke() {
    const reason = window.prompt(
      `Disconnect "${connection.label}" from ${connection.studioName}? Every stored token is destroyed and the studio loses its Roblox data until someone reconnects. Reason:`,
    );
    if (!reason) return;
    const confirmSlug = window.prompt(`Type the studio’s URL name to confirm: ${connection.studio}`);
    if (!confirmSlug) return;
    revoke.mutate({ reason, confirmSlug });
  }
  const live = connection.status !== 'REVOKED';
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <div className="min-w-0">
        <p className="inline-flex items-center gap-1.5">
          <StatusDot tone={STATUS_TONE[connection.status] ?? 'idle'} />
          {connection.label}
          <span className="text-fg-3">
            · {connection.method === 'ROBLOX_OAUTH' ? 'Roblox sign-in' : 'Open Cloud key'} ·{' '}
            {connection.studioName}
          </span>
          {connection.isMock ? <Tag>demo</Tag> : null}
        </p>
        <p className="text-2xs text-fg-3">
          {connection.status.toLowerCase()}
          {connection.robloxAccount ? ` · ${connection.robloxAccount}` : ''}
          {connection.lastVerifiedAt
            ? ` · last worked ${timeAgo(connection.lastVerifiedAt)}`
            : ' · never verified'}
          {connection.lastError ? ` · ${connection.lastError}` : ''}
        </p>
      </div>
      {live ? (
        <Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={onRevoke}>
          Disconnect
        </Button>
      ) : null}
    </li>
  );
}

export function IntegrationsTab({ csrfToken }: { csrfToken: string }) {
  const health = useQuery({
    queryKey: ['admin', 'integrations'],
    queryFn: () => apiFetch<Integrations>('/admin/integrations'),
    refetchInterval: 60_000,
  });
  if (health.isPending) return <p className="text-sm text-fg-3">Loading…</p>;
  if (health.isError) return <FormError message={errorMessage(health.error)} />;
  const { counts, attention, active } = health.data;
  const total = counts.reduce((sum, row) => sum + row.count, 0);
  return (
    <div className="space-y-6">
      <Panel title="Roblox connections across studios">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-fg-3">All</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{total}</dd>
          </div>
          {['ACTIVE', 'DEGRADED', 'EXPIRED', 'ERROR'].map((status) => (
            <div key={status}>
              <dt className="text-xs text-fg-3">{status.toLowerCase()}</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">
                {counts
                  .filter((row) => row.status === status)
                  .reduce((sum, row) => sum + row.count, 0)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-fg-3">
          Secrets are never shown here. Disconnecting destroys ShipLua’s copy of a token; the person
          should also remove the app on roblox.com under Settings › Security › Authorized apps.
        </p>
      </Panel>
      <Panel
        title={`Needs attention (${attention.length})`}
        description="Expired, failing or degraded. The studio sees the same on its Integrations page with a Reconnect button."
        bodyClassName="px-4"
      >
        {attention.length === 0 ? (
          <EmptyState title="Everything is connected">No connection needs a reconnect.</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {attention.map((connection) => (
              <ConnectionItem key={connection.id} connection={connection} csrfToken={csrfToken} />
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Recently connected" bodyClassName="px-4">
        {active.length === 0 ? (
          <p className="py-3 text-sm text-fg-3">No active connections yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {active.map((connection) => (
              <ConnectionItem key={connection.id} connection={connection} csrfToken={csrfToken} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

const AUDIT_FILTERS = [
  { value: '', label: 'Everything' },
  { value: 'admin.', label: 'Admin actions' },
  { value: 'auth.', label: 'Sign-ins and sign-ups' },
  { value: 'connection.', label: 'Roblox connections' },
  { value: 'org.', label: 'Studios and members' },
  { value: 'billing.', label: 'Billing' },
];

export function AuditTab() {
  const [action, setAction] = useState('');
  const [before, setBefore] = useState<string | undefined>(undefined);
  const rows = useQuery({
    queryKey: ['admin', 'audit', action, before],
    queryFn: async () => {
      const query = new URLSearchParams();
      if (action) query.set('action', action);
      if (before) query.set('before', before);
      return (await apiFetch<{ items: AuditRow[] }>(`/admin/audit?${query.toString()}`)).items;
    },
  });
  const items = rows.data ?? [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label="Filter"
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setBefore(undefined);
          }}
          className="w-56 [&_select]:h-8 [&_select]:text-[13px]"
        >
          {AUDIT_FILTERS.map((filter) => (
            <option key={filter.value} value={filter.value}>
              {filter.label}
            </option>
          ))}
        </Select>
        {before ? (
          <Button size="sm" variant="ghost" onClick={() => setBefore(undefined)}>
            Back to newest
          </Button>
        ) : null}
      </div>
      <Panel
        description="Append-only. Every admin change, sign-in, connection and billing event, across every studio. Secrets and message contents are never recorded."
        bodyClassName="p-0"
      >
        {rows.isPending ? (
          <p className="px-4 py-3 text-sm text-fg-3">Loading…</p>
        ) : items.length === 0 ? (
          <p className="px-4 py-3 text-sm text-fg-3">Nothing here.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <tbody>
              {items.map((row) => (
                <tr key={row.id} className="border-t border-line first:border-t-0 align-top">
                  <td className="whitespace-nowrap px-4 py-2 text-2xs text-fg-3">
                    <time dateTime={row.at} title={formatDateTime(row.at)}>
                      {timeAgo(row.at)}
                    </time>
                  </td>
                  <td className="px-4 py-2">
                    <span className="font-mono text-xs">{row.action}</span>
                    {row.outcome !== 'success' ? <Tag className="ml-2">{row.outcome}</Tag> : null}
                    <p className="text-xs text-fg-3">
                      {row.actor ?? row.actorType.toLowerCase()}
                      {row.studio ? ` · /${row.studio}` : ''}
                      {row.targetType ? ` · ${row.targetType}` : ''}
                      {Object.entries(row.details).map(([key, value]) => (
                        <span key={key}>
                          {' '}
                          · {key}: {value}
                        </span>
                      ))}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {items.length === 100 ? (
          <div className="flex justify-center border-t border-line p-3">
            <Button size="sm" variant="secondary" onClick={() => setBefore(items.at(-1)!.at)}>
              Load older
            </Button>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
