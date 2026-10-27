'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Field, Input } from '@/components/ui/field';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateTime, formatNumber } from '@/lib/format';
import { formText } from '@/lib/form';
import { isApiError, useMe } from '@/lib/queries';

// Internal tools for the ShipLua team. The API re-checks admin access on every request;
// this page only decides what to draw.

type Overview = {
  users: { total: number; verified: number; disabled: number; newThisWeek: number };
  studios: {
    total: number;
    newThisWeek: number;
    frozen: number;
    byPlan: { plan: string; status: string; count: number }[];
  };
  ai: {
    hostedAiEnabled: boolean;
    jobsToday: number;
    jobsThisWeek: number;
    creditsThisWeek: number;
    providerCostUsdToday: number;
    providerCostUsdThisWeek: number;
    uncoveredCreditsThisWeek: number;
    failedAgentRunsToday: number;
  };
  payments: { eventsNeedingAttention: number };
};
type StudioRow = {
  id: string;
  slug: string;
  name: string;
  members: number;
  plan: string;
  status: string;
  frozen: boolean;
  credits: number;
  createdAt: string;
  deleted: boolean;
};
type UserRow = {
  id: string;
  email: string;
  displayName: string;
  status: string;
  emailVerified: boolean;
  twoStep: boolean;
  studios: number;
  createdAt: string;
  deleted: boolean;
  isAdmin: boolean;
};
type StudioDetail = {
  id: string;
  slug: string;
  name: string;
  members: { email: string; displayName: string; role: string }[];
  billing: {
    plan: string;
    status: string;
    periodEnd: string;
    frozen: boolean;
    frozenReason: string | null;
    monthlySpendLimit: number | null;
  } | null;
  ledger: {
    id: string;
    kind: string;
    amount: number;
    balanceAfter: number;
    reason: string;
    createdAt: string;
  }[];
  usage: {
    purpose: string;
    model: string;
    jobs: number;
    credits: number;
    providerCostUsd: number;
  }[];
};
type AiOps = {
  hostedAiEnabled: boolean;
  hostedAiNote: string | null;
  byModel: { model: string; jobs: number; credits: number; providerCostUsd: number }[];
  failedRuns: {
    id: string;
    studio: string;
    model: string | null;
    error: string | null;
    createdAt: string;
  }[];
};
type BetaCodeRow = {
  id: string;
  prefix: string;
  label: string;
  credits: number;
  uses: number;
  maxUses: number;
  expiresAt: string | null;
  disabled: boolean;
};

const TABS = ['Overview', 'Studios', 'Users', 'AI and payments', 'Beta codes'] as const;
type TabName = (typeof TABS)[number];

const usd = (value: number) =>
  new Intl.NumberFormat('en', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value);
const errorText = (error: unknown) => (error instanceof ApiError ? error.body.message : null);

