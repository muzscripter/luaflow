import type { BillingPlan } from '@luaflow/db';

/**
 * Launch plans. Prices are what Stripe will charge once the matching Stripe Price exists; they
 * are shown in the app but never used to compute a charge here. Change them in one place.
 * One credit is one US cent of AI usage at list price (see pricing.ts).
 */
export interface PlanDefinition {
  id: BillingPlan;
  name: string;
  priceUsdMonthly: number;
  monthlyCredits: number;
  /** Seats are shown for guidance only; they are not enforced yet. */
  summary: string;
}

export const PLANS: readonly PlanDefinition[] = [
  {
    id: 'FREE',
    name: 'Free',
    priceUsdMonthly: 0,
    monthlyCredits: 200,
    summary: 'Tasks, releases, LiveOps and a small hosted AI allowance.',
  },
  {
    id: 'CREATOR',
    name: 'Creator',
    priceUsdMonthly: 15,
    monthlyCredits: 1_000,
    summary: 'For a solo developer who uses the assistant most days.',
  },
  {
    id: 'STUDIO',
    name: 'Studio',
    priceUsdMonthly: 39,
    monthlyCredits: 3_000,
    summary: 'For a small team with scheduled agents.',
  },
  {
    id: 'STUDIO_PRO',
    name: 'Studio Pro',
    priceUsdMonthly: 99,
    monthlyCredits: 8_000,
    summary: 'For studios that run agents across several experiences.',
  },
];

export const PAID_PLANS = PLANS.filter((plan) => plan.priceUsdMonthly > 0);

export function planById(id: BillingPlan): PlanDefinition {
  const plan = PLANS.find((candidate) => candidate.id === id);
  if (!plan) throw new Error(`Unknown plan ${id}`);
  return plan;
}

export interface TopUpPack {
  id: string;
  credits: number;
  priceUsd: number;
}

/** One-time credit packs. Purchased credits never reset with the plan. */
export const TOP_UP_PACKS: readonly TopUpPack[] = [
  { id: 'credits_1000', credits: 1_000, priceUsd: 10 },
  { id: 'credits_3000', credits: 3_000, priceUsd: 27 },
];

/** Purchased credits stay valid this long; shown to the buyer before checkout. */
export const PURCHASED_CREDIT_VALIDITY_DAYS = 365;

/** Promotional credits from beta codes expire after this many days. */
export const PROMO_CREDIT_VALIDITY_DAYS = 90;

/** How long a past-due studio keeps its paid allowance before falling back to Free. */
export const PAST_DUE_GRACE_DAYS = 7;

export const TRIAL_DAYS = 7;

/** Credits a trial grants instead of the plan's full allowance (strict cap). */
export const TRIAL_CREDITS = 300;
