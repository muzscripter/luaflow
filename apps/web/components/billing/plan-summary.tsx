'use client';

import { creditUsageWarning } from '@luaflow/contracts';
import type { BillingOverviewDto, PaymentCardDto } from '@luaflow/contracts';
import { CreditCard, Gift } from 'lucide-react';
import { Tag } from '@/components/ui/misc';
import { usePaymentMethods } from '@/lib/billing';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });

/** The plan's name as a chip; paid and gifted plans are lit in the brand blue. */
export function PlanBadge({
  plan,
  name,
  className,
}: {
  plan: string;
  name: string;
  className?: string;
}) {
  const paid = plan !== 'FREE';
  return (
    <Tag
      className={cn(
        paid && 'bg-brand/15 text-accent shadow-[inset_0_0_0_1px_rgb(47_91_255/0.35)]',
        className,
      )}
    >
      {name}
    </Tag>
  );
}

/** One line on what happens next with the subscription. */
export function nextPaymentLine(data: BillingOverviewDto): string {
  if (data.staffAccess)
    return 'Full access for the shipLua team: no credit limits and every feature. Nothing is charged.';
  if (data.frozen)
    return 'Hosted AI is on hold for this studio. Your data and work are unaffected.';
  if (data.nextPayment) {
    const amount = `$${formatNumber(data.nextPayment.amountUsd)}`;
    return data.nextPayment.reason === 'trial_end'
      ? `Trial ends ${shortDate(data.nextPayment.date)}, then ${amount} a month.`
      : `Next payment ${amount} on ${shortDate(data.nextPayment.date)}.`;
  }
  if (data.status === 'PAST_DUE')
    return 'The last payment failed. Update your card to keep the plan.';
  if (data.cancelAtPeriodEnd)
    return `Cancels on ${shortDate(data.periodEnd)}; nothing more is charged.`;
  if (data.comp)
    return `${data.comp.source}, until ${shortDate(data.comp.until)}. Nothing is charged.`;
  return `No payments. Included credits reset on ${shortDate(data.periodEnd)}.`;
}

/**
 * Included credits left this period as a bar, plus everything new jobs can use. Purchased and
 * promotional credits sit on top of the included allowance, so the total can exceed the bar.
 */
export function CreditMeter({ data, compact }: { data: BillingOverviewDto; compact?: boolean }) {
  const included = data.plans.find((plan) => plan.id === data.effectivePlan)?.monthlyCredits ?? 0;
  const ratio = included > 0 ? Math.min(1, data.balances.monthly / included) : 0;
  const warning = data.staffAccess
    ? null
    : creditUsageWarning(data.balances.total, data.spentThisPeriod, included);
  const low = warning !== null;
  const left = `${formatNumber(data.balances.monthly)} of ${formatNumber(included)} included left`;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p
          className={cn(
            'font-display font-semibold tabular-nums',
            compact ? 'text-lg' : 'text-3xl',
          )}
        >
          {formatNumber(data.balances.total)}
          <span className="ml-1.5 text-xs font-normal text-fg-3">
            {compact ? 'credits' : 'credits available'}
          </span>
        </p>
        {compact ? null : <p className="text-xs text-fg-3 tabular-nums">{left}</p>}
      </div>
      <div
        role="meter"
        aria-label="Included credits left this period"
        aria-valuemin={0}
        aria-valuemax={included}
        aria-valuenow={data.balances.monthly}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3"
      >
        <div
          className={cn('h-full rounded-full', low ? 'bg-warn' : 'bg-brand')}
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </div>
      {compact && warning ? (
        <p role="status" className="mt-2 text-xs text-warn">
          {warning}
        </p>
      ) : null}
      <p className="mt-2 text-xs text-fg-3 tabular-nums">
        {compact
          ? left
          : `Spent ${formatNumber(data.spentThisPeriod)} this period. Resets ${shortDate(data.periodEnd)}.`}
      </p>
    </div>
  );
}

/** Plan, credits and the next payment: the Billing hero, Settings and the profile card. */
export function PlanSummary({ data, compact }: { data: BillingOverviewDto; compact?: boolean }) {
  const plan = data.plans.find((candidate) => candidate.id === data.effectivePlan);
  return (
    <div className={compact ? 'space-y-3' : 'space-y-5'}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-fg-3">Plan</p>
          <p
            className={cn(
              'font-display font-semibold',
              compact ? 'text-base' : 'text-3xl tracking-tight',
            )}
          >
            {plan?.name ?? data.effectivePlan}
            {plan && plan.priceUsdMonthly > 0 && !data.comp ? (
              <span className="ml-2 text-sm font-normal text-fg-3">${plan.priceUsdMonthly}/mo</span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {data.staffAccess ? (
            <Tag title="This studio is owned by a verified shipLua team account">Full access</Tag>
          ) : null}
          {data.comp ? (
            <Tag title={data.comp.source}>
              <Gift className="size-3" aria-hidden />
              Gifted
            </Tag>
          ) : null}
          {data.status === 'TRIALING' ? <Tag>Trial</Tag> : null}
          {data.payments.mode === 'test' ? (
            <Tag title="Stripe test mode: no real card is charged">Test payments</Tag>
          ) : null}
        </div>
      </div>
      <CreditMeter data={data} compact={compact} />
      <p className={cn('text-fg-2', compact ? 'text-xs' : 'text-sm')}>{nextPaymentLine(data)}</p>
    </div>
  );
}

const BRAND: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  discover: 'Discover',
  jcb: 'JCB',
  unionpay: 'UnionPay',
  diners: 'Diners Club',
};

export function CardLine({ card }: { card: PaymentCardDto }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="flex size-8 items-center justify-center rounded-md bg-surface-2 text-fg-2 hairline">
        <CreditCard className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm">
          {BRAND[card.brand] ?? card.brand} ending {card.last4}
        </span>
        <span className="block text-xs text-fg-3 tabular-nums">
          Expires {String(card.expMonth).padStart(2, '0')}/{card.expYear}
        </span>
      </span>
      {card.isDefault ? <Tag>Default</Tag> : null}
    </li>
  );
}

/** Saved cards, read from Stripe for the owner. */
export function PaymentMethodsList({ orgId, enabled }: { orgId: string; enabled: boolean }) {
  const cards = usePaymentMethods(orgId, enabled);
  if (!enabled) return null;
  if (cards.isPending) return <p className="text-sm text-fg-3">Loading cards…</p>;
  if (cards.isError || !cards.data.available) {
    return (
      <p className="text-sm text-fg-3">
        Saved cards are unavailable right now. You can still manage billing from Manage payment, or
        try again in a minute.
      </p>
    );
  }
  if (cards.data.cards.length === 0) {
    return (
      <p className="text-sm text-fg-3">
        No card saved yet. One is added the first time you pay for a plan, credits or a gift.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {cards.data.cards.map((card) => (
        <CardLine key={`${card.brand}-${card.last4}-${card.expYear}`} card={card} />
      ))}
    </ul>
  );
}
