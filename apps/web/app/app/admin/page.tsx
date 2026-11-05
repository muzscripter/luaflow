'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminRevokeAccessInvitesResponse } from '@luaflow/contracts';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm-dialog';
import { CopyBlock } from '@/components/ui/copy-field';
import { Field, Input, Select } from '@/components/ui/field';
import { PLAN_NAMES } from '@/lib/billing';
import { Alert } from '@/components/ui/alert';
import { useToast } from '@/components/ui/toaster';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDateTime, formatNumber } from '@/lib/format';
import { formText } from '@/lib/form';
import { isApiError, useMe } from '@/lib/queries';
import { AuditTab, IntegrationsTab, UserPanel, WaitlistTab } from './ops-tabs';

// Internal tools for the shipLua team. The API re-checks admin access on every request;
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
  /** People who authorized the Roblox OAuth app; a private app allows 10 until Roblox reviews it. */
  robloxOAuth: { users: number; limit: number; warnAt: number; level: 'ok' | 'warn' | 'full' };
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
  members: { id: string; email: string; displayName: string; role: string }[];
  billing: {
    plan: string;
    status: string;
    periodEnd: string;
    frozen: boolean;
    frozenReason: string | null;
    monthlySpendLimit: number | null;
    stripeCustomer: boolean;
    subscription: boolean;
    cancelAtPeriodEnd: boolean;
    comp: { plan: string; until: string; source: string } | null;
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
type AnswerFeedbackRow = {
  id: string;
  studio: string;
  rating: 1 | -1;
  comment: string | null;
  model: string | null;
  member: string;
  transcript: {
    prompt: string;
    response: string;
    toolCalls: {
      name: string;
      decision: string | null;
      outputSummary: string | null;
      isError: boolean;
    }[];
  };
  createdAt: string;
};
type PaymentRow = {
  id: string;
  amount: number;
  refunded: number;
  currency: string;
  status: string;
  description: string | null;
  createdAt: string;
};
type AccessData = {
  inviteOnly: boolean;
  invites: {
    id: string;
    prefix: string;
    label: string;
    email: string | null;
    uses: number;
    maxUses: number;
    credits: number;
    orgId: string | null;
    role: string;
    expiresAt: string | null;
    active: boolean;
    revoked: boolean;
  }[];
  referrals: {
    id: string;
    code: string;
    codeId: string;
    codeDisabled: boolean;
    referrer: string;
    referred: string;
    status: string;
    payableAt: string | null;
    referrerCredits: number;
    note: string | null;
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

const TABS = [
  'Overview',
  'Waitlist',
  'Studios',
  'Users',
  'Invites & beta',
  'Integrations',
  'AI and payments',
  'Audit log',
] as const;
type TabName = (typeof TABS)[number];

const usd = (value: number) =>
  new Intl.NumberFormat('en', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(value);
/** Prefer the first field detail (e.g. reason min length) over the generic envelope message. */
const errorText = (error: unknown) => {
  if (!(error instanceof ApiError)) return null;
  const detail = error.body.details?.[0]?.message;
  return detail && detail !== error.body.message ? detail : error.body.message;
};
const money = (cents: number, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency: currency.toUpperCase() }).format(
    cents / 100,
  );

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
            Admin tools need a session that passed two-step verification. Turn two-step on under
            Settings → Account (finish with the authenticator code so it shows On), then open this
            page again — or sign out and back in with that code.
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
        title="shipLua admin"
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
          {tab === 'Invites & beta' ? (
            <>
              <p className="mb-6 text-sm text-fg-2">
                Invites allow people to create accounts. Beta codes grant promotional credits to
                studios, once per studio.
              </p>
              <AccessTab csrfToken={csrfToken} />
              <div className="mt-10">
                <BetaCodesTab csrfToken={csrfToken} />
              </div>
            </>
          ) : null}
          {tab === 'AI and payments' ? <AiTab csrfToken={csrfToken} /> : null}
          {tab === 'Waitlist' ? <WaitlistTab csrfToken={csrfToken} /> : null}
          {tab === 'Integrations' ? <IntegrationsTab csrfToken={csrfToken} /> : null}
          {tab === 'Audit log' ? <AuditTab /> : null}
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
  const { users, studios, ai, payments, robloxOAuth } = overview.data;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {robloxOAuth.level !== 'ok' ? (
        <Alert
          variant="warning"
          className="lg:col-span-2"
          title={
            robloxOAuth.level === 'full'
              ? 'Roblox OAuth user limit reached'
              : 'Roblox OAuth user limit is close'
          }
        >
          {robloxOAuth.users} of {robloxOAuth.limit} people have authorized shipLua’s Roblox app.
          Until Roblox reviews the app, new people can’t sign in with Roblox or link a Roblox
          account{robloxOAuth.level === 'full' ? '' : ' once it is full'}. Submit the app for review
          on Creator Hub, or point new studios to Open Cloud keys.
        </Alert>
      ) : null}
      <Panel title="People and studios">
        <dl className="grid grid-cols-2 gap-4">
          <Stat label="Accounts" value={formatNumber(users.total)} />
          <Stat label="Verified email" value={formatNumber(users.verified)} />
          <Stat label="New this week" value={formatNumber(users.newThisWeek)} />
          <Stat label="Suspended" value={formatNumber(users.disabled)} />
          <Stat label="Studios" value={formatNumber(studios.total)} />
          <Stat label="AI on hold" value={formatNumber(studios.frozen)} />
          <Stat
            label="Roblox OAuth users"
            value={`${formatNumber(robloxOAuth.users)} of ${robloxOAuth.limit}`}
          />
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
              ? `${PLAN_NAMES[studio.billing.plan] ?? studio.billing.plan}${studio.billing.status !== 'NONE' ? ` · ${studio.billing.status.toLowerCase()}` : ''} · period ends ${formatDateTime(studio.billing.periodEnd)}`
              : 'No billing record yet.'}
          </p>
          {studio.billing?.frozen ? (
            <p className="text-danger">AI on hold: {studio.billing.frozenReason}</p>
          ) : null}
          {studio.billing?.comp ? (
            <p className="text-fg-2">
              Given plan: {PLAN_NAMES[studio.billing.comp.plan] ?? studio.billing.comp.plan} until{' '}
              {formatDateTime(studio.billing.comp.until)} ({studio.billing.comp.source})
            </p>
          ) : null}
          <StudioMembers studio={studio} csrfToken={csrfToken} />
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
          <CompPlanForm studio={studio} csrfToken={csrfToken} />
          <SubscriptionTools studio={studio} csrfToken={csrfToken} />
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
      {studio.billing?.subscription ? (
        <CancelSubscription studio={studio} csrfToken={csrfToken} />
      ) : null}
      {studio.billing?.stripeCustomer ? (
        <StudioPayments studio={studio} csrfToken={csrfToken} />
      ) : null}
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

/** Gives the studio a plan for some months without charging, e.g. Enterprise for a partner. */
function CompPlanForm({ studio, csrfToken }: { studio: StudioDetail; csrfToken: string }) {
  const queryClient = useQueryClient();
  const set = useMutation({
    mutationFn: (body: {
      plan: string | null;
      months: number;
      reason: string;
      confirmSlug: string;
    }) => apiFetch<void>(`/admin/studios/${studio.id}/plan`, { method: 'PUT', body, csrfToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const plan = formText(form, 'plan');
    set.mutate({
      plan: plan === 'none' ? null : plan,
      months: Number(formText(form, 'months')),
      reason: formText(form, 'reason'),
      confirmSlug: formText(form, 'confirm'),
    });
  }
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <p className="text-sm font-medium">Give a plan</p>
      <p className="text-xs text-fg-3">
        No charge and no renewal. Applies when higher than what the studio pays for; included
        credits follow right away.
      </p>
      <div className="flex gap-3">
        <Field label="Plan" htmlFor="comp-plan">
          <Select id="comp-plan" name="plan" defaultValue="STUDIO_PRO">
            <option value="CREATOR">Pro</option>
            <option value="STUDIO">Pro Plus</option>
            <option value="STUDIO_PRO">Enterprise</option>
            <option value="none">Take the given plan away</option>
          </Select>
        </Field>
        <Field label="Months" htmlFor="comp-months">
          <Input
            id="comp-months"
            name="months"
            type="number"
            min={1}
            max={24}
            defaultValue={12}
            required
          />
        </Field>
      </div>
      <ConfirmFields slug={studio.slug} idPrefix="comp" />
      <Button type="submit" disabled={set.isPending}>
        Save plan
      </Button>
      <FormError message={errorText(set.error)} />
      {set.isSuccess ? <p className="text-sm text-fg-3">Saved.</p> : null}
    </form>
  );
}

/** Reset ends a paid subscription now. Changing the paid plan waits for Stripe to confirm. */
function SubscriptionTools({ studio, csrfToken }: { studio: StudioDetail; csrfToken: string }) {
  const queryClient = useQueryClient();
  const reset = useMutation({
    mutationFn: (body: { reason: string; confirmSlug: string }) =>
      apiFetch<void>(`/admin/studios/${studio.id}/subscription/reset`, {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
  const change = useMutation({
    mutationFn: (body: { plan: string; reason: string; confirmSlug: string }) =>
      apiFetch<{ status: string }>(`/admin/studios/${studio.id}/subscription/plan`, {
        method: 'PUT',
        body,
        csrfToken,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <div className="space-y-6">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          reset.mutate({
            reason: formText(form, 'reason'),
            confirmSlug: formText(form, 'confirm'),
          });
        }}
      >
        <p className="text-sm font-medium">Reset subscription</p>
        <p className="text-xs text-fg-3">
          Cancels a paid subscription now, removes a given plan, and clears included credits.
          Purchased and promotional credits stay.
        </p>
        <ConfirmFields slug={studio.slug} idPrefix="reset" />
        <Button type="submit" variant="danger" disabled={reset.isPending}>
          Reset to free
        </Button>
        <FormError message={errorText(reset.error)} />
        {reset.isSuccess ? <p className="text-sm text-fg-3">Reset.</p> : null}
      </form>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          change.mutate({
            plan: formText(form, 'plan'),
            reason: formText(form, 'reason'),
            confirmSlug: formText(form, 'confirm'),
          });
        }}
      >
        <p className="text-sm font-medium">Change the paid plan</p>
        <p className="text-xs text-fg-3">
          Only for a studio that already pays. The new plan shows here after the payment provider
          confirms it. A studio that does not pay should be given a plan instead.
        </p>
        <Field label="Plan" htmlFor="paid-plan">
          <Select id="paid-plan" name="plan" defaultValue="STUDIO">
            <option value="CREATOR">Pro</option>
            <option value="STUDIO">Pro Plus</option>
            <option value="STUDIO_PRO">Enterprise</option>
          </Select>
        </Field>
        <ConfirmFields slug={studio.slug} idPrefix="paid" />
        <Button type="submit" disabled={change.isPending}>
          Change paid plan
        </Button>
        <FormError message={errorText(change.error)} />
        {change.isSuccess ? <p className="text-sm text-fg-3">Requested.</p> : null}
      </form>
    </div>
  );
}

/** Reason plus the studio's URL name typed back: the confirmation every risky change uses. */
function ConfirmFields({ slug, idPrefix }: { slug: string; idPrefix: string }) {
  return (
    <>
      <Field label="Reason" htmlFor={`${idPrefix}-reason`}>
        <Input id={`${idPrefix}-reason`} name="reason" required minLength={8} maxLength={200} />
      </Field>
      <Field label={`Type ${slug} to confirm`} htmlFor={`${idPrefix}-confirm`}>
        <Input id={`${idPrefix}-confirm`} name="confirm" required autoComplete="off" />
      </Field>
    </>
  );
}

function StudioMembers({ studio, csrfToken }: { studio: StudioDetail; csrfToken: string }) {
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (body: { membershipId: string; reason: string; confirmSlug: string }) =>
      apiFetch<void>(`/admin/studios/${studio.id}/members/${body.membershipId}/removal`, {
        method: 'POST',
        body: { reason: body.reason, confirmSlug: body.confirmSlug },
        csrfToken,
      }),
    onSuccess: () => {
      setRemoving(null);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
  });
  return (
    <div className="space-y-2">
      <ul className="space-y-1 text-fg-2">
        {studio.members.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0">
              {member.displayName} · {member.email} · {member.role.toLowerCase()}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setRemoving(removing === member.id ? null : member.id)}
            >
              {removing === member.id ? 'Keep' : 'Remove'}
            </Button>
          </li>
        ))}
      </ul>
      {removing ? (
        <form
          className="space-y-3 rounded-md p-3 hairline"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            remove.mutate({
              membershipId: removing,
              reason: formText(form, 'reason'),
              confirmSlug: formText(form, 'confirm'),
            });
          }}
        >
          <p className="text-sm">
            Remove {studio.members.find((member) => member.id === removing)?.email} from this
            studio? Their account stays; to lock them out everywhere, suspend them under Users.
          </p>
          <ConfirmFields slug={studio.slug} idPrefix="remove" />
          <Button type="submit" variant="danger" disabled={remove.isPending}>
            Remove from studio
          </Button>
          <FormError message={errorText(remove.error)} />
        </form>
      ) : null}
    </div>
  );
}

function CancelSubscription({ studio, csrfToken }: { studio: StudioDetail; csrfToken: string }) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: (body: { atPeriodEnd: boolean; reason: string; confirmSlug: string }) =>
      apiFetch<{ status: string; cancelAtPeriodEnd: boolean }>(
        `/admin/studios/${studio.id}/subscription/cancel`,
        { method: 'POST', body, csrfToken },
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <form
      className="mt-6 space-y-3 border-t border-line pt-6"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        cancel.mutate({
          atPeriodEnd: formText(form, 'when') !== 'now',
          reason: formText(form, 'reason'),
          confirmSlug: formText(form, 'confirm'),
        });
      }}
    >
      <p className="text-sm font-medium">Cancel subscription</p>
      <p className="text-xs text-fg-3">
        Sent to Stripe. The plan changes when Stripe confirms it. Nothing is refunded here, and the
        studio keeps all its data.
        {studio.billing?.cancelAtPeriodEnd ? ' Already set to end at the period end.' : ''}
      </p>
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="sr-only">When</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="when" value="end" defaultChecked /> At the end of the paid
          period
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="when" value="now" /> Right away
        </label>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <ConfirmFields slug={studio.slug} idPrefix="cancel" />
      </div>
      <Button type="submit" variant="danger" disabled={cancel.isPending}>
        Cancel subscription
      </Button>
      <FormError message={errorText(cancel.error)} />
      {cancel.data ? (
        <p role="status" className="text-sm text-fg-2">
          Stripe says: {cancel.data.status}
          {cancel.data.cancelAtPeriodEnd ? ', ends at the period end' : ''}.
        </p>
      ) : null}
    </form>
  );
}

