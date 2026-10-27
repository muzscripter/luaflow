'use client';

import type { BillingOverviewDto, MeterPurposeDto } from '@luaflow/contracts';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { CopyButton } from '@/components/ui/copy-field';
import { Panel, Tag } from '@/components/ui/misc';
import { ApiError } from '@/lib/api';
import {
  useBillingLedger,
  useBillingMutations,
  useBillingOverview,
  useBillingUsage,
  useCreateReferral,
  useMyReferral,
} from '@/lib/billing';
import { formatDateTime, formatNumber } from '@/lib/format';
import { formText } from '@/lib/form';

const PLAN_NAMES: Record<string, string> = {
  FREE: 'Free',
  CREATOR: 'Creator',
  STUDIO: 'Studio',
  STUDIO_PRO: 'Studio Pro',
};

const HOLD_LABELS: Record<MeterPurposeDto, string> = {
  conversation: 'An assistant reply',
  agent_run: 'An agent run',
  assistant_run: 'An experience assistant run',
  ai_review: 'An AI script review',
  ai_fix: 'AI fix suggestions in Studio',
};

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });

const errorText = (error: unknown) => (error instanceof ApiError ? error.body.message : null);

export default function BillingPage() {
  return (
    <>
      <PageHeader
        title="Billing"
        description="Your plan, AI credits and what they were spent on."
      />
      <PageBody>
        <Suspense>
          <Billing />
        </Suspense>
      </PageBody>
    </>
  );
}

function Billing() {
  const { org } = useOrg();
  const params = useSearchParams();
  const returned = params.get('checkout') === 'returned';
  const overview = useBillingOverview(org.id, returned);
  return (
    <QueryState query={overview} permission="see billing for this studio">
      {(data) => (
        <div className="max-w-3xl space-y-6">
          {returned ? <ConfirmingNotice /> : null}
          {params.get('checkout') === 'canceled' ? (
            <p className="rounded-md bg-surface-2 px-3 py-2 text-sm text-fg-2 hairline">
              Checkout was canceled. Nothing was charged.
            </p>
          ) : null}
          <PlanPanel data={data} />
          <CreditsPanel data={data} />
          {data.payments.enabled ? <ChoosePlanPanel data={data} /> : null}
          {data.payments.enabled ? <BuyCreditsPanel data={data} /> : null}
          {data.canManage ? <SpendLimitPanel data={data} /> : null}
          {data.canManage ? <BetaCodePanel /> : null}
          <ReferralPanel />
          <UsagePanel />
          <LedgerPanel />
        </div>
      )}
    </QueryState>
  );
}

function ConfirmingNotice() {
  return (
    <p role="status" className="rounded-md bg-surface-2 px-3 py-2 text-sm text-fg-2 hairline">
      Confirming your payment with Stripe. Credits and plan changes appear here once Stripe confirms
      it, usually within a minute.
    </p>
  );
}

function statusLine(data: BillingOverviewDto): string {
  if (data.frozen)
    return 'Hosted AI is on hold for this studio. Your data and work are unaffected.';
  switch (data.status) {
    case 'TRIALING':
      return data.trialEndsAt
        ? `Free trial until ${shortDate(data.trialEndsAt)}. Your card is charged then unless you cancel.`
        : 'Free trial.';
    case 'ACTIVE':
      return data.cancelAtPeriodEnd
        ? `Cancels on ${shortDate(data.periodEnd)}. You keep the plan until then.`
        : `Renews on ${shortDate(data.periodEnd)}.`;
    case 'PAST_DUE':
      return data.graceEndsAt
        ? `The last payment failed. The plan stays on until ${shortDate(data.graceEndsAt)} while you update your card.`
        : 'The last payment failed. Update your card to keep the plan.';
    case 'CANCELED':
      return 'The subscription ended. The studio is on the Free plan.';
    default:
      return `Included credits reset on ${shortDate(data.periodEnd)}.`;
  }
}

