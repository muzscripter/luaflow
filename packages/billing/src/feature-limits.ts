import { AppError } from '@luaflow/contracts';
import type { BillingPlan, TransactionClient } from '@luaflow/db';
import { PLAN_RANK, PLANS, planById } from './catalog.js';
import { effectivePlan } from './credits.js';

/** Things a plan allows a set number of. They are counts, never credits. */
export type CountedFeature = 'funnels' | 'experiments';

export interface FeatureCap {
  max: number;
  /** Counted across the studio, or per game. */
  per: 'studio' | 'game';
}

export type PlanFeatureLimits = Record<CountedFeature, FeatureCap>;

/** Server overrides (PLAN_FEATURE_LIMITS), e.g. {"FREE":{"funnels":{"max":2,"per":"studio"}}}. */
export type FeatureLimitOverrides = Partial<Record<BillingPlan, Partial<PlanFeatureLimits>>>;

/** Every plan has a number; nothing is unlimited. */
const DEFAULTS: Record<BillingPlan, PlanFeatureLimits> = {
  FREE: { funnels: { max: 1, per: 'studio' }, experiments: { max: 1, per: 'studio' } },
  CREATOR: { funnels: { max: 5, per: 'game' }, experiments: { max: 5, per: 'game' } },
  STUDIO: { funnels: { max: 20, per: 'game' }, experiments: { max: 20, per: 'game' } },
  STUDIO_PRO: { funnels: { max: 50, per: 'game' }, experiments: { max: 50, per: 'game' } },
};

export function featureLimitsFor(
  plan: BillingPlan,
  overrides: FeatureLimitOverrides = {},
): PlanFeatureLimits {
  return { ...DEFAULTS[plan], ...overrides[plan] };
}

const NOUN: Record<CountedFeature, [string, string]> = {
  funnels: ['funnel', 'funnels'],
  experiments: ['A/B test', 'A/B tests'],
};

/** What counts toward the cap, where it isn't obvious. */
const COUNTS_NOTE: Record<CountedFeature, string> = {
  funnels: '',
  experiments: ' Tests drafted in Studio count too; AI suggestions count only once you accept one.',
};

const counted = (n: number, feature: CountedFeature) =>
  `${n.toLocaleString('en-US')} ${NOUN[feature][n === 1 ? 0 : 1]}`;

const capText = (cap: FeatureCap, feature: CountedFeature) =>
  `${counted(cap.max, feature)}${cap.per === 'game' ? ' per game' : ''}`;

export interface FeatureLimitsOptions {
  overrides?: FeatureLimitOverrides;
  /** Where "upgrade" points people, e.g. https://shiplua.com/pricing. */
  pricingUrl?: string;
  clock?: () => Date;
}

/**
 * Per-plan count limits on things that cost to run (funnels, A/B tests). Checked inside the
 * creating transaction, with a count the caller supplies for the cap's scope, and refused with
 * one plain line: what is used, the plan, and what the next plan allows.
 */
export class FeatureLimits {
  constructor(private readonly options: FeatureLimitsOptions = {}) {}

  async planOf(tx: TransactionClient, orgId: string): Promise<BillingPlan> {
    const account = await tx.billingAccount.findUnique({ where: { orgId } });
    if (!account) return 'FREE';
    const comp = await tx.compPlan.findUnique({ where: { orgId } });
    return effectivePlan({ ...account, comp }, (this.options.clock ?? (() => new Date()))());
  }

  async assertCanAdd(
    tx: TransactionClient,
    input: {
      orgId: string;
      feature: CountedFeature;
      count: (per: FeatureCap['per']) => Promise<number>;
    },
  ): Promise<void> {
    // Serialize creates of this feature per studio until the transaction ends, so two requests
    // at once can't both see room under the cap. An advisory lock also covers studios with no
    // billing row yet (they count as Free).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`plan-limit:${input.feature}:${input.orgId}`}, 0))`;
    const plan = await this.planOf(tx, input.orgId);
    const cap = featureLimitsFor(plan, this.options.overrides)[input.feature];
    const used = await input.count(cap.per);
    if (used < cap.max) return;
    const next = PLANS.find(
      (candidate) =>
        PLAN_RANK[candidate.id] > PLAN_RANK[plan] &&
        featureLimitsFor(candidate.id, this.options.overrides)[input.feature].max > cap.max,
    );
    const upgrade = next
      ? ` Upgrade to ${next.name} for ${capText(featureLimitsFor(next.id, this.options.overrides)[input.feature], input.feature)}${this.options.pricingUrl ? `: ${this.options.pricingUrl}` : '.'}`
      : '';
    const scope = cap.per === 'game' ? ' for this game' : '';
    throw new AppError(
      'plan_limit_reached',
      `You've used ${cap.max === 1 ? 'your' : 'all'} ${counted(cap.max, input.feature)}${scope} on ${planById(plan).name}.${COUNTS_NOTE[input.feature]}${upgrade}`,
    );
  }
}