function StudioPayments({ studio, csrfToken }: { studio: StudioDetail; csrfToken: string }) {
  const queryClient = useQueryClient();
  const [refunding, setRefunding] = useState<PaymentRow | null>(null);
  const payments = useQuery({
    queryKey: ['admin', 'studio', studio.id, 'payments'],
    queryFn: async () =>
      (await apiFetch<{ items: PaymentRow[] }>(`/admin/studios/${studio.id}/payments`)).items,
  });
  const refund = useMutation({
    mutationFn: (body: {
      paymentId: string;
      amountCents: number | null;
      reason: string;
      confirmSlug: string;
    }) =>
      apiFetch<{ refund: { amount: number; status: string } }>(
        `/admin/studios/${studio.id}/refunds`,
        { method: 'POST', body, csrfToken },
      ),
    onSuccess: () => {
      setRefunding(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'studio', studio.id] });
    },
  });
  return (
    <div className="mt-6 space-y-3 border-t border-line pt-6">
      <p className="text-sm font-medium">Payments</p>
      <p className="text-xs text-fg-3">
        Read live from Stripe. Refunding a credit pack also takes back its unspent credits when
        Stripe confirms the refund.
      </p>
      {payments.isPending ? <p className="text-sm text-fg-3">Loading…</p> : null}
      <FormError message={errorText(payments.error)} />
      {payments.data?.length === 0 ? <p className="text-sm text-fg-3">No payments yet.</p> : null}
      <ul className="space-y-1 text-sm">
        {(payments.data ?? []).map((payment) => {
          const left = payment.amount - payment.refunded;
          return (
            <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="text-fg-3">{formatDateTime(payment.createdAt)}</span>{' '}
                {money(payment.amount, payment.currency)} · {payment.description ?? payment.id}
                {payment.status !== 'succeeded' ? ` · ${payment.status}` : ''}
                {payment.refunded > 0
                  ? ` · ${money(payment.refunded, payment.currency)} refunded`
                  : ''}
              </span>
              {payment.status === 'succeeded' && left > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setRefunding(refunding?.id === payment.id ? null : payment)}
                >
                  {refunding?.id === payment.id ? 'Keep' : 'Refund'}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {refunding ? (
        <form
          className="space-y-3 rounded-md p-3 hairline"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const amount = formText(form, 'amount').trim();
            refund.mutate({
              paymentId: refunding.id,
              amountCents: amount ? Math.round(Number(amount) * 100) : null,
              reason: formText(form, 'reason'),
              confirmSlug: formText(form, 'confirm'),
            });
          }}
        >
          <p className="text-sm">
            Refund up to {money(refunding.amount - refunding.refunded, refunding.currency)} of this
            payment. Refunds can’t be undone.
          </p>
          <Field label="Amount (leave blank for the full remaining amount)" htmlFor="refund-amount">
            <Input
              id="refund-amount"
              name="amount"
              type="number"
              min={0.01}
              step={0.01}
              max={(refunding.amount - refunding.refunded) / 100}
            />
          </Field>
          <ConfirmFields slug={studio.slug} idPrefix="refund" />
          <Button type="submit" variant="danger" disabled={refund.isPending}>
            Refund
          </Button>
          <FormError message={errorText(refund.error)} />
        </form>
      ) : null}
      {refund.data ? (
        <p role="status" className="text-sm text-fg-2">
          Refund of {money(refund.data.refund.amount, 'usd')} is {refund.data.refund.status}.
        </p>
      ) : null}
    </div>
  );
}

function AccessTab({ csrfToken }: { csrfToken: string }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'access'] });
  const access = useQuery({
    queryKey: ['admin', 'access'],
    queryFn: () => apiFetch<AccessData>('/admin/access'),
  });
  const [studioQuery, setStudioQuery] = useState('');
  const studios = useQuery({
    queryKey: ['admin', 'invite-studios', studioQuery],
    queryFn: async () =>
      (
        await apiFetch<{ items: StudioRow[] }>(
          `/admin/studios?q=${encodeURIComponent(studioQuery)}`,
        )
      ).items,
  });
  const [inviteForm, setInviteForm] = useState(false);
  const toggle = useMutation({
    mutationFn: (body: { enabled: boolean; reason: string }) =>
      apiFetch<void>('/admin/access/invite-only', { method: 'PUT', body, csrfToken }),
    onSuccess: () => {
      setInviteForm(false);
      void refresh();
    },
  });
  const create = useMutation({
    mutationFn: (body: {
      label: string;
      email: string | null;
      maxUses: number;
      credits: number;
      orgId: string | null;
      role: string;
      expiresInDays: number | null;
    }) =>
      apiFetch<{ id: string; code: string; link: string }>('/admin/access/invites', {
        method: 'POST',
        body,
        csrfToken,
      }),
    onSuccess: refresh,
  });
  const revoke = useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/admin/access/invites/${id}/revoke`, { method: 'POST', csrfToken }),
    onSuccess: refresh,
  });
  const toast = useToast();
  const confirm = useConfirm();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const revokeMany = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch<AdminRevokeAccessInvitesResponse>('/admin/access/invites/revoke', {
        method: 'POST',
        body: { ids },
        csrfToken,
      }),
    onSuccess: (result) => {
      setPicked(new Set());
      void refresh();
      const skipped = result.skipped.length;
      toast.success(
        `Turned off ${result.revoked.length} ${result.revoked.length === 1 ? 'invite' : 'invites'}`,
        skipped > 0
          ? `${skipped} could not be turned off (already off, used up or expired).`
          : undefined,
      );
    },
    onError: (error) => toast.fromError(error, 'Couldn’t turn off the invites'),
  });
  const reject = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch<void>(`/admin/referrals/${id}/reject`, {
        method: 'POST',
        body: { reason },
        csrfToken,
      }),
    onSuccess: refresh,
  });
  const codeSwitch = useMutation({
    mutationFn: ({ id, disabled, reason }: { id: string; disabled: boolean; reason: string }) =>
      apiFetch<void>(`/admin/referral-codes/${id}`, {
        method: 'PUT',
        body: { disabled, reason },
        csrfToken,
      }),
    onSuccess: refresh,
  });
  if (!access.data) return <p className="text-sm text-fg-3">Loading…</p>;
  const { inviteOnly, invites, referrals } = access.data;

  const activeIds = invites.filter((row) => row.active).map((row) => row.id);
  const chosen = activeIds.filter((id) => picked.has(id));
  const allChosen = activeIds.length > 0 && chosen.length === activeIds.length;
  async function onRevokeMany() {
    const count = chosen.length;
    const ok = await confirm({
      title: `Turn off ${count} ${count === 1 ? 'invite' : 'invites'}?`,
      description: 'Nobody will be able to sign up with these codes. This can’t be undone.',
      confirmLabel: `Turn off ${count}`,
      tone: 'danger',
    });
    if (ok) revokeMany.mutate(chosen);
  }

  function onToggle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = formText(new FormData(event.currentTarget), 'reason').trim();
    toggle.mutate({ enabled: !inviteOnly, reason });
  }
  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const days = formText(form, 'days');
    const email = formText(form, 'email').trim();
    create.mutate({
      label: formText(form, 'label'),
      email: email || null,
      maxUses: Number(formText(form, 'maxUses') || 1),
      credits: Number(formText(form, 'credits') || 0),
      orgId: formText(form, 'orgId') || null,
      role: formText(form, 'role') || 'DEVELOPER',
      expiresInDays: days ? Number(days) : null,
    });
  }

  return (
    <div className="space-y-6">
      <Panel
        title="Who can sign up"
        actions={
          inviteForm ? null : (
            <Button
              size="sm"
              variant={inviteOnly ? 'secondary' : 'primary'}
              onClick={() => setInviteForm(true)}
            >
              {inviteOnly ? 'Open sign-up' : 'Make invite-only'}
            </Button>
          )
        }
      >
        <p className="text-sm text-fg-2">
          {inviteOnly
            ? 'Invite-only. New accounts need a valid invite code with uses remaining created below. Existing accounts are not affected.'
            : 'Open. Anyone can create an account; referral codes still count.'}
        </p>
        {inviteForm ? (
          <form onSubmit={onToggle} className="mt-4 space-y-3 rounded-md border border-line p-4">
            <p className="text-sm text-fg-2">
              {inviteOnly
                ? 'Open sign-up to everyone again? Existing accounts are unchanged.'
                : 'Make sign-up invite-only? New accounts will need a valid, unused invite code.'}
            </p>
            <Field
              label="Reason (at least 8 characters; goes in the audit log)"
              htmlFor="invite-only-reason"
            >
              <Input
                id="invite-only-reason"
                name="reason"
                required
                minLength={8}
                maxLength={200}
                placeholder="Closed beta for the first testers"
                autoFocus
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" variant="primary" disabled={toggle.isPending}>
                {inviteOnly ? 'Open sign-up' : 'Make invite-only'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setInviteForm(false)}
                disabled={toggle.isPending}
              >
                Cancel
              </Button>
            </div>
            <FormError message={errorText(toggle.error)} />
          </form>
        ) : (
          <FormError message={errorText(toggle.error)} />
        )}
      </Panel>
      <Panel
        title="New invite"
        description="Share the link in a DM or Discord. Nothing is emailed from here."
      >
        <form onSubmit={onCreate} className="grid gap-3 sm:grid-cols-2">
          <Field label="Label (who it's for)" htmlFor="invite-label">
            <Input id="invite-label" name="label" required minLength={2} maxLength={100} />
          </Field>
          <Field label="Only for this email (optional)" htmlFor="invite-email">
            <Input id="invite-email" name="email" type="email" />
          </Field>
          <Field label="How many people can sign up with this" htmlFor="invite-uses">
            <Input
              id="invite-uses"
              name="maxUses"
              type="number"
              min={1}
              max={10000}
              required
              defaultValue={1}
            />
          </Field>
          <Field label="Credits to include per person (optional)" htmlFor="invite-credits">
            <Input id="invite-credits" name="credits" type="number" min={0} max={1000000} />
          </Field>
          <p className="text-xs text-fg-3 sm:col-span-2">
            Default: one person can create an account. Credits are granted when the eligible studio
            opens billing and expire 90 days after that grant.
          </p>
          <div className="sm:col-span-2">
            <Field label="Find a target studio (optional)" htmlFor="invite-studio-search">
              <Input
                id="invite-studio-search"
                value={studioQuery}
                onChange={(event) => setStudioQuery(event.target.value)}
                placeholder="Search studios by name"
              />
            </Field>
          </div>
          <Field label="Studio to join (optional)" htmlFor="invite-org">
            <Select id="invite-org" name="orgId" defaultValue="">
              <option value="">Account access only</option>
              {(studios.data ?? []).map((studio) => (
                <option key={studio.id} value={studio.id}>
                  {studio.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Role in that studio" htmlFor="invite-role">
            <Select id="invite-role" name="role" defaultValue="DEVELOPER">
              <option value="ADMIN">Admin</option>
              <option value="PROJECT_MANAGER">Project manager</option>
              <option value="DEVELOPER">Developer</option>
              <option value="ANALYST">Analyst</option>
              <option value="VIEWER">Viewer</option>
            </Select>
          </Field>
          <p className="text-xs text-fg-3 sm:col-span-2">
            The role applies only when a target studio is chosen. Included credits go to that
            studio; account-only invites credit one studio the person owns.
          </p>
          <Field label="Expires after (days, optional)" htmlFor="invite-days">
            <Input id="invite-days" name="days" type="number" min={1} max={365} defaultValue={14} />
          </Field>
          <div className="sm:col-span-2">
            <Button type="submit" variant="primary" disabled={create.isPending}>
              Create invite
            </Button>
          </div>
        </form>
        <FormError message={errorText(create.error)} />
        {create.data ? (
          <div className="mt-4 space-y-2">
            <p className="text-sm text-fg-2">
              Copy it now. It is stored hashed and won’t be shown again.
            </p>
            <CopyBlock value={create.data.link} label="invite link" />
            <CopyBlock value={create.data.code} label="invite code" />
          </div>
        ) : null}
      </Panel>
      <Panel title="Invites" bodyClassName="relative overflow-x-auto p-0">
        {activeIds.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2 text-sm">
            <label className="flex items-center gap-2.5 text-fg-2">
              <input
                type="checkbox"
                checked={allChosen}
                onChange={(event) =>
                  setPicked(event.target.checked ? new Set(activeIds) : new Set())
                }
                className="size-3.5 accent-[var(--color-accent)]"
              />
              Select all active on this page
            </label>
            <Button
              size="sm"
              variant="danger"
              disabled={chosen.length === 0 || revokeMany.isPending}
              onClick={() => void onRevokeMany()}
            >
              Turn off selected{chosen.length > 0 ? ` (${chosen.length})` : ''}
            </Button>
          </div>
        ) : null}
        <table className="w-full text-left text-sm">
          <tbody>
            {invites.length === 0 ? (
              <tr>
                <td className="px-4 py-3 text-fg-3">No invites yet.</td>
              </tr>
            ) : null}
            {invites.map((row) => (
              <tr key={row.id} className="border-t border-line first:border-t-0">
                <td className="w-8 py-2 pl-4">
                  {row.active ? (
                    <input
                      type="checkbox"
                      aria-label={`Select invite ${row.prefix}`}
                      checked={picked.has(row.id)}
                      onChange={(event) =>
                        setPicked((prev) => {
                          const next = new Set(prev);
                          if (event.target.checked) next.add(row.id);
                          else next.delete(row.id);
                          return next;
                        })
                      }
                      className="size-3.5 accent-[var(--color-accent)]"
                    />
                  ) : null}
                </td>
                <td className="px-4 py-2">
                  {row.prefix}… <span className="text-fg-3">{row.label}</span>
                  {row.email ? <span className="text-fg-3"> · {row.email}</span> : null}
                  {row.orgId ? (
                    <span className="text-xs text-fg-3">
                      {' '}
                      · Joins studio as {row.role.toLowerCase().replaceAll('_', ' ')}
                    </span>
                  ) : null}
                  {!row.active ? (
                    <Tag className="ml-2">
                      {row.revoked
                        ? 'Off'
                        : row.expiresAt && Date.parse(row.expiresAt) <= Date.now()
                          ? 'Expired'
                          : 'Used up'}
                    </Tag>
                  ) : null}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {row.uses}/{row.maxUses} people
                  {row.credits > 0 ? ` · ${row.credits} credits/person` : ''}
                </td>
                <td className="px-4 py-2 text-right">
                  {row.active ? (
                    <Button size="sm" variant="ghost" onClick={() => revoke.mutate(row.id)}>
                      Turn off
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel
        title="Referrals"
        description="Rewards pay out after the new studio’s first payment has stood for 14 days."
        bodyClassName="p-0"
      >
        <FormError message={errorText(reject.error) ?? errorText(codeSwitch.error)} />
        <table className="w-full text-left text-sm">
          <tbody>
            {referrals.length === 0 ? (
              <tr>
                <td className="px-4 py-3 text-fg-3">No referrals yet.</td>
              </tr>
            ) : null}
            {referrals.map((row) => (
              <tr key={row.id} className="border-t border-line first:border-t-0">
                <td className="px-4 py-2">
                  {row.referrer} <span className="text-fg-3">invited</span> {row.referred}
                  <span className="text-fg-3"> · {row.code}</span>
                  {row.codeDisabled ? <Tag className="ml-2">Code off</Tag> : null}
                </td>
                <td className="px-4 py-2 text-fg-2">
                  {row.status.toLowerCase()}
                  {row.status === 'QUALIFIED' && row.payableAt
                    ? ` · pays ${formatDateTime(row.payableAt)}`
                    : ''}
                  {row.note ? ` · ${row.note}` : ''}
                </td>
                <td className="px-4 py-2 text-right whitespace-nowrap">
                  {row.status === 'PENDING' || row.status === 'QUALIFIED' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const reason = window.prompt('Stop this referral from paying out? Reason:');
                        if (reason) reject.mutate({ id: row.id, reason });
                      }}
                    >
                      Reject
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const reason = window.prompt(
                        row.codeDisabled
                          ? `Turn ${row.code} back on? Reason:`
                          : `Turn off ${row.code}? New sign-ups can't use it. Reason:`,
                      );
                      if (reason) {
                        codeSwitch.mutate({ id: row.codeId, disabled: !row.codeDisabled, reason });
                      }
                    }}
                  >
                    {row.codeDisabled ? 'Code on' : 'Code off'}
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