function PlanPanel({ data }: { data: BillingOverviewDto }) {
  const { org, csrfToken } = useOrg();
  const { portal } = useBillingMutations(org.id, csrfToken);
  const plan = data.plans.find((candidate) => candidate.id === data.effectivePlan);
  return (
    <Panel
      title="Current plan"
      actions={
        data.payments.mode === 'test' ? (
          <Tag title="Stripe test mode: no real card is charged">Test payments</Tag>
        ) : null
      }
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-display text-3xl font-semibold">{PLAN_NAMES[data.effectivePlan]}</p>
          <p className="mt-1 text-sm text-fg-2">
            {plan ? `$${plan.priceUsdMonthly} a month · ` : ''}
            {formatNumber(plan?.monthlyCredits ?? 0)} included credits a month
          </p>
        </div>
        {data.canManage && data.payments.portal ? (
          <Button size="sm" onClick={() => portal.mutate()} disabled={portal.isPending}>
            Manage payment
          </Button>
        ) : null}
      </div>
      <p className="mt-3 text-sm text-fg-2">{statusLine(data)}</p>
      {!data.payments.enabled ? (
        <p className="mt-3 text-sm text-fg-3">
          Payments are not switched on yet. Your studio keeps its free monthly credits, and paid
          plans will show here when they open.
        </p>
      ) : null}
      {!data.canManage ? (
        <p className="mt-3 text-sm text-fg-3">Only the studio owner can change billing.</p>
      ) : null}
      <FormError message={errorText(portal.error)} />
    </Panel>
  );
}

