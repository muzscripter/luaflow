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
  const lowest = PLANS.find((plan) => aiTermsFor(plan.id, overrides).cliChat);
  return {
    allowed: false,
    reason: `shiplua chat is for beta testers and the ${lowest?.name ?? 'Pro'} plan and up. The Studio plugin and MCP still work on ${planById(input.plan).name}.`,
  };
}

/** One row of the AI table on the pricing page: a benefit and what each plan gets. */
export interface AiBenefitRow {
  key: string;
  label: string;
  detail: string;
  values: Record<BillingPlan, string>;
}

const credits = (n: number) => `${n.toLocaleString('en-US')} credits`;

/** Rows are data: add, remove or reword a benefit here and the pricing page follows. */
const ROWS: {
  key: string;
  label: string;
  detail: string;
  value: (terms: AiPlanTerms) => string;
}[] = [
  {
    key: 'cli_chat',
    label: 'shiplua chat in your terminal',
    detail: 'An agent for your game: SDK, funnels and your data. Beta testers get it on any plan.',
    value: (t) => (t.cliChat ? 'Included' : '—'),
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
      PLANS.map((plan) => [plan.id, row.value(aiTermsFor(plan.id, overrides))]),
    ) as Record<BillingPlan, string>,
  }));
}
