import type { BillingPlan } from '@luaflow/db';
import { PLANS, planById } from './catalog.js';

/**
 * Hosted-AI terms per plan: the monthly allowance, whether `shiplua chat` may run, the one-time
 * setup credit and the hard spend cap. Defaults live here; AI_PLAN_TERMS overrides any of them
 * per plan without a code change. One credit is one US cent of list cost (see pricing.ts).
 */
export interface AiPlanTerms {
  monthlyCredits: number;
  /**
   * The shipLua CLI: signing in, `shiplua chat` (own key or credits) and its calls to the hosted
   * MCP. Beta testers and staff get it on any plan. Other AI tools keep the hosted MCP regardless.
   */
  cliChat: boolean;
  /** Credits granted once per studio, on its first hosted-AI job, to finish setup. */
  setupCredits: number;
  /** Credits a studio can spend per period whatever owners set; null means no hard cap. */
  hardSpendCap: number | null;
}

export type AiTermsOverrides = Partial<Record<BillingPlan, Partial<AiPlanTerms>>>;

const DEFAULTS: Record<BillingPlan, Omit<AiPlanTerms, 'monthlyCredits'>> = {
  FREE: { cliChat: false, setupCredits: 50, hardSpendCap: 500 },
  CREATOR: { cliChat: true, setupCredits: 0, hardSpendCap: 5_000 },
  STUDIO: { cliChat: true, setupCredits: 0, hardSpendCap: 15_000 },
  STUDIO_PRO: { cliChat: true, setupCredits: 0, hardSpendCap: 40_000 },
};

export function aiTermsFor(plan: BillingPlan, overrides: AiTermsOverrides = {}): AiPlanTerms {
  return {
    monthlyCredits: planById(plan).monthlyCredits,
    ...DEFAULTS[plan],
    ...overrides[plan],
  };
}

export interface CliAccess {
  allowed: boolean;
  /** Why not, in words shown in the terminal and on the dashboard. */
  reason: string | null;
}

/**
 * The shipLua CLI runs for beta testers, staff and plans whose terms include it (Pro and up by
 * default), whichever AI mode the member picked: an own key does not unlock it on other plans.
 */
export function cliAccess(
  input: { plan: BillingPlan; betaTester: boolean; staff: boolean },
  overrides: AiTermsOverrides = {},
): CliAccess {
  if (input.staff || input.betaTester || aiTermsFor(input.plan, overrides).cliChat) {
    return { allowed: true, reason: null };
  }
  const lowest = PLANS.find((plan) => aiTermsFor(plan.id, overrides).cliChat);
  return {
    allowed: false,
    reason: `The shipLua CLI is for beta testers and the ${lowest?.name ?? 'Pro'} plan and up, and this studio is on ${planById(input.plan).name}. Upgrade on the Billing page, or keep using the Studio plugin and the hosted MCP for your own AI tools.`,
  };
}

/** One row of the AI table on the pricing page: a benefit and what each plan gets. */
export interface AiBenefitRow {
  key: string;
  label: string;
  detail: string;
  values: Record<BillingPlan, string>;
}

/** Matches the hosted-model tiers in @luaflow/agents model-access.ts. */
const HOSTED_MODELS: Record<BillingPlan, string> = {
  FREE: 'Haiku',
  CREATOR: 'Haiku + Sonnet',
  STUDIO: 'All models',
  STUDIO_PRO: 'All models',
};

const credits = (n: number) => `${n.toLocaleString('en-US')} credits`;

/** Rows are data: add, remove or reword a benefit here and the pricing page follows. */
const ROWS: {
  key: string;
  label: string;
  detail: string;
  value: (terms: AiPlanTerms, plan: BillingPlan) => string;
}[] = [
  {
    key: 'cli_chat',
    label: 'shipLua CLI and shiplua chat',
    detail:
      'An agent for your game in your terminal: SDK, funnels and your data. Use your own key or credits.',
    value: (t) => (t.cliChat ? 'Included' : 'Beta testers'),
  },
  {
    key: 'hosted_models',
    label: 'Hosted models',
    detail: 'Models you can use with shipLua credits. Your own key can use any model.',
    value: (_t, plan) => HOSTED_MODELS[plan],
  },
  {
    key: 'own_ai',
    label: 'Your own AI key or AI CLI',
    detail: 'Use your Anthropic key or an AI CLI you already pay for. No shipLua credits used.',
    value: () => 'Included',
  },
  {
    key: 'hosted_ai',
    label: 'shipLua credits through our server',
    detail: 'No key needed. Our server holds the AI keys; they are never sent to your computer.',
    value: (t) => `${credits(t.monthlyCredits)} a month`,
  },
  {
    key: 'setup_credit',
    label: 'One-time setup credit',
    detail: 'A small allowance to finish setting up your first game.',
    value: (t) => (t.setupCredits > 0 ? credits(t.setupCredits) : '—'),
  },
  {
    key: 'spend_cap',
    label: 'Hard monthly spend cap',
    detail: 'AI stops at this many credits a month, whatever is left to spend.',
    value: (t) => (t.hardSpendCap === null ? 'None' : credits(t.hardSpendCap)),
  },
];

export function aiBenefitRows(overrides: AiTermsOverrides = {}): AiBenefitRow[] {
  return ROWS.map((row) => ({
    key: row.key,
    label: row.label,
    detail: row.detail,
    values: Object.fromEntries(
      PLANS.map((plan) => [plan.id, row.value(aiTermsFor(plan.id, overrides), plan.id)]),
    ) as Record<BillingPlan, string>,
  }));
}
