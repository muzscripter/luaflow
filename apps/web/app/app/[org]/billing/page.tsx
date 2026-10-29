'use client';

import { creditUsageCsv, creditUsageWarning } from '@luaflow/contracts';
import { UpgradeButton } from '@/components/app/account-allowance';
import { AutomationControls } from '@/components/app/plan-policy-status';
import type { BillingOverviewDto, GiftCodeDto, MeterPurposeDto } from '@luaflow/contracts';
import { Check, Gift } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { pendingBetaCode, clearPendingBetaCode } from '@/components/auth/beta-code-field';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { CopyButton } from '@/components/ui/copy-field';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { Panel, Tag } from '@/components/ui/misc';
import { PaymentMethodsList, PlanSummary, shortDate } from '@/components/billing/plan-summary';
import { ApiError } from '@/lib/api';
import {
  useBillingLedger,
  useBillingMutations,
  useBillingOverview,
  useBillingUsage,
  useCreateReferral,
  useGifts,
  useMyReferral,
} from '@/lib/billing';
import { formatDateTime, formatNumber } from '@/lib/format';
import { formText } from '@/lib/form';
import { cn } from '@/lib/cn';

const HOLD_LABELS: Record<MeterPurposeDto, string> = {
  conversation: 'An assistant reply',
  agent_run: 'An agent run',
  assistant_run: 'An experience assistant run',
  ai_review: 'An AI script review',
  ai_fix: 'AI fix suggestions in Studio',
  cli_chat: 'A shiplua chat turn',
};

const errorText = (error: unknown) => (error instanceof ApiError ? error.body.message : null);

