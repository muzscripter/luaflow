import type { BillingPlan } from '@luaflow/db';
import { aiBenefitRows, aiTermsFor, type AiTermsOverrides } from './ai-access.js';
import { PLAN_RANK, PLANS, planById, type PlanDefinition } from './catalog.js';

/**
 * The limits every plan card lists, worded the same way and in the same order on every plan.
 * Credits come from the hosted-AI terms, so AI_PLAN_TERMS changes the cards too.
 */
export function planKeyLimits(id: BillingPlan, aiTerms: AiTermsOverrides = {}): string[] {
  const { limits } = planById(id);
  const { monthlyCredits } = aiTermsFor(id, aiTerms);
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
  const scope =
    limits.maxGames === null && limits.maxStudios === null
      ? 'Unlimited games and studios'
      : limits.maxStudios === 1
        ? `${plural(limits.maxGames ?? 0, 'game')}, 1 studio`
        : `${plural(limits.maxGames ?? 0, 'game')} across up to ${plural(limits.maxStudios ?? 0, 'studio')}`;
  return [
    scope,
    monthlyCredits > 0
      ? `${monthlyCredits.toLocaleString('en-US')} AI credits a month`
      : 'AI with your own key',
    limits.marketOpportunities === null
      ? 'Every Market opportunity'
      : `Top ${limits.marketOpportunities} Market opportunities`,
  ];
}

type Has = (plan: PlanDefinition, aiTerms: AiTermsOverrides) => boolean;

/** Rows the plan cards compare. A plan lists the ones it lacks but a bigger plan has. */
const COMPARED_FEATURES: readonly { label: string; has: Has }[] = [
  { label: 'Advanced Market filters', has: (plan) => plan.limits.marketFinderAdvanced },
  { label: 'Full Market intelligence', has: (plan) => plan.limits.marketIntelFull },
  { label: 'Scheduled agents', has: (plan) => plan.extras.scheduledAgents },
  // Same switch as the server gate for hosted `shiplua chat` (cliAccess). Own keys work on every plan.
  {
    label: 'shiplua chat on shipLua credits',
    has: (plan, aiTerms) => {
      const terms = aiTermsFor(plan.id, aiTerms);
      return terms.cliChat && terms.hostedTiers.length > 0;
    },
  },
  { label: 'Priority support', has: (plan) => plan.extras.prioritySupport },
];

/** What this plan does not include that a higher plan does, in card order. */
export function notIncluded(id: BillingPlan, aiTerms: AiTermsOverrides = {}): string[] {
  const plan = planById(id);
  const higher = PLANS.filter((other) => PLAN_RANK[other.id] > PLAN_RANK[id]);
  return COMPARED_FEATURES.filter(
    (feature) => !feature.has(plan, aiTerms) && higher.some((other) => feature.has(other, aiTerms)),
  ).map((feature) => feature.label);
}

type Value = string | boolean;
type Row = { key: string; label: string; values: Record<BillingPlan, Value> };

const perPlan = (value: (plan: PlanDefinition) => Value): Record<BillingPlan, Value> =>
  Object.fromEntries(PLANS.map((plan) => [plan.id, value(plan)])) as Record<BillingPlan, Value>;

/**
 * The pricing page's compare table: every plan on every row, so what a plan lacks shows as a
 * dash in one place instead of a list on each card. Built from the same limits, extras and
 * hosted-AI terms the server enforces, so AI_PLAN_TERMS changes it too.
 */
export function planComparison(
  aiTerms: AiTermsOverrides = {},
  /** FREE_AUDIT_ALLOWANCE: the server's free AI-review runs on Individual, over the catalog default. */
  freeAuditAllowance?: number,
): { title: string; rows: Row[] }[] {
  const ai = Object.fromEntries(aiBenefitRows(aiTerms).map((row) => [row.key, row]));
  const fromAi = (key: string, label?: string): Row[] => {
    const row = ai[key];
    if (!row) return [];
    // "Included" / "—" read better as a check or a dash in a table.
    const values = perPlan((plan) => {
      const text = row.values[plan.id];
      return text === 'Included' ? true : text === '—' ? false : text;
    });
    return [{ key, label: label ?? row.label, values }];
  };
  const scope = (plan: PlanDefinition) => planKeyLimits(plan.id, aiTerms)[0] ?? '';
  const hostedAi = (plan: PlanDefinition) => aiTermsFor(plan.id, aiTerms).hostedTiers.length > 0;
  const sections: { title: string; rows: Row[] }[] = [
    {
      title: 'Audit and secure',
      rows: [
        {
          key: 'security_checks',
          label: 'Security checks from the Studio plugin',
          values: perPlan(() => true),
        },
        {
          key: 'ai_audits',
          label: 'AI security audits of your scripts',
          values: perPlan(hostedAi),
        },
        {
          key: 'ai_fixes',
          label: 'AI fix suggestions in Studio',
          values: perPlan(hostedAi),
        },
        {
          // Free runs only exist where the plan has shipLua AI; Individual sees no review offer.
          key: 'free_reviews',
          label: 'Free AI audits',
          values: perPlan((plan) => {
            const runs =
              plan.id === 'FREE'
                ? (freeAuditAllowance ?? plan.limits.freeAuditCredits)
                : plan.limits.freeAuditCredits;
            return hostedAi(plan) && runs > 0 ? String(runs) : false;
          }),
        },
      ],
    },
    {
      title: 'Usage',
      rows: [
        { key: 'scope', label: 'Games and studios', values: perPlan(scope) },
        {
          key: 'credits',
          label: 'AI credits a month',
          values: perPlan((plan) => {
            const { monthlyCredits } = aiTermsFor(plan.id, aiTerms);
            return monthlyCredits > 0 ? monthlyCredits.toLocaleString('en-US') : false;
          }),
        },
        ...fromAi('setup_credit'),
        ...fromAi('spend_cap'),
      ],
    },
    {
      title: 'Market',
      rows: [
        {
          key: 'market_opportunities',
          label: 'Market opportunities',
          values: perPlan(({ limits }) =>
            limits.marketOpportunities === null ? 'All' : `Top ${limits.marketOpportunities}`,
          ),
        },
        {
          key: 'market_filters',
          label: 'Advanced Market filters',
          values: perPlan(({ limits }) => limits.marketFinderAdvanced),
        },
        {
          key: 'market_intel',
          label: 'Full Market intelligence',
          values: perPlan(({ limits }) => limits.marketIntelFull),
        },
      ],
    },
    {
      title: 'AI and agents',
      rows: [
        ...fromAi('hosted_models'),
        ...fromAi('cli_chat', 'shiplua chat in your terminal'),
        ...fromAi('own_ai'),
        {
          key: 'scheduled_agents',
          label: 'Scheduled agents',
          values: perPlan((plan) => plan.extras.scheduledAgents),
        },
      ],
    },
    {
      title: 'Support',
      rows: [
        {
          key: 'priority_support',
          label: 'Priority support',
          values: perPlan((plan) => plan.extras.prioritySupport),
        },
      ],
    },
  ];
  // A row no plan has (such as free audits when no plan grants them) is left out.
  return sections
    .map((section) => ({
      ...section,
      rows: section.rows.filter((row) => Object.values(row.values).some((v) => v !== false)),
    }))
    .filter((section) => section.rows.length > 0);
}
