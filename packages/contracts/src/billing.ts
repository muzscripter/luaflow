import { z } from 'zod';

// ───────────── Plans, credits and payments ─────────────

export const BILLING_PLANS = ['FREE', 'CREATOR', 'STUDIO', 'STUDIO_PRO'] as const;
export type BillingPlanId = (typeof BILLING_PLANS)[number];
export const PAID_BILLING_PLANS = ['CREATOR', 'STUDIO', 'STUDIO_PRO'] as const;

export const SUBSCRIPTION_STATUSES = [
  'NONE',
  'TRIALING',
  'ACTIVE',
  'PAST_DUE',
  'CANCELED',
] as const;
export type SubscriptionStatusDto = (typeof SUBSCRIPTION_STATUSES)[number];

export const METER_PURPOSES = [
  'conversation',
  'agent_run',
  'assistant_run',
  'ai_review',
  'ai_fix',
] as const;
export type MeterPurposeDto = (typeof METER_PURPOSES)[number];

export const CREDIT_PACKS = ['credits_1000', 'credits_3000'] as const;
export type CreditPackId = (typeof CREDIT_PACKS)[number];

export interface PlanDto {
  id: BillingPlanId;
  name: string;
  priceUsdMonthly: number;
  monthlyCredits: number;
  summary: string;
  /** False when the server has no Stripe price for it, so it cannot be bought here yet. */
  purchasable: boolean;
}

export interface CreditPackDto {
  id: CreditPackId;
  credits: number;
  priceUsd: number;
  purchasable: boolean;
}

export interface CreditBalancesDto {
  monthly: number;
  promo: number;
  purchased: number;
  /** Held for jobs that are running now; returned or charged when they finish. */
  held: number;
  /** What new jobs can draw on. */
  total: number;
}

export interface BillingOverviewDto {
  plan: BillingPlanId;
  /** The plan whose allowance applies now (a lapsed payment falls back to Free after grace). */
  effectivePlan: BillingPlanId;
  status: SubscriptionStatusDto;
  periodStart: string;
  periodEnd: string;
  cancelAtPeriodEnd: boolean;
  trialEndsAt: string | null;
  trialAvailable: boolean;
  pastDueSince: string | null;
  graceEndsAt: string | null;
  frozen: boolean;
  balances: CreditBalancesDto;
  spentThisPeriod: number;
  monthlySpendLimit: number | null;
  payments: { enabled: boolean; mode: 'test' | 'live' | null; portal: boolean };
  plans: PlanDto[];
  packs: CreditPackDto[];
  /** Credits held up front for each kind of job: the most one job can cost without asking. */
  holdEstimates: Record<MeterPurposeDto, number>;
  terms: {
    purchasedValidityDays: number;
    promoValidityDays: number;
    trialDays: number;
    trialCredits: number;
  };
  canManage: boolean;
  /** Whether hosted AI is metered on this server at all. */
  metering: boolean;
}

export interface UsageEventDto {
  id: string;
  purpose: MeterPurposeDto;
  label: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  credits: number;
  createdAt: string;
}

export interface UsageSummaryDto {
  events: UsageEventDto[];
  byPurpose: { purpose: MeterPurposeDto; label: string; credits: number; jobs: number }[];
  byDay: { day: string; credits: number }[];
}

export interface LedgerEntryDto {
  id: string;
  kind: 'GRANT' | 'RESERVE' | 'RELEASE' | 'SPEND' | 'EXPIRE' | 'REVOKE' | 'ADJUST';
  amount: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
}

export const CheckoutRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('plan'), plan: z.enum(PAID_BILLING_PLANS) }).strict(),
  z.object({ kind: z.literal('credits'), pack: z.enum(CREDIT_PACKS) }).strict(),
]);
export type CheckoutRequest = z.infer<typeof CheckoutRequestSchema>;

export const SpendLimitRequestSchema = z
  .object({ limit: z.number().int().min(0).max(1_000_000).nullable() })
  .strict();
export type SpendLimitRequest = z.infer<typeof SpendLimitRequestSchema>;

export const RedeemCodeRequestSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(6, 'Check the code and try again')
      .max(64, 'Check the code and try again'),
  })
  .strict();
export type RedeemCodeRequest = z.infer<typeof RedeemCodeRequestSchema>;

export interface ReferralRulesDto {
  referrerCredits: number;
  referredCredits: number;
  holdDays: number;
  maxRewardsPerReferrer: number;
  maxPendingPerReferrer: number;
}

/** The signed-in person's referral code and how it has done. */
export interface MyReferralDto {
  code: string | null;
  link: string | null;
  disabled: boolean;
  rules: ReferralRulesDto;
  counts: { signedUp: number; waiting: number; rewarded: number };
  creditsEarned: number;
}