export default function AdminPage() {
  const me = useMe();
  const access = useQuery({
    queryKey: ['admin', 'me'],
    queryFn: () => apiFetch<{ email: string }>('/admin/me'),
    retry: false,
  });
  const [tab, setTab] = useState<TabName>('Overview');
  const csrfToken = me.data?.csrfToken ?? '';

  if (access.isPending) return <p className="p-8 text-sm text-fg-3">Checking access…</p>;
  if (access.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        {isApiError(access.error, 403) ? (
          <EmptyState title="Two-step sign-in needed">
            Admin tools need a session that passed two-step verification. Turn it on in Settings,
            then sign out and back in.
          </EmptyState>
        ) : (
          <EmptyState title="Not found">There is nothing here.</EmptyState>
        )}
        <p className="mt-4 text-center text-sm">
          <Link href="/app" className="underline underline-offset-4">
            Back to your studio
          </Link>
        </p>
      </div>
    );
  }
  return (
    <>
      <PageHeader
        title="ShipLua admin"
        description={`Signed in as ${access.data.email}. Every change here asks for a reason and goes in the audit log.`}
        actions={
          <Button asChild size="sm" variant="ghost">
            <Link href="/app">Back to your studio</Link>
          </Button>
        }
      />
      <PageBody>
        <div className="space-y-6">
          <div role="tablist" aria-label="Admin sections" className="flex flex-wrap gap-1">
            {TABS.map((name) => (
              <Button
                key={name}
                role="tab"
                aria-selected={tab === name}
                size="sm"
                variant={tab === name ? 'secondary' : 'ghost'}
                onClick={() => setTab(name)}
              >
                {name}
              </Button>
            ))}
          </div>
          {tab === 'Overview' ? <OverviewTab /> : null}
          {tab === 'Studios' ? <StudiosTab csrfToken={csrfToken} /> : null}
          {tab === 'Users' ? <UsersTab csrfToken={csrfToken} /> : null}
          {tab === 'AI and payments' ? <AiTab csrfToken={csrfToken} /> : null}
          {tab === 'Beta codes' ? <BetaCodesTab csrfToken={csrfToken} /> : null}
        </div>
      </PageBody>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-fg-3">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function OverviewTab() {
  const overview = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => apiFetch<Overview>('/admin/overview'),
  });
  if (!overview.data) return <p className="text-sm text-fg-3">Loading…</p>;
  const { users, studios, ai, payments } = overview.data;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="People and studios">
        <dl className="grid grid-cols-2 gap-4">
          <Stat label="Accounts" value={formatNumber(users.total)} />
          <Stat label="Verified email" value={formatNumber(users.verified)} />
          <Stat label="New this week" value={formatNumber(users.newThisWeek)} />
          <Stat label="Suspended" value={formatNumber(users.disabled)} />
          <Stat label="Studios" value={formatNumber(studios.total)} />
          <Stat label="AI on hold" value={formatNumber(studios.frozen)} />
        </dl>
        <ul className="mt-4 space-y-1 text-sm text-fg-2">
          {studios.byPlan.map((row) => (
            <li key={`${row.plan}-${row.status}`}>
              {row.plan} · {row.status.toLowerCase()}: {formatNumber(row.count)}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel
        title="Hosted AI"
        actions={ai.hostedAiEnabled ? <Tag>On</Tag> : <Tag className="text-danger">Paused</Tag>}
      >
        <dl className="grid grid-cols-2 gap-4">
          <Stat label="Jobs today" value={formatNumber(ai.jobsToday)} />
          <Stat label="Provider cost today" value={usd(ai.providerCostUsdToday)} />
          <Stat label="Jobs this week" value={formatNumber(ai.jobsThisWeek)} />
          <Stat label="Provider cost this week" value={usd(ai.providerCostUsdThisWeek)} />
          <Stat label="Credits charged this week" value={formatNumber(ai.creditsThisWeek)} />
          <Stat label="Used beyond holds" value={formatNumber(ai.uncoveredCreditsThisWeek)} />
          <Stat label="Failed agent runs today" value={formatNumber(ai.failedAgentRunsToday)} />
          <Stat
            label="Payment events to check"
            value={formatNumber(payments.eventsNeedingAttention)}
          />
        </dl>
      </Panel>
    </div>
  );
}

function SearchBox({ onSearch, label }: { onSearch: (q: string) => void; label: string }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(formText(new FormData(event.currentTarget), 'q'));
      }}
      className="flex items-end gap-2"
    >
      <Field label={label} htmlFor="admin-q">
        <Input id="admin-q" name="q" className="w-72" />
      </Field>
      <Button type="submit">Search</Button>
    </form>
  );
}

