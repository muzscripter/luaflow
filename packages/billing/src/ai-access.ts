import { HOSTED_TIER_NAMES, type HostedTier } from '@luaflow/contracts';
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
  /** Hosted model tiers the plan may run on shipLua credits. Own keys can use any model. */
  hostedTiers: HostedTier[];
}

export type AiTermsOverrides = Partial<Record<BillingPlan, Partial<AiPlanTerms>>>;

const DEFAULTS: Record<BillingPlan, Omit<AiPlanTerms, 'monthlyCredits'>> = {
  // Individual (Free) gets no shipLua-hosted AI: no models, credits, setup credit or hosted chat,
  // so extra free accounts cost nothing. Own keys work wherever the plan has the feature (the CLI
  // needs Pro and up); staff and beta testers keep every model and the CLI.
  FREE: { cliChat: false, setupCredits: 0, hardSpendCap: 500, cliMessages: 0, hostedTiers: [] },
  CREATOR: {
    cliChat: true,
    setupCredits: 0,
    hardSpendCap: 5_000,
    cliMessages: 300,
    hostedTiers: ['lite', 'plus'],
  },
  STUDIO: {
    cliChat: true,
    setupCredits: 0,
    hardSpendCap: 15_000,
    cliMessages: 1_000,
    hostedTiers: ['lite', 'plus', 'max'],
  },
  STUDIO_PRO: {
    cliChat: true,
    setupCredits: 0,
    hardSpendCap: 40_000,
    cliMessages: 3_000,
    hostedTiers: ['lite', 'plus', 'max'],
  },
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

/**
 * Whether the shipLua CLI and `shiplua chat` may run: staff, beta testers and plans with the CLI
 * (Pro and up), own AI key or not. Which hosted models it may use follows the plan's tiers.
 */
export function cliAccess(
  input: { plan: BillingPlan; betaTester: boolean; staff: boolean },
  overrides: AiTermsOverrides = {},
): CliAccess {
  if (input.staff || input.betaTester || aiTermsFor(input.plan, overrides).cliChat) {
    return { allowed: true, reason: null };
  }
  return {
    allowed: false,
    reason: `The shipLua CLI and shiplua chat aren’t included in ${planById(input.plan).name}. They come with Pro and up and with beta access; upgrade on the Billing page.`,
  };
}

/** One row of the AI table on the pricing page: a benefit and what each plan gets. */
export interface AiBenefitRow {
  key: string;
  label: string;
  detail: string;
  values: Record<BillingPlan, string>;
}

/** "shipLua Lite", "shipLua Lite and Plus", … from the plan's tiers, in tier order. */
export function hostedTiersLabel(tiers: readonly HostedTier[]): string {
  const names = tiers.map((tier) => HOSTED_TIER_NAMES[tier].replace(/^shipLua /, ''));
  if (names.length === 0) return 'Your own key only';
  const last = names.pop();
  return `shipLua ${names.length ? `${names.join(', ')} and ${last}` : last}`;
}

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
      'An agent in your terminal for your game: SDK, funnels and your data. Pro and up, or beta access; your own key or credits.',
    // Without the CLI on the plan, only beta testers can sign it in (own key included).
    value: (t) =>
      !t.cliChat
        ? 'Beta testers only'
        : t.hostedTiers.length > 0
          ? 'Included'
          : 'With your own key',
  },
  {
    key: 'cli_messages',
    label: 'Hosted chat messages',
    detail: 'shiplua chat messages on shipLua credits each month. Your own key is not counted.',
    value: (t) =>
      t.cliChat && t.cliMessages > 0 && t.hostedTiers.length > 0
        ? `${t.cliMessages.toLocaleString('en-US')} a month`
        : 'Own key only',
  },
  {
    key: 'hosted_models',
    label: 'Hosted models',
    detail:
      'shipLua Lite is fast and cheap, Plus is stronger, Max is the strongest. Your own key can use any model.',
    value: (t) => hostedTiersLabel(t.hostedTiers),
  },
  {
    key: 'own_ai',
    label: 'Your own AI key or AI tool',
    detail:
      'Your Anthropic key in the Studio plugin, or Claude Code, Codex or Cursor over MCP. No shipLua credits used.',
    value: () => 'Included',
  },
  {
    key: 'hosted_ai',
    label: 'shipLua credits through our server',
    detail: 'No key needed. Our server holds the AI keys; they are never sent to your computer.',
    value: (t) => (t.monthlyCredits > 0 ? `${credits(t.monthlyCredits)} a month` : '—'),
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
    value: (t) =>
      t.hostedTiers.length === 0 ? '—' : t.hardSpendCap === null ? 'None' : credits(t.hardSpendCap),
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