function UsersTab({ csrfToken }: { csrfToken: string }) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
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
        ? `Ban ${row.email}? They are signed out everywhere and cannot sign in. Nothing they made is deleted. Reason:`
        : `Lift the ban on ${row.email}? Reason:`,
    );
    if (reason) suspend.mutate({ id: row.id, suspended, reason });
  }

  function kick(row: UserRow) {
    const reason = window.prompt(
      `Sign ${row.email} out of every session? They can sign in again. Reason:`,
    );
    if (!reason) return;
    setActionError(null);
    apiFetch<void>(`/admin/users/${row.id}/kick`, {
      method: 'POST',
      body: { reason },
      csrfToken,
    })
      .then(() => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }))
      .catch((error: unknown) => setActionError(errorText(error)));
  }

  function erase(row: UserRow) {
    const reason = window.prompt(
      `Delete ${row.email} and their personal data? Roblox connections they granted are revoked. Reason:`,
    );
    if (!reason) return;
    const confirmEmail = window.prompt(`Type ${row.email} to confirm.`);
    if (!confirmEmail) return;
    setActionError(null);
    apiFetch<{ connectionsRevoked: number }>(`/admin/users/${row.id}/deletion`, {
      method: 'POST',
      body: { reason, confirmEmail },
      csrfToken,
    })
      .then(() => queryClient.invalidateQueries({ queryKey: ['admin'] }))
      .catch((error: unknown) => setActionError(errorText(error)));
  }

  return (
    <div className="space-y-4">
      <SearchBox label="Email or name" onSearch={setQ} />
      <FormError message={errorText(suspend.error) ?? actionError} />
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
                  <button
                    type="button"
                    className="text-left underline-offset-4 hover:underline"
                    aria-pressed={openId === row.id}
                    onClick={() => setOpenId(openId === row.id ? null : row.id)}
                  >
                    {row.displayName}
                  </button>{' '}
                  <span className="text-fg-3">{row.email}</span>
                  {row.isAdmin ? <Tag className="ml-2">Admin</Tag> : null}
                </td>
                <td className="px-4 py-2 text-fg-2">
                  {row.status.toLowerCase()}
                  {row.emailVerified ? ' · verified' : ' · unverified'}
                  {row.twoStep ? ' · two-step' : ''}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{row.studios}</td>
                <td className="px-4 py-2 text-right">
                  {row.isAdmin || row.deleted ? null : (
                    <span className="inline-flex flex-wrap justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => act(row)}>
                        {row.status === 'DISABLED' ? 'Unban' : 'Ban'}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => kick(row)}>
                        Kick
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setOpenId(row.id)}>
                        Sessions
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => erase(row)}>
                        Delete
                      </Button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      {openId ? <UserSessions userId={openId} csrfToken={csrfToken} /> : null}
      {openId ? <UserPanel id={openId} csrfToken={csrfToken} /> : null}
      <IpBans csrfToken={csrfToken} />
    </div>
  );
}