function StudiosTab({ csrfToken }: { csrfToken: string }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const studios = useQuery({
    queryKey: ['admin', 'studios', q],
    queryFn: async () =>
      (await apiFetch<{ items: StudioRow[] }>(`/admin/studios?q=${encodeURIComponent(q)}`)).items,
  });
  return (
    <div className="space-y-4">
      <SearchBox label="Studio name or URL" onSearch={setQ} />
      {open ? <StudioPanel id={open} csrfToken={csrfToken} /> : null}
      <Panel bodyClassName="p-0">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-fg-3">
            <tr>
              <th className="px-4 py-2 font-normal">Studio</th>
              <th className="px-4 py-2 font-normal">Plan</th>
              <th className="px-4 py-2 text-right font-normal">Credits</th>
              <th className="px-4 py-2 text-right font-normal">Members</th>
              <th className="px-4 py-2 font-normal" />
            </tr>
          </thead>
          <tbody>
            {(studios.data ?? []).map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-4 py-2">
                  {row.name} <span className="text-fg-3">/{row.slug}</span>
                  {row.frozen ? <Tag className="ml-2">AI on hold</Tag> : null}
                  {row.deleted ? <Tag className="ml-2">Deleted</Tag> : null}
                </td>
                <td className="px-4 py-2">
                  {row.plan}
                  {row.status !== 'NONE' ? (
                    <span className="text-fg-3"> {row.status.toLowerCase()}</span>
                  ) : null}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{formatNumber(row.credits)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{row.members}</td>
                <td className="px-4 py-2 text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setOpen(open === row.id ? null : row.id)}
                  >
                    {open === row.id ? 'Close' : 'Open'}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

function StudioPanel({ id, csrfToken }: { id: string; csrfToken: string }) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ['admin', 'studio', id],
    queryFn: async () => (await apiFetch<{ studio: StudioDetail }>(`/admin/studios/${id}`)).studio,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'] });
  const grant = useMutation({
    mutationFn: (body: { amount: number; reason: string; confirmSlug: string }) =>
      apiFetch<void>(`/admin/studios/${id}/credits`, { method: 'POST', body, csrfToken }),
    onSuccess: refresh,
  });
  const freeze = useMutation({
    mutationFn: (body: { frozen: boolean; reason: string; confirmSlug: string }) =>
      apiFetch<void>(`/admin/studios/${id}/freeze`, { method: 'PUT', body, csrfToken }),
    onSuccess: refresh,
  });
  const studio = detail.data;
  if (!studio) return <p className="text-sm text-fg-3">Loading…</p>;

  function onGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    grant.mutate({
      amount: Number(formText(form, 'amount')),
      reason: formText(form, 'reason'),
      confirmSlug: formText(form, 'confirm'),
    });
  }
  function onFreeze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    freeze.mutate({
      frozen: !studio?.billing?.frozen,
      reason: formText(form, 'reason'),
      confirmSlug: formText(form, 'confirm'),
    });
  }

  return (
    <Panel
      title={`${studio.name} /${studio.slug}`}
      description="Billing and usage only. Conversations, scripts and task contents are not shown here."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-2 text-sm">
          <p>
            {studio.billing
              ? `${studio.billing.plan}${studio.billing.status !== 'NONE' ? ` · ${studio.billing.status.toLowerCase()}` : ''} · period ends ${formatDateTime(studio.billing.periodEnd)}`
              : 'No billing record yet.'}
          </p>
          {studio.billing?.frozen ? (
            <p className="text-danger">AI on hold: {studio.billing.frozenReason}</p>
          ) : null}
          <ul className="text-fg-2">
            {studio.members.map((member) => (
              <li key={member.email}>
                {member.displayName} · {member.email} · {member.role.toLowerCase()}
              </li>
            ))}
          </ul>
          <ul className="text-fg-2">
            {studio.usage.map((row) => (
              <li key={`${row.purpose}-${row.model}`}>
                {row.purpose} on {row.model}: {row.jobs} jobs, {formatNumber(row.credits)} credits,{' '}
                {usd(row.providerCostUsd)}
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-6">
          <form onSubmit={onGrant} className="space-y-3">
            <p className="text-sm font-medium">Grant promotional credits</p>
            <Field label="Credits" htmlFor="grant-amount">
              <Input id="grant-amount" name="amount" type="number" min={1} max={100000} required />
            </Field>
            <Field label="Reason" htmlFor="grant-reason">
              <Input id="grant-reason" name="reason" required minLength={8} />
            </Field>
            <Field label={`Type ${studio.slug} to confirm`} htmlFor="grant-confirm">
              <Input id="grant-confirm" name="confirm" required autoComplete="off" />
            </Field>
            <Button type="submit" disabled={grant.isPending}>
              Grant credits
            </Button>
            <FormError message={errorText(grant.error)} />
            {grant.isSuccess ? <p className="text-sm text-fg-3">Granted.</p> : null}
          </form>
          <form onSubmit={onFreeze} className="space-y-3">
            <p className="text-sm font-medium">
              {studio.billing?.frozen ? 'Resume hosted AI' : 'Put hosted AI on hold'}
            </p>
            <p className="text-xs text-fg-3">
              Stops new AI jobs for this studio. No data is deleted.
            </p>
            <Field label="Reason" htmlFor="freeze-reason">
              <Input id="freeze-reason" name="reason" required minLength={8} />
            </Field>
            <Field label={`Type ${studio.slug} to confirm`} htmlFor="freeze-confirm">
              <Input id="freeze-confirm" name="confirm" required autoComplete="off" />
            </Field>
            <Button
              type="submit"
              variant={studio.billing?.frozen ? 'secondary' : 'danger'}
              disabled={freeze.isPending}
            >
              {studio.billing?.frozen ? 'Resume AI' : 'Put AI on hold'}
            </Button>
            <FormError message={errorText(freeze.error)} />
          </form>
        </div>
      </div>
      <table className="mt-6 w-full text-left text-sm">
        <caption className="mb-2 text-left text-xs text-fg-3">Credit history</caption>
        <tbody>
          {studio.ledger.map((entry) => (
            <tr key={entry.id} className="border-t border-line">
              <td className="py-1.5 text-fg-2">{formatDateTime(entry.createdAt)}</td>
              <td className="py-1.5">{entry.reason}</td>
              <td className="py-1.5 text-right tabular-nums">
                {entry.amount > 0 ? `+${entry.amount}` : entry.amount}
              </td>
              <td className="py-1.5 text-right tabular-nums">{entry.balanceAfter}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function UsersTab({ csrfToken }: { csrfToken: string }) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const users = useQuery({
    queryKey: ['admin', 'users', q],
    queryFn: async () =>
      (await apiFetch<{ items: UserRow[] }>(`/admin/users?q=${encodeURIComponent(q)}`)).items,
  });
  const suspend = useMutation({
    mutationFn: ({ id, suspended, reason }: { id: string; suspended: boolean; reason: string }) =>
      apiFetch<void>(`/admin/users/${id}/suspension`, {
        method: 'POST',
        body: { suspended, reason },
        csrfToken,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  function act(row: UserRow) {
    const suspended = row.status !== 'DISABLED';
    const reason = window.prompt(
      suspended
        ? `Suspend ${row.email}? They are signed out everywhere; nothing they made is deleted. Reason:`
        : `Restore ${row.email}? Reason:`,
    );
    if (reason) suspend.mutate({ id: row.id, suspended, reason });
  }

  return (
    <div className="space-y-4">
      <SearchBox label="Email or name" onSearch={setQ} />
      <FormError message={errorText(suspend.error)} />
      <Panel bodyClassName="p-0">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-fg-3">
            <tr>
              <th className="px-4 py-2 font-normal">Person</th>
              <th className="px-4 py-2 font-normal">Status</th>
              <th className="px-4 py-2 text-right font-normal">Studios</th>
              <th className="px-4 py-2 font-normal" />
            </tr>
          </thead>
          <tbody>
            {(users.data ?? []).map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-4 py-2">
                  {row.displayName} <span className="text-fg-3">{row.email}</span>
                  {row.isAdmin ? <Tag className="ml-2">Admin</Tag> : null}
                </td>
                <td className="px-4 py-2 text-fg-2">
                  {row.status.toLowerCase()}
                  {row.emailVerified ? ' · verified' : ' · unverified'}
                  {row.twoStep ? ' · two-step' : ''}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{row.studios}</td>
                <td className="px-4 py-2 text-right">
                  {row.isAdmin ? null : (
                    <Button size="sm" variant="ghost" onClick={() => act(row)}>
                      {row.status === 'DISABLED' ? 'Restore' : 'Suspend'}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

function AiTab({ csrfToken }: { csrfToken: string }) {
  const queryClient = useQueryClient();
  const ai = useQuery({ queryKey: ['admin', 'ai'], queryFn: () => apiFetch<AiOps>('/admin/ai') });
  const events = useQuery({
    queryKey: ['admin', 'payment-events'],
    queryFn: async () =>
      (
        await apiFetch<{
          items: {
            id: string;
            type: string;
            status: string;
            error: string | null;
            receivedAt: string;
          }[];
        }>('/admin/payment-events')
      ).items,
  });
  const toggle = useMutation({
    mutationFn: (body: { enabled: boolean; reason: string }) =>
      apiFetch<void>('/admin/flags/hosted-ai', { method: 'PUT', body, csrfToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
  if (!ai.data) return <p className="text-sm text-fg-3">Loading…</p>;
  const enabled = ai.data.hostedAiEnabled;

  function onToggle() {
    const reason = window.prompt(
      enabled
        ? 'Pause hosted AI for every studio? New AI jobs are refused until you turn it back on. Reason:'
        : 'Turn hosted AI back on? Reason:',
    );
    if (reason) toggle.mutate({ enabled: !enabled, reason });
  }

  return (
    <div className="space-y-6">
      <Panel
        title="Emergency stop"
        description={ai.data.hostedAiNote ? `Last note: ${ai.data.hostedAiNote}` : undefined}
        actions={
          <Button
            size="sm"
            variant={enabled ? 'danger' : 'primary'}
            onClick={onToggle}
            disabled={toggle.isPending}
          >
            {enabled ? 'Pause hosted AI' : 'Resume hosted AI'}
          </Button>
        }
      >
        <p className="text-sm text-fg-2">
          Hosted AI is {enabled ? 'on' : 'paused'}. Tasks, releases, LiveOps and connected AI tools
          keep working either way.
        </p>
        <FormError message={errorText(toggle.error)} />
      </Panel>
      <Panel title="Spend by model, last 7 days">
        <ul className="space-y-1 text-sm">
          {ai.data.byModel.length === 0 ? (
            <li className="text-fg-3">No hosted AI usage yet.</li>
          ) : null}
          {ai.data.byModel.map((row) => (
            <li key={row.model} className="flex justify-between gap-4">
              <span>
                {row.model} <span className="text-fg-3">· {formatNumber(row.jobs)} jobs</span>
              </span>
              <span className="tabular-nums">
                {usd(row.providerCostUsd)} cost · {formatNumber(row.credits)} credits
              </span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Failed agent runs, last 7 days">
        <ul className="space-y-2 text-sm">
          {ai.data.failedRuns.length === 0 ? <li className="text-fg-3">None.</li> : null}
          {ai.data.failedRuns.map((run) => (
            <li key={run.id}>
              <span className="text-fg-3">{formatDateTime(run.createdAt)}</span> /{run.studio}:{' '}
              {run.error ?? 'No message'}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel
        title="Payment events to check"
        description="Stripe events that failed or did not match a listed price."
      >
        <ul className="space-y-2 text-sm">
          {(events.data ?? []).length === 0 ? <li className="text-fg-3">None.</li> : null}
          {(events.data ?? []).map((event) => (
            <li key={event.id}>
              <span className="text-fg-3">{formatDateTime(event.receivedAt)}</span> {event.type} ·{' '}
              {event.status}
              {event.error ? ` · ${event.error}` : ''}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function BetaCodesTab({ csrfToken }: { csrfToken: string }) {
  const queryClient = useQueryClient();
  const codes = useQuery({
    queryKey: ['admin', 'beta-codes'],
    queryFn: async () => (await apiFetch<{ items: BetaCodeRow[] }>('/admin/beta-codes')).items,
  });
  const create = useMutation({
    mutationFn: (body: {
      label: string;
      credits: number;
      maxUses: number;
      expiresInDays: number | null;
    }) =>
      apiFetch<{ id: string; code: string }>('/admin/beta-codes', {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'beta-codes'] }),
  });
  const disable = useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/admin/beta-codes/${id}/disable`, { method: 'POST', csrfToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'beta-codes'] }),
  });

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const days = formText(form, 'days');
    create.mutate({
      label: formText(form, 'label'),
      credits: Number(formText(form, 'credits')),
      maxUses: Number(formText(form, 'uses')),
      expiresInDays: days ? Number(days) : null,
    });
  }

  return (
    <div className="space-y-6">
      <Panel
        title="New beta code"
        description="Each studio can redeem one code. Codes give promotional credits that expire after 90 days."
      >
        <form onSubmit={onCreate} className="grid gap-3 sm:grid-cols-2">
          <Field label="Label (who it's for)" htmlFor="code-label">
            <Input id="code-label" name="label" required minLength={2} />
          </Field>
          <Field label="Credits" htmlFor="code-credits">
            <Input
              id="code-credits"
              name="credits"
              type="number"
              min={1}
              max={10000}
              defaultValue={300}
              required
            />
          </Field>
          <Field label="How many studios can use it" htmlFor="code-uses">
            <Input
              id="code-uses"
              name="uses"
              type="number"
              min={1}
              max={1000}
              defaultValue={1}
              required
            />
          </Field>
          <Field label="Expires after (days, optional)" htmlFor="code-days">
            <Input id="code-days" name="days" type="number" min={1} max={365} />
          </Field>
          <div className="sm:col-span-2">
            <Button type="submit" variant="primary" disabled={create.isPending}>
              Create code
            </Button>
          </div>
        </form>
        <FormError message={errorText(create.error)} />
        {create.data ? (
          <div className="mt-4 space-y-2">
            <p className="text-sm text-fg-2">
              Copy it now. It is stored hashed and won’t be shown again.
            </p>
            <CopyBlock value={create.data.code} label="beta code" />
          </div>
        ) : null}
      </Panel>
      <Panel bodyClassName="p-0">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-fg-3">
            <tr>
              <th className="px-4 py-2 font-normal">Code</th>
              <th className="px-4 py-2 text-right font-normal">Credits</th>
              <th className="px-4 py-2 text-right font-normal">Used</th>
              <th className="px-4 py-2 font-normal" />
            </tr>
          </thead>
          <tbody>
            {(codes.data ?? []).map((row) => (
              <tr key={row.id} className="border-t border-line">
                <td className="px-4 py-2">
                  {row.prefix}… <span className="text-fg-3">{row.label}</span>
                  {row.disabled ? <Tag className="ml-2">Off</Tag> : null}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{row.credits}</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {row.uses}/{row.maxUses}
                </td>
                <td className="px-4 py-2 text-right">
                  {row.disabled ? null : (
                    <Button size="sm" variant="ghost" onClick={() => disable.mutate(row.id)}>
                      Turn off
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
