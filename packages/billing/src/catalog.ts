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
  /**
   * What the plan is for, benefit first, in the words shown on the plan cards. Limits (games,
   * credits, Market opportunities) are not repeated here; `planKeyLimits` (plan-cards.ts) words them the same
   * way for every plan. Each paid plan lists only what it adds to the plan below it; the cards
   * say "Everything in <plan below>, plus".
   */
  highlights: readonly string[];
  limits: PlanLimits;
  /**
   * Plan features the cards compare that no server limit covers (yet). The CLI row reads
   * `cliChat` from the hosted-AI terms instead (ai-access.ts).
   */
  extras: PlanExtras;
}

export interface PlanExtras {
  scheduledAgents: boolean;
  prioritySupport: boolean;
}

/** Limits the server enforces per plan. null means no limit. */
export interface PlanLimits {
  /** Games across all studios the account owns (archived ones count until deleted). */
  maxGames: number | null;
  /** Studios the account may own. */
  maxStudios: number | null;
  /** How many Market opportunities (ranked best first) a member can see in full. */
  marketOpportunities: number | null;
  /** Full intel (hourly, similar, charts, profile). Summary intel stays on every plan. */
  marketIntelFull: boolean;
  /** How many games may be compared at once; null means the API max (4). */
  marketCompareSlots: number | null;
  /** Momentum / opportunity / growth-range finder filters. */
  marketFinderAdvanced: boolean;
  /**
   * Free AI-review runs that skip the studio AI credit hold (one credit = one review).
   * Configurable server default overlays FREE; paid plans use monthly AI credits instead.
   */
  freeAuditCredits: number;
  /** When demo overlay is on, hard cap on hosted AI jobs for the studio (null = no demo cap). */
  demoAiJobCap: number | null;
}

/** Order of plans from smallest to largest, for "the higher of" comparisons. */
export const PLAN_RANK: Record<BillingPlan, number> = {
  FREE: 0,
  CREATOR: 1,
  STUDIO: 2,
  STUDIO_PRO: 3,
};

export function higherPlan(a: BillingPlan, b: BillingPlan): BillingPlan {
  return PLAN_RANK[b] > PLAN_RANK[a] ? b : a;
}

// The enum ids predate the plan names and stay as they are, since Stripe prices and stored rows
// use them: FREE is Individual, CREATOR is Pro, STUDIO is Pro Plus, STUDIO_PRO is Enterprise.
export const PLANS: readonly PlanDefinition[] = [
  {
    id: 'FREE',
    name: 'Individual',
    priceUsdMonthly: 0,
    // No shipLua-hosted AI on Individual (see ai-access.ts); AI runs on the member's own key.
    monthlyCredits: 0,
    summary: 'Analytics, security checks and LiveOps for one game. AI with your own key.',
    highlights: [
      'Security checks from the Studio plugin: remote spam, data saves, session locks, leaks',
      'Studio plugin and MCP with your own AI key',
    ],
    limits: {
      maxGames: 1,
      maxStudios: 1,
      marketOpportunities: 3,
      marketIntelFull: false,
      marketCompareSlots: 2,
      marketFinderAdvanced: false,
      freeAuditCredits: 2,
      demoAiJobCap: null,
    },
    extras: { scheduledAgents: false, prioritySupport: false },
  },
  {
    id: 'CREATOR',
    name: 'Pro',
    priceUsdMonthly: 15,
    monthlyCredits: 1_000,
    summary: 'For a solo developer who wants every update audited and set up before it ships.',
    highlights: [
      'AI security audits of your scripts before each update',
      'AI fix suggestions in Studio that you approve line by line',
      'AI help setting up the SDK, funnels and A/B tests',
      'The shipLua CLI and shiplua chat on shipLua credits',
      'Advanced Market filters to find rising games first',
    ],
    limits: {
      maxGames: 5,
      maxStudios: 3,
      marketOpportunities: 25,
      marketIntelFull: false,
      marketCompareSlots: 4,
      marketFinderAdvanced: true,
      freeAuditCredits: 0,
      demoAiJobCap: null,
    },
    extras: { scheduledAgents: false, prioritySupport: false },
  },
  {
    id: 'STUDIO',
    name: 'Pro Plus',
    priceUsdMonthly: 39,
    monthlyCredits: 3_000,
    summary: 'For a team that keeps its games audited and set up on a schedule.',
    highlights: [
      'Scheduled agents that keep checking your games for your team',
      'shipLua Max, the strongest model, for deeper audits',
      'Full Market intelligence: hourly data, similar games and charts',
    ],
    limits: {
      maxGames: null,
      maxStudios: null,
      marketOpportunities: null,
      marketIntelFull: true,
      marketCompareSlots: null,
      marketFinderAdvanced: true,
      freeAuditCredits: 0,
      demoAiJobCap: null,
    },
    extras: { scheduledAgents: true, prioritySupport: false },
  },
  {
    id: 'STUDIO_PRO',
    name: 'Enterprise',
    priceUsdMonthly: 99,
    monthlyCredits: 8_000,
    summary: 'For studios that audit and run several live games at once.',
    highlights: [
      'The most AI for audits and setup across every game',
      'Priority support from the shipLua team',
    ],
    limits: {
      maxGames: null,
      maxStudios: null,
      marketOpportunities: null,
      marketIntelFull: true,
      marketCompareSlots: null,
      marketFinderAdvanced: true,
      freeAuditCredits: 0,
      demoAiJobCap: null,
    },
    extras: { scheduledAgents: true, prioritySupport: true },
  },
];

/** Default free AI-review runs granted to eligible (Individual) studios; overridable by env. */
export const DEFAULT_FREE_AUDIT_CREDITS = 2;

/** How many locked opportunity teasers (name/genre/icon only) may accompany a truncated page. */
export const MARKET_LOCKED_PREVIEW_COUNT = 5;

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

/** Months a plan gift can cover, and the most credits a gift can carry. */
export const GIFT_PLAN_MONTHS = [1, 3, 12] as const;
