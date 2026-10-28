import type { BillingPlan, GiftCode } from '@luaflow/db';
import type { GiftCheckoutRequest, GiftCodeDto } from '@luaflow/contracts';
import { randomCode, normalizeCode } from './access.js';
import { TOP_UP_PACKS, planById } from './catalog.js';

/** Gift codes look like GIFT-ABCD-EFGH; they are stored without the dashes. */
export const GIFT_PREFIX = 'GIFT';

export function newGiftCode(): string {
  return `${GIFT_PREFIX}${randomCode(8)}`;
}

export function isGiftCode(typed: string): boolean {
  const normalized = normalizeCode(typed);
  return normalized.startsWith(GIFT_PREFIX) && normalized.length === GIFT_PREFIX.length + 8;
}

export function formatGiftCode(stored: string): string {
  const body = stored.slice(GIFT_PREFIX.length);
  return `${GIFT_PREFIX}-${body.slice(0, 4)}-${body.slice(4)}`;
}

export interface GiftQuote {
  kind: 'PLAN' | 'CREDITS';
  plan: Exclude<BillingPlan, 'FREE'> | null;
  months: number | null;
  credits: number | null;
  amountCents: number;
  /** The line shown on Stripe's checkout page. */
  label: string;
}

/** A plan gift costs the monthly price times the months; a credit gift costs the pack. */
export function quoteGift(input: GiftCheckoutRequest): GiftQuote | null {
  if (input.kind === 'plan') {
    const plan = planById(input.plan);
    return {
      kind: 'PLAN',
      plan: input.plan,
      months: input.months,
      credits: null,
      amountCents: plan.priceUsdMonthly * input.months * 100,
      label: `shipLua ${plan.name} gift, ${input.months} month${input.months === 1 ? '' : 's'}`,
    };
  }
  const pack = TOP_UP_PACKS.find((candidate) => candidate.id === input.pack);
  if (!pack) return null;
  return {
    kind: 'CREDITS',
    plan: null,
    months: null,
    credits: pack.credits,
    amountCents: pack.priceUsd * 100,
    label: `shipLua gift, ${pack.credits.toLocaleString('en-US')} AI credits`,
  };
}

export function giftDto(gift: GiftCode): GiftCodeDto {
  const usable = gift.status === 'PAID' || gift.status === 'REDEEMED';
  return {
    id: gift.id,
    code: usable ? formatGiftCode(gift.code) : null,
    kind: gift.kind,
    plan: gift.plan,
    months: gift.months,
    credits: gift.credits,
    amountUsd: gift.amountCents / 100,
    status: gift.status,
    message: gift.message,
    redeemedAt: gift.redeemedAt?.toISOString() ?? null,
    createdAt: gift.createdAt.toISOString(),
  };
}