function UserSessions({ userId, csrfToken }: { userId: string; csrfToken: string }) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ['admin', 'user', userId],
    queryFn: () =>
      apiFetch<{
        email: string;
        sessions: {
          id: string;
          lastSeenAt: string;
          ipAddress: string | null;
          userAgent: string | null;
          device: string | null;
        }[];
      }>(`/admin/users/${userId}`),
  });
  const banDevice = useMutation({
    mutationFn: (sessionId: string) => {
      const reason = window.prompt(
        'Ban this browser profile? It is a random id stored in that browser, not a hardware id. Another browser or clearing site data is not covered. Reason:',
      );
      if (!reason) return Promise.resolve();
      return apiFetch<void>(`/admin/users/${userId}/sessions/${sessionId}/device-ban`, {
        method: 'POST',
        body: { reason },
        csrfToken,
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
  const send = useMutation({
    mutationFn: (body: { title: string; body: string; reason: string }) =>
      apiFetch<void>(`/admin/users/${userId}/message`, { method: 'POST', body, csrfToken }),
  });
  if (!detail.data) return <p className="text-sm text-fg-3">Loading sessions…</p>;
  return (
    <Panel
      title={`Sessions for ${detail.data.email}`}
      description="A browser id is not a hardware id. Browsers cannot read a machine id. The id is random, stored in that browser, and changes if they clear site data, use a private window, or switch browsers. An IP ban can hit everyone on a shared network and miss someone whose address changes."
    >
      <ul className="space-y-2 text-sm">
        {detail.data.sessions.length === 0 ? (
          <li className="text-fg-3">No open sessions.</li>
        ) : null}
        {detail.data.sessions.map((session) => (
          <li key={session.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 text-fg-2">
              {session.ipAddress ?? 'No IP'} · browser {session.device ?? 'not recorded'} ·{' '}
              {formatDateTime(session.lastSeenAt)}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={!session.device || banDevice.isPending}
              onClick={() => banDevice.mutate(session.id)}
            >
              Ban browser
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          send.mutate({
            title: formText(form, 'title'),
            body: formText(form, 'body'),
            reason: formText(form, 'reason'),
          });
        }}
      >
        <p className="text-sm font-medium">Message this person</p>
        <Field label="Title" htmlFor="msg-title">
          <Input id="msg-title" name="title" required maxLength={140} />
        </Field>
        <Field label="Message" htmlFor="msg-body">
          <Input id="msg-body" name="body" required maxLength={4000} />
        </Field>
        <Field label="Reason" htmlFor="msg-reason">
          <Input id="msg-reason" name="reason" required minLength={8} maxLength={200} />
        </Field>
        <Button type="submit" disabled={send.isPending}>
          Send to inbox
        </Button>
        <FormError message={errorText(send.error) ?? errorText(banDevice.error)} />
        {send.isSuccess ? <p className="text-sm text-fg-3">Sent.</p> : null}
      </form>
    </Panel>
  );
}

function IpBans({ csrfToken }: { csrfToken: string }) {
  const queryClient = useQueryClient();
  const bans = useQuery({
    queryKey: ['admin', 'bans'],
    queryFn: async () =>
      (
        await apiFetch<{
          items: {
            id: string;
            kind: string;
            subject: string;
            reason: string;
            expiresAt: string | null;
          }[];
        }>('/admin/bans')
      ).items,
  });
  const add = useMutation({
    mutationFn: (body: { ip: string; reason: string; expiresInDays: number | null }) =>
      apiFetch<void>('/admin/bans/ip', { method: 'POST', body, csrfToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'bans'] }),
  });
  const lift = useMutation({
    mutationFn: (id: string) => {
      const reason = window.prompt('Lift this ban? Reason:');
      if (!reason) return Promise.resolve();
      return apiFetch<void>(`/admin/bans/${id}/lift`, {
        method: 'POST',
        body: { reason },
        csrfToken,
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <Panel
      title="Bans"
      description="Account bans are the Ban button on a person. An IP ban blocks sign-in from that address only. Copy it from their session. Shared networks, mobile carriers and VPNs mean it can affect other people, or stop matching when their address changes."
    >
      <form
        className="mb-4 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const days = formText(form, 'days');
          add.mutate({
            ip: formText(form, 'ip'),
            reason: formText(form, 'reason'),
            expiresInDays: days ? Number(days) : null,
          });
        }}
      >
        <Field label="IP address" htmlFor="ban-ip">
          <Input id="ban-ip" name="ip" required />
        </Field>
        <Field label="Reason" htmlFor="ban-reason">
          <Input id="ban-reason" name="reason" required minLength={8} />
        </Field>
        <Field label="Days, or blank" htmlFor="ban-days">
          <Input id="ban-days" name="days" type="number" min={1} max={3650} />
        </Field>
        <Button type="submit" disabled={add.isPending}>
          Ban IP
        </Button>
      </form>
      <FormError message={errorText(add.error) ?? errorText(lift.error)} />
      <ul className="space-y-1 text-sm">
        {(bans.data ?? []).map((ban) => (
          <li key={ban.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {ban.kind.toLowerCase()} · {ban.subject} · {ban.reason}
              {ban.expiresAt ? ` · until ${formatDateTime(ban.expiresAt)}` : ''}
            </span>
            <Button size="sm" variant="ghost" onClick={() => lift.mutate(ban.id)}>
              Lift
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function AnswerFeedbackReview() {
  const [filter, setFilter] = useState<'all' | 'up' | 'down'>('all');
  const feedback = useQuery({
    queryKey: ['admin', 'ai', 'answer-feedback', filter],
    queryFn: async () =>
      (
        await apiFetch<{ items: AnswerFeedbackRow[] }>(
          `/admin/ai/answer-feedback?rating=${filter}&limit=50`,
        )
      ).items,
  });
  return (
    <Panel
      title="Answer feedback"
      description="Thumbs members left on conversation answers, with the prompt, response and tool calls from that turn."
      actions={
        <select
          className="field-select rounded-md bg-bg-subtle px-2 py-1 text-xs hairline"
          value={filter}
          onChange={(event) => setFilter(event.target.value as 'all' | 'up' | 'down')}
        >
          <option value="all">All</option>
          <option value="up">Thumbs up</option>
          <option value="down">Thumbs down</option>
        </select>
      }
    >
      {!feedback.data ? <p className="text-sm text-fg-3">Loading…</p> : null}
      {feedback.data?.length === 0 ? <p className="text-sm text-fg-3">None yet.</p> : null}
      <ul className="space-y-4 text-sm">
        {(feedback.data ?? []).map((row) => (
          <li key={row.id} className="rounded-md bg-bg-subtle p-3 hairline">
            <p className="text-2xs text-fg-3">
              {formatDateTime(row.createdAt)} · /{row.studio} · {row.member}
              {row.model ? ` · ${row.model}` : ''} · {row.rating === 1 ? 'up' : 'down'}
            </p>
            {row.comment ? <p className="mt-1 text-fg-2">Comment: {row.comment}</p> : null}
            <details className="mt-2">
              <summary className="cursor-pointer text-xs text-fg-3">Turn transcript</summary>
              <div className="mt-2 space-y-2 text-xs">
                <p>
                  <span className="text-fg-3">Prompt</span>
                  <br />
                  <span className="whitespace-pre-wrap text-fg">
                    {row.transcript.prompt || '—'}
                  </span>
                </p>
                <p>
                  <span className="text-fg-3">Response</span>
                  <br />
                  <span className="whitespace-pre-wrap text-fg">
                    {row.transcript.response || '—'}
                  </span>
                </p>
                {row.transcript.toolCalls.length > 0 ? (
                  <ul className="space-y-1">
                    <li className="text-fg-3">Tool calls</li>
                    {row.transcript.toolCalls.map((call, index) => (
                      <li key={index} className="pl-2 text-fg-2">
                        {call.name}
                        {call.decision ? ` · ${call.decision}` : ''}
                        {call.isError ? ' · error' : ''}
                        {call.outputSummary ? ` — ${call.outputSummary}` : ''}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </Panel>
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
          Hosted AI is {enabled ? 'on' : 'paused'}. Tasks, updates, LiveOps and connected AI tools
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
      <AnswerFeedbackReview />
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
          <Field label="Maximum studios that can redeem this (once per studio)" htmlFor="code-uses">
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
      <Panel bodyClassName="relative overflow-x-auto p-0">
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
                  {row.uses}/{row.maxUses} studios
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