function CreditsPanel({ data }: { data: BillingOverviewDto }) {
  const { balances } = data;
  const parts = [
    { label: 'Included this month', value: balances.monthly },
    { label: 'Promotional', value: balances.promo },
    { label: 'Purchased', value: balances.purchased },
    { label: 'Held by running jobs', value: balances.held },
  ];
  return (
    <Panel
      title="AI credits"
      description="One credit is one US cent of AI usage, charged by what each job actually used."
    >
      <p className="font-display text-3xl font-semibold tabular-nums">
        {formatNumber(balances.total)}
        <span className="ml-2 text-sm font-normal text-fg-3">available</span>
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {parts.map((part) => (
          <div key={part.label}>
            <dt className="text-xs text-fg-3">{part.label}</dt>
            <dd className="mt-0.5 text-sm tabular-nums">{formatNumber(part.value)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-fg-2">
        Spent this period: {formatNumber(data.spentThisPeriod)}
        {data.monthlySpendLimit !== null
          ? ` of your ${formatNumber(data.monthlySpendLimit)} limit`
          : ''}
        . Included credits are used first, then promotional, then purchased.
      </p>
      <details className="mt-3 text-sm text-fg-2">
        <summary className="cursor-pointer text-fg-3 hover:text-fg-2">
          How much does a job cost?
        </summary>
        <ul className="mt-2 space-y-1">
          {(Object.keys(HOLD_LABELS) as MeterPurposeDto[]).map((purpose) => (
            <li key={purpose}>
              {HOLD_LABELS[purpose]} holds up to {data.holdEstimates[purpose]} credits while it
              runs. You are charged what it used and the rest comes back.
            </li>
          ))}
        </ul>
        {!data.metering ? (
          <p className="mt-2 text-fg-3">Metering is switched off on this server.</p>
        ) : null}
      </details>
    </Panel>
  );
}

function ChoosePlanPanel({ data }: { data: BillingOverviewDto }) {
  const { org, csrfToken } = useOrg();
  const { checkout } = useBillingMutations(org.id, csrfToken);
  const subscribed =
    data.status === 'TRIALING' || data.status === 'ACTIVE' || data.status === 'PAST_DUE';
  return (
    <Panel
      title="Plans"
      description={
        data.trialAvailable
          ? `Paid plans start with a ${data.terms.trialDays}-day trial with ${formatNumber(data.terms.trialCredits)} credits. A card is required; cancel any time before it ends.`
          : undefined
      }
    >
      <ul className="grid gap-3 sm:grid-cols-2">
        {data.plans
          .filter((plan) => plan.id !== 'FREE')
          .map((plan) => {
            const current = plan.id === data.plan && subscribed;
            return (
              <li key={plan.id} className="flex flex-col rounded-md bg-surface-2 p-3 hairline">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-medium">{plan.name}</p>
                  <p className="text-sm tabular-nums">${plan.priceUsdMonthly}/mo</p>
                </div>
                <p className="mt-1 text-sm text-fg-2">
                  {formatNumber(plan.monthlyCredits)} credits a month. {plan.summary}
                </p>
                <div className="mt-3">
                  {current ? (
                    <Tag>Current plan</Tag>
                  ) : data.canManage && plan.purchasable && !subscribed ? (
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={checkout.isPending}
                      onClick={() => checkout.mutate({ kind: 'plan', plan: plan.id as 'CREATOR' })}
                    >
                      {data.trialAvailable ? 'Start free trial' : `Choose ${plan.name}`}
                    </Button>
                  ) : !plan.purchasable ? (
                    <p className="text-xs text-fg-3">Not on sale yet.</p>
                  ) : null}
                </div>
              </li>
            );
          })}
      </ul>
      {subscribed && data.canManage ? (
        <p className="mt-3 text-sm text-fg-3">Switch or cancel plans from Manage payment.</p>
      ) : null}
      <div className="mt-3">
        <FormError message={errorText(checkout.error)} />
      </div>
    </Panel>
  );
}

function BuyCreditsPanel({ data }: { data: BillingOverviewDto }) {
  const { org, csrfToken } = useOrg();
  const { checkout } = useBillingMutations(org.id, csrfToken);
  return (
    <Panel
      title="Buy credits"
      description={`One-time packs. Purchased credits don't reset monthly and stay valid for ${data.terms.purchasedValidityDays} days. If a payment is refunded, its unused credits are removed.`}
    >
      <ul className="flex flex-wrap gap-3">
        {data.packs.map((pack) => (
          <li key={pack.id}>
            <Button
              size="sm"
              disabled={!data.canManage || !pack.purchasable || checkout.isPending}
              onClick={() => checkout.mutate({ kind: 'credits', pack: pack.id })}
            >
              {formatNumber(pack.credits)} credits for ${pack.priceUsd}
            </Button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-fg-3">
        There is no automatic top-up: credits are only bought when you choose to buy them.
      </p>
      <div className="mt-3">
        <FormError message={errorText(checkout.error)} />
      </div>
    </Panel>
  );
}

function SpendLimitPanel({ data }: { data: BillingOverviewDto }) {
  const { org, csrfToken } = useOrg();
  const { spendLimit } = useBillingMutations(org.id, csrfToken);
  const [saved, setSaved] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const raw = formText(new FormData(event.currentTarget), 'limit');
    const limit = raw === '' ? null : Number(raw);
    spendLimit.mutate(limit, { onSuccess: () => setSaved(true) });
  }

  return (
    <Panel
      title="Monthly spending limit"
      description="AI jobs stop starting once this many credits are spent in a billing period. Leave empty for no limit."
    >
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
        <Field label="Credits per period" htmlFor="limit">
          <Input
            id="limit"
            name="limit"
            type="number"
            min={0}
            max={1_000_000}
            step={1}
            defaultValue={data.monthlySpendLimit ?? ''}
            className="w-40"
          />
        </Field>
        <Button type="submit" size="md" disabled={spendLimit.isPending}>
          Save limit
        </Button>
        {saved ? (
          <p role="status" className="text-sm text-fg-3">
            Saved.
          </p>
        ) : null}
      </form>
      <div className="mt-3">
        <FormError message={errorText(spendLimit.error)} />
      </div>
    </Panel>
  );
}

function BetaCodePanel() {
  const { org, csrfToken } = useOrg();
  const { redeem } = useBillingMutations(org.id, csrfToken);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = formText(new FormData(form), 'code');
    redeem.mutate(code, { onSuccess: () => form.reset() });
  }

  return (
    <Panel
      title="Beta code"
      description="Codes from the ShipLua team add promotional credits. One per studio."
    >
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
        <Field label="Code" htmlFor="beta-code">
          <Input id="beta-code" name="code" autoComplete="off" required className="w-56" />
        </Field>
        <Button type="submit" disabled={redeem.isPending}>
          Redeem
        </Button>
      </form>
      {redeem.data ? (
        <p role="status" className="mt-3 text-sm text-fg-2">
          Added {formatNumber(redeem.data.credits)} credits, valid until{' '}
          {shortDate(redeem.data.expiresAt)}.
        </p>
      ) : null}
      <div className="mt-3">
        <FormError message={errorText(redeem.error)} />
      </div>
    </Panel>
  );
}

/** Each person's own referral code; rewards land in the oldest studio they own. */
function ReferralPanel() {
  const { csrfToken } = useOrg();
  const referral = useMyReferral();
  const create = useCreateReferral(csrfToken);
  const data = create.data ?? referral.data;
  if (!data) return null;
  const { rules, counts } = data;
  return (
    <Panel
      title="Invite friends"
      description={`When someone joins with your code and their studio pays for a plan or credits, you get ${formatNumber(rules.referrerCredits)} credits and they get ${formatNumber(rules.referredCredits)}. Credits arrive ${rules.holdDays} days after their payment, as long as it isn’t refunded.`}
    >
      {data.code && data.link ? (
        <div className="space-y-3">
          {data.disabled ? (
            <p className="text-sm text-fg-2">
              Your code was turned off by the ShipLua team. Contact support if this is a mistake.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-md bg-surface-2 px-3 py-1.5 font-mono text-sm text-fg hairline">
              {data.code}
            </code>
            <CopyButton value={data.code} label="referral code" />
            <span className="min-w-0 truncate text-xs text-fg-3">{data.link}</span>
            <CopyButton value={data.link} label="referral link" />
          </div>
          <p className="text-sm text-fg-2">
            {counts.signedUp === 0
              ? 'Nobody has joined with your code yet.'
              : `${formatNumber(counts.signedUp)} joined, ${formatNumber(counts.waiting)} waiting on a payment, ${formatNumber(counts.rewarded)} rewarded. You’ve earned ${formatNumber(data.creditsEarned)} credits.`}
          </p>
          <p className="text-xs text-fg-3">
            Rewards stop after {rules.maxRewardsPerReferrer} friends. Codes are for people you know;
            posting them publicly can get them turned off.
          </p>
        </div>
      ) : (
        <Button type="button" onClick={() => create.mutate()} disabled={create.isPending}>
          Get my referral code
        </Button>
      )}
      <div className="mt-3">
        <FormError message={errorText(create.error)} />
      </div>
    </Panel>
  );
}

function UsagePanel() {
  const { org } = useOrg();
  const usage = useBillingUsage(org.id);
  return (
    <Panel title="Usage, last 30 days">
      {usage.isPending ? (
        <p className="text-sm text-fg-3">Loading…</p>
      ) : usage.isError ? (
        <p className="text-sm text-fg-3">Usage could not be loaded.</p>
      ) : usage.data.events.length === 0 ? (
        <p className="text-sm text-fg-3">No hosted AI jobs have used credits yet.</p>
      ) : (
        <>
          <ul className="space-y-1 text-sm">
            {usage.data.byPurpose.map((row) => (
              <li key={row.purpose} className="flex justify-between gap-4">
                <span>
                  {row.label} <span className="text-fg-3">· {formatNumber(row.jobs)} jobs</span>
                </span>
                <span className="tabular-nums">{formatNumber(row.credits)} credits</span>
              </li>
            ))}
          </ul>
          <table className="mt-4 w-full text-left text-sm">
            <caption className="sr-only">Most recent AI jobs</caption>
            <thead className="text-xs text-fg-3">
              <tr>
                <th className="py-1 font-normal">When</th>
                <th className="py-1 font-normal">Job</th>
                <th className="py-1 text-right font-normal">Credits</th>
              </tr>
            </thead>
            <tbody>
              {usage.data.events.slice(0, 20).map((event) => (
                <tr key={event.id} className="border-t border-line">
                  <td className="py-1.5 text-fg-2">{formatDateTime(event.createdAt)}</td>
                  <td className="py-1.5">{event.label}</td>
                  <td className="py-1.5 text-right tabular-nums">{event.credits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Panel>
  );
}

const LEDGER_LABEL: Record<string, string> = {
  GRANT: 'Added',
  RESERVE: 'Held',
  RELEASE: 'Returned',
  SPEND: 'Charged',
  EXPIRE: 'Expired',
  REVOKE: 'Removed',
  ADJUST: 'Adjusted',
};

function LedgerPanel() {
  const { org } = useOrg();
  const ledger = useBillingLedger(org.id);
  return (
    <Panel title="Credit history" description="Every change to the balance, newest first.">
      {ledger.isPending ? (
        <p className="text-sm text-fg-3">Loading…</p>
      ) : ledger.isError ? (
        <p className="text-sm text-fg-3">The history could not be loaded.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Credit history</caption>
          <thead className="text-xs text-fg-3">
            <tr>
              <th className="py-1 font-normal">When</th>
              <th className="py-1 font-normal">What</th>
              <th className="py-1 text-right font-normal">Change</th>
              <th className="py-1 text-right font-normal">Balance</th>
            </tr>
          </thead>
          <tbody>
            {ledger.data.map((entry) => (
              <tr key={entry.id} className="border-t border-line align-top">
                <td className="py-1.5 whitespace-nowrap text-fg-2">
                  {formatDateTime(entry.createdAt)}
                </td>
                <td className="py-1.5">
                  {LEDGER_LABEL[entry.kind] ?? entry.kind}
                  <span className="block text-xs text-fg-3">{entry.reason}</span>
                </td>
                <td className="py-1.5 text-right tabular-nums">
                  {entry.amount > 0 ? `+${entry.amount}` : entry.amount}
                </td>
                <td className="py-1.5 text-right tabular-nums">{entry.balanceAfter}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
