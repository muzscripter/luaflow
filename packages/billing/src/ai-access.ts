import type { BillingPlan } from '@luaflow/db';
import { PLANS, planById } from './catalog.js';

/**
 * Hosted-AI terms per plan: the monthly allowance, whether `shiplua chat` may run, the one-time
 * setup credit and the hard spend cap. Defaults live here; AI_PLAN_TERMS overrides any of them
 * per plan without a code change. One credit is one US cent of list cost (see pricing.ts).
 */
export interface AiPlanTerms {
  monthlyCredits: number;
  /** `shiplua chat` and the CLI's AI features. Beta testers get them on any plan. */
  cliChat: boolean;
  /** Credits granted once per studio, on its first hosted-AI job, to finish setup. */
  setupCredits: number;
  /** Credits a studio can spend per period whatever owners set; null means no hard cap. */
  hardSpendCap: number | null;
  /**
   * Hosted `shiplua chat` messages a studio may send per billing period. A message is what a
   * person types; the tool steps that answer it are not counted. Own-key chat never counts.
   */
  cliMessages: number;
}

export type AiTermsOverrides = Partial<Record<BillingPlan, Partial<AiPlanTerms>>>;

const DEFAULTS: Record<BillingPlan, Omit<AiPlanTerms, 'monthlyCredits'>> = {
  FREE: { cliChat: false, setupCredits: 50, hardSpendCap: 500, cliMessages: 0 },
  CREATOR: { cliChat: true, setupCredits: 0, hardSpendCap: 5_000, cliMessages: 300 },
  STUDIO: { cliChat: true, setupCredits: 0, hardSpendCap: 15_000, cliMessages: 1_000 },
  STUDIO_PRO: { cliChat: true, setupCredits: 0, hardSpendCap: 40_000, cliMessages: 3_000 },
};

export function aiTermsFor(plan: BillingPlan, overrides: AiTermsOverrides = {}): AiPlanTerms {
  return {
    monthlyCredits: planById(plan).monthlyCredits,
    ...DEFAULTS[plan],
    ...overrides[plan],
  };
}

/**
 * Hosted chat messages a studio gets per period. Beta testers keep the CLI on any plan, so a beta
 * studio gets at least the Pro allowance.
 */
export function cliMessageLimit(
  plan: BillingPlan,
  betaTester: boolean,
  overrides: AiTermsOverrides = {},
): number {
  const own = aiTermsFor(plan, overrides).cliMessages;
  return betaTester ? Math.max(own, aiTermsFor('CREATOR', overrides).cliMessages) : own;
}

export interface CliAccess {
  allowed: boolean;
  /** Why not, in words shown in the terminal and on the dashboard. */
  reason: string | null;
}

/** Own-key chat is available on every plan; hosted chat follows the plan terms and beta access. */
export function cliAccess(
  input: { plan: BillingPlan; betaTester: boolean; staff: boolean; ownKey?: boolean },
  overrides: AiTermsOverrides = {},
): CliAccess {
  if (
    input.ownKey ||
    input.staff ||
    input.betaTester ||
    aiTermsFor(input.plan, overrides).cliChat
  ) {
    return { allowed: true, reason: null };
  }
  return {
    allowed: false,
    reason: `Hosted shiplua chat is off on ${planById(input.plan).name}. Your own AI key works on every plan (shiplua ai use own), and the hosted models available depend on your plan.`,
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
    label: 'shiplua chat in your terminal',
    detail: 'An agent for your game: SDK, funnels and your data. Use your own key or credits.',
    value: (t) => (t.cliChat ? 'Included' : 'With your own key'),
  },
  {
    key: 'cli_messages',
    label: 'Hosted chat messages',
    detail: 'shiplua chat messages on shipLua credits each month. Your own key is not counted.',
    value: (t) =>
      t.cliChat && t.cliMessages > 0
        ? `${t.cliMessages.toLocaleString('en-US')} a month`
        : 'Not included',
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
