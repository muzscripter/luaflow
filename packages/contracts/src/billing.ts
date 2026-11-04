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
  'cli_chat',
  'home_insights',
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
  highlights: string[];
  /** Games/studios, AI credits and Market opportunities, worded alike on every plan. Absent from older APIs. */
  keyLimits?: string[];
  /** Card rows this plan lacks but a higher plan has. Absent from older APIs. */
  notIncluded?: string[];
  limits: PlanLimitsDto;
  /** False when the server has no Stripe price for it, so it cannot be bought here yet. */
  purchasable: boolean;
}

export interface PlanLimitsDto {
  /** Market opportunities a member can see in full, best first; null means all of them. */
  marketOpportunities: number | null;
  /** Full intel (hourly, similar, charts, profile). */
  marketIntelFull: boolean;
  /** Games that may be compared at once; null means the API max. */
  marketCompareSlots: number | null;
  /** Momentum / opportunity / growth-range finder filters. */
  marketFinderAdvanced: boolean;
  /** Free AI-review runs that skip the studio AI credit hold. */
  freeAuditCredits: number;
  /** Demo overlay AI job cap; null when demo is off for this plan. */
  demoAiJobCap: number | null;
}

/** Public plan catalog (no studio secrets). Pricing page and unlock screens use this. */
export interface BillingCatalogDto {
  plans: PlanDto[];
  packs: CreditPackDto[];
  terms: {
    purchasedValidityDays: number;
    promoValidityDays: number;
    trialDays: number;
    trialCredits: number;
  };
  holdEstimates: Record<MeterPurposeDto, number>;
  /** The AI table on the pricing page, one row per benefit; built from server config. */
  aiBenefits: AiBenefitRowDto[];
  /** The pricing page's compare table, grouped; built from the plan config. Absent from older APIs. */
  comparison?: PlanComparisonSectionDto[];
  /** Server default for free AI-review runs on Individual; may override plan.limits. */
  freeAuditAllowance: number;
  /** Limited demo is available as a separate experience from Early Access. */
  demoEnabled: boolean;
  earlyAccess: true;
}

/** One group of the compare table. A value is text, or true / false for included / not included. */
export interface PlanComparisonSectionDto {
  title: string;
  rows: { key: string; label: string; values: Record<BillingPlanId, string | boolean> }[];
}

export interface AiBenefitRowDto {
  key: string;
  label: string;
  detail: string;
  values: Record<BillingPlanId, string>;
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
  /** The next charge Stripe will make, when one is scheduled. */
  nextPayment: { date: string; amountUsd: number; reason: 'renewal' | 'trial_end' } | null;
  /** A plan given as a gift or by the shipLua team, while it lasts. */
  comp: { plan: BillingPlanId; until: string; source: string } | null;
  gifts: { enabled: boolean; months: number[] };
  /** A studio owned by the shipLua team: no credit limits, every plan feature. */
  staffAccess: boolean;
  /** Free AI-review runs left that skip the AI credit hold. */
  freeAudit: { remaining: number; granted: number };
  /** Limited demo overlay active for this studio (sample caps); not Early Access. */
  demo: boolean;
}

export interface PaymentCardDto {
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  isDefault: boolean;
}

export interface PaymentMethodsDto {
  /** False when Stripe could not be asked (payments off, no customer yet, or Stripe down). */
  available: boolean;
  cards: PaymentCardDto[];
}

export const GIFT_MONTHS = [1, 3, 12] as const;

export const GiftCheckoutRequestSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('plan'),
      plan: z.enum(PAID_BILLING_PLANS),
      months: z.union([z.literal(1), z.literal(3), z.literal(12)]),
      message: z.string().trim().max(200).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('credits'),
      pack: z.enum(CREDIT_PACKS),
      message: z.string().trim().max(200).optional(),
    })
    .strict(),
]);
export type GiftCheckoutRequest = z.infer<typeof GiftCheckoutRequestSchema>;

export interface GiftCodeDto {
  id: string;
  /** Only once paid; a pending gift has no usable code yet. */
  code: string | null;
  kind: 'PLAN' | 'CREDITS';
  plan: BillingPlanId | null;
  months: number | null;
  credits: number | null;
  amountUsd: number;
  status: 'PENDING' | 'PAID' | 'REDEEMED' | 'REVOKED';
  message: string | null;
  redeemedAt: string | null;
  createdAt: string;
}

export type RedeemResultDto =
  | { kind: 'credits'; credits: number; expiresAt: string }
  | { kind: 'plan'; plan: BillingPlanId; until: string };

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

/**
 * Version of the "start now" wording the buyer ticks at checkout. EU/UK consumers have 14 days to
 * withdraw; by asking us to start straight away they agree a refund then covers only what they
 * have not used. Change this when the checkbox wording changes.
 */
export const START_NOW_CONSENT_VERSION = 'start-now-2026-11-01';

/** The ticked checkbox, required on every checkout. */
const StartNowSchema = z.literal(true, {
  error: 'Tick the box to confirm your plan or credits start straight away.',
});

export const CheckoutRequestSchema = z.discriminatedUnion('kind', [
  z
    .object({ kind: z.literal('plan'), plan: z.enum(PAID_BILLING_PLANS), startNow: StartNowSchema })
    .strict(),
  z
    .object({ kind: z.literal('credits'), pack: z.enum(CREDIT_PACKS), startNow: StartNowSchema })
    .strict(),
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