export default function BillingPage() {
  return (
    <>
      <PageHeader
        title="Plan and billing"
        help={{
          title: 'Plan and billing',
          body: 'The studio plan, included credits, and payments. Cards stay with Stripe.',
          href: '/docs/what-shiplua-does',
        }}
        description="Your plan, AI credits, what they were spent on, payments and gifts."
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
  const usageTab = params.get('tab') === 'usage';
  const returned = params.get('checkout') === 'returned';
  const overview = useBillingOverview(org.id, returned);
  return (
    <QueryState query={overview} permission="see billing for this studio">
      {(data) => (
        <div className="space-y-6">
          {returned ? <ConfirmingNotice /> : null}
          {params.get('checkout') === 'canceled' ? (
            <p className="rounded-md bg-surface-2 px-3 py-2 text-sm text-fg-2 hairline">
              Checkout was canceled. Nothing was charged.
            </p>
          ) : null}
          {params.get('gift') === 'returned' ? (
            <p
              role="status"
              className="rounded-md bg-surface-2 px-3 py-2 text-sm text-fg-2 hairline"
            >
              Confirming your gift with Stripe. The code appears under Gifts once Stripe confirms
              the payment, usually within a minute.
            </p>
          ) : null}
          <nav aria-label="Billing sections" className="flex gap-4 text-sm">
            <a
              href="?tab=plan"
              aria-current={!usageTab ? 'page' : undefined}
              className="underline underline-offset-4"
            >
              Plan and billing
            </a>
            <a
              href="?tab=usage"
              aria-current={usageTab ? 'page' : undefined}
              className="underline underline-offset-4"
            >
              Credit usage
            </a>
          </nav>
          {usageTab ? (
            <>
              <CreditsPanel data={data} />
              <UsagePanel />
              <LedgerPanel />
            </>
          ) : (
            <>
              <PlanPanel data={data} />
              {data.canManage && data.payments.enabled ? <PaymentMethodsPanel data={data} /> : null}
              <ChoosePlanPanel data={data} />
              <CreditsPanel data={data} />
              {data.payments.enabled ? <BuyCreditsPanel data={data} /> : null}
              {data.canManage && data.gifts.enabled ? (
                <GiftsPanel data={data} confirming={params.get('gift') === 'returned'} />
              ) : null}
              {data.canManage ? <RedeemPanel data={data} /> : null}
              <ReferralPanel />
              {data.canManage ? <SpendLimitPanel data={data} /> : null}
              <AutomationControls />
            </>
          )}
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

function PlanPanel({ data }: { data: BillingOverviewDto }) {
  const { org, csrfToken } = useOrg();
  const { portal } = useBillingMutations(org.id, csrfToken);
  return (
    <Panel
      title="Current plan"
      actions={
        data.canManage && data.payments.portal ? (
          <Button size="sm" onClick={() => portal.mutate()} disabled={portal.isPending}>
            Manage payment
          </Button>
        ) : null
      }
    >
      <PlanSummary data={data} />
      {data.status === 'PAST_DUE' && data.graceEndsAt ? (
        <p className="mt-3 text-sm text-warn">
          The plan stays on until {shortDate(data.graceEndsAt)} while you update your card.
        </p>
      ) : null}
      {!data.payments.enabled ? (
        <p className="mt-3 text-sm text-fg-3">
          Payments are not switched on yet. Your studio keeps its free monthly credits, and paid
          plans can be bought here when they open.
        </p>
      ) : null}
      {!data.canManage ? (
        <p className="mt-3 text-sm text-fg-3">Only the studio owner can change billing.</p>
      ) : null}
      <FormError message={errorText(portal.error)} />
    </Panel>
  );
}

function PaymentMethodsPanel({ data }: { data: BillingOverviewDto }) {
  const { org, csrfToken } = useOrg();
  const { portal } = useBillingMutations(org.id, csrfToken);
  return (
    <Panel
      title="Payment methods"
      description="Cards are kept by Stripe; shipLua never sees or stores the full number."
      actions={
        data.payments.portal ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => portal.mutate()}
            disabled={portal.isPending}
          >
            Add or change
          </Button>
        ) : null
      }
    >
      <PaymentMethodsList orgId={org.id} enabled />
    </Panel>
  );
}

function CreditsPanel({ data }: { data: BillingOverviewDto }) {
  const { balances } = data;
  const allowance = data.plans.find((plan) => plan.id === data.effectivePlan)?.monthlyCredits ?? 0;
  const warning = data.staffAccess
    ? null
    : creditUsageWarning(balances.total, data.spentThisPeriod, allowance);
  const parts = [
    { label: 'Included this month', value: balances.monthly },
    { label: 'Promotional', value: balances.promo },
    { label: 'Purchased', value: balances.purchased },
    { label: 'Held by running jobs', value: balances.held },
  ];
  return (
    <Panel
      title="AI credits"
      description="Credits pay only for hosted AI, metered from tokens at the configured rate. Other tools stay available at zero credits."
    >
      {warning ? (
        <div className="mb-3 space-y-2">
          <p role="status" className="text-sm text-warn">
            {warning}
          </p>
          <UpgradeButton label="Upgrade for more AI credits" />
        </div>
      ) : null}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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
        data.trialAvailable && data.payments.enabled
          ? `Paid plans start with a ${data.terms.trialDays}-day trial with ${formatNumber(data.terms.trialCredits)} credits. A card is required; cancel any time before it ends.`
          : 'What each plan includes.'
      }
    >
      <ul className="grid gap-4 md:grid-cols-2">
        {data.plans.map((plan) => {
          const current = plan.id === data.effectivePlan;
          return (
            <li
              key={plan.id}
              className={cn(
                'flex min-h-52 flex-col rounded-lg bg-surface-2 p-5 hairline',
                current && 'shadow-[inset_0_0_0_1px_rgb(47_91_255/0.5)]',
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-medium">{plan.name}</p>
                <p className="text-sm tabular-nums text-fg-2">
                  {plan.priceUsdMonthly === 0 ? 'Free' : `$${plan.priceUsdMonthly}/mo`}
                </p>
              </div>
              <p className="mt-1 text-xs text-fg-3">{plan.summary}</p>
              <ul className="mt-3 flex-1 space-y-1.5">
                {plan.highlights.map((line) => (
                  <li key={line} className="flex gap-1.5 text-sm text-fg-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
                    {line}
                  </li>
                ))}
              </ul>
              <div className="mt-3">
                {current ? (
                  <Tag>Current plan</Tag>
                ) : plan.id === 'FREE' ? null : data.canManage &&
                  plan.purchasable &&
                  !subscribed ? (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={checkout.isPending}
                    onClick={() => checkout.mutate({ kind: 'plan', plan: plan.id as 'CREATOR' })}
                  >
                    {data.trialAvailable ? 'Start free trial' : `Choose ${plan.name}`}
                  </Button>
                ) : !plan.purchasable ? (
                  <p className="text-xs text-fg-3">
                    {data.payments.enabled
                      ? 'Checkout for this plan is not ready yet.'
                      : 'Not on sale yet.'}
                  </p>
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

function RedeemPanel({ data }: { data: BillingOverviewDto }) {
  const { org, csrfToken } = useOrg();
  const { redeem } = useBillingMutations(org.id, csrfToken);
  const [savedCode, setSavedCode] = useState('');
  useEffect(() => {
    setSavedCode(pendingBetaCode());
    if (window.location.hash === '#redeem') document.getElementById('redeem')?.scrollIntoView();
  }, []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = formText(new FormData(form), 'code');
    redeem.mutate(code, {
      onSuccess: () => {
        form.reset();
        setSavedCode('');
        clearPendingBetaCode();
      },
    });
  }

  const result = redeem.data;
  return (
    <Panel
      title={
        <span id="redeem" className="scroll-mt-24">
          Redeem a code
        </span>
      }
      description="Gift codes (GIFT-…) add a plan or credits. Voucher and beta codes from the shipLua team add promotional credits, one per studio."
    >
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
        <Field label="Code" htmlFor="redeem-code">
          <Input
            key={savedCode}
            defaultValue={savedCode}
            id="redeem-code"
            name="code"
            autoComplete="off"
            required
            className="w-56"
          />
        </Field>
        <Button type="submit" disabled={redeem.isPending}>
          Redeem
        </Button>
      </form>
      {result ? (
        <p role="status" className="mt-3 text-sm text-fg-2">
          {result.kind === 'plan'
            ? `This studio is on ${data.plans.find((plan) => plan.id === result.plan)?.name ?? result.plan} until ${shortDate(result.until)}.`
            : `Added ${formatNumber(result.credits)} credits, valid until ${shortDate(result.expiresAt)}.`}
        </p>
      ) : null}
      <div className="mt-3">
        <FormError message={errorText(redeem.error)} />
      </div>
    </Panel>
  );
}

const GIFT_STATUS: Record<GiftCodeDto['status'], string> = {
  PENDING: 'Waiting for payment',
  PAID: 'Ready to share',
  REDEEMED: 'Redeemed',
  REVOKED: 'Refunded',
};

function giftLabel(gift: GiftCodeDto, plans: BillingOverviewDto['plans']): string {
  return gift.kind === 'PLAN' && gift.plan
    ? `${plans.find((plan) => plan.id === gift.plan)?.name ?? gift.plan}, ${gift.months} month${gift.months === 1 ? '' : 's'}`
    : `${formatNumber(gift.credits ?? 0)} credits`;
}

/** Buy a plan or credits for someone else; the code is theirs to redeem in their own studio. */
function GiftsPanel({ data, confirming }: { data: BillingOverviewDto; confirming: boolean }) {
  const { org, csrfToken } = useOrg();
  const { giftCheckout } = useBillingMutations(org.id, csrfToken);
  const gifts = useGifts(org.id, true, confirming);
  const paidPlans = data.plans.filter((plan) => plan.id !== 'FREE');
  const [choice, setChoice] = useState<string>(`plan:${paidPlans[0]?.id ?? 'CREATOR'}`);
  const [months, setMonths] = useState<number>(data.gifts.months[0] ?? 1);
  const [kind, value] = choice.split(':') as ['plan' | 'credits', string];
  const price =
    kind === 'plan'
      ? (paidPlans.find((plan) => plan.id === value)?.priceUsdMonthly ?? 0) * months
      : (data.packs.find((pack) => pack.id === value)?.priceUsd ?? 0);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = formText(new FormData(event.currentTarget), 'message') || undefined;
    giftCheckout.mutate(
      kind === 'plan'
        ? { kind: 'plan', plan: value as 'CREATOR', months: months as 1, message }
        : { kind: 'credits', pack: value as 'credits_1000', message },
    );
  }

  return (
    <Panel
      title={
        <span id="gifts" className="flex items-center gap-1.5">
          <Gift className="size-3.5 text-accent" aria-hidden />
          Gifts
        </span>
      }
      description="Buy a plan or credits for another developer. You get a code to send them; they redeem it in their studio. A plan gift needs no card from them and never renews."
    >
      <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <Field label="Gift" htmlFor="gift-choice">
          <Select
            id="gift-choice"
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
          >
            {paidPlans.map((plan) => (
              <option key={plan.id} value={`plan:${plan.id}`}>
                {plan.name} plan
              </option>
            ))}
            {data.packs.map((pack) => (
              <option key={pack.id} value={`credits:${pack.id}`}>
                {formatNumber(pack.credits)} AI credits
              </option>
            ))}
          </Select>
        </Field>
        {kind === 'plan' ? (
          <Field label="Length" htmlFor="gift-months">
            <Select
              id="gift-months"
              value={months}
              onChange={(event) => setMonths(Number(event.target.value))}
            >
              {data.gifts.months.map((count) => (
                <option key={count} value={count}>
                  {count} month{count === 1 ? '' : 's'}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <span aria-hidden />
        )}
        <Button type="submit" variant="primary" disabled={giftCheckout.isPending}>
          Buy for ${formatNumber(price)}
        </Button>
        <div className="sm:col-span-3">
          <Field label="Note for them (optional)" htmlFor="gift-message">
            <Input id="gift-message" name="message" maxLength={200} autoComplete="off" />
          </Field>
        </div>
      </form>
      <div className="mt-3">
        <FormError message={errorText(giftCheckout.error)} />
      </div>
      {gifts.data && gifts.data.length > 0 ? (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {gifts.data.map((gift) => (
            <li key={gift.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm">{giftLabel(gift, data.plans)}</span>
                <span className="block text-xs text-fg-3">
                  {GIFT_STATUS[gift.status]} · bought {shortDate(gift.createdAt)}
                  {gift.redeemedAt ? ` · redeemed ${shortDate(gift.redeemedAt)}` : ''}
                </span>
              </span>
              {gift.code && gift.status === 'PAID' ? (
                <span className="flex items-center gap-2">
                  <code className="rounded-md bg-surface-2 px-2 py-1 font-mono text-xs hairline">
                    {gift.code}
                  </code>
                  <CopyButton value={gift.code} label="gift code" />
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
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
              Your code was turned off by the shipLua team. Contact support if this is a mistake.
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
    <CollapsiblePanel foldKey={`lf:panel-folded:${org.id}:billing-usage`} title="AI credit usage">
      {usage.isPending ? (
        <p className="text-sm text-fg-3">Loading…</p>
      ) : usage.isError ? (
        <p className="text-sm text-fg-3">Usage could not be loaded.</p>
      ) : usage.data.events.length === 0 ? (
        <p className="text-sm text-fg-3">No hosted AI jobs have used credits yet.</p>
      ) : (
        <>
          <p className="mb-3 text-xs text-fg-3">
            Last 30 days, up to 1,000 AI jobs. CSV contains the listed jobs.
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const blob = new Blob([creditUsageCsv(usage.data)], {
                type: 'text/csv;charset=utf-8',
              });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = 'shiplua-credit-usage.csv';
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download CSV
          </Button>
          <svg
            viewBox="0 0 600 120"
            role="img"
            aria-label="AI credits used per day"
            className="mt-4 h-28 w-full"
          >
            {usage.data.byDay.map((row, index) => {
              const width = 600 / Math.max(usage.data.byDay.length, 1);
              const height =
                (row.credits / Math.max(...usage.data.byDay.map((day) => day.credits), 1)) * 100;
              return (
                <rect
                  key={row.day}
                  x={index * width}
                  y={120 - height}
                  width={Math.max(width - 2, 1)}
                  height={height}
                  fill="var(--color-chart-1)"
                >
                  <title>
                    {row.day}: {row.credits} credits
                  </title>
                </rect>
              );
            })}
          </svg>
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
              {usage.data.events.map((event) => (
                <tr key={event.id} className="border-t border-line">
                  <td className="py-1.5 text-fg-2">{formatDateTime(event.createdAt)}</td>
                  <td className="py-1.5">
                    {event.label}
                    <span className="block text-xs text-fg-3">{event.model}</span>
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{event.credits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </CollapsiblePanel>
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
    <CollapsiblePanel
      foldKey={`lf:panel-folded:${org.id}:billing-ledger`}
      title="Credit history"
      description="Every change to the balance, newest first."
      defaultFolded
    >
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
    </CollapsiblePanel>
  );
}
