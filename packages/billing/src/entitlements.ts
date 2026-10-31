import type { BillingPlan } from '@luaflow/db';
import { AppError } from '@luaflow/contracts';
import { planById, type PlanLimits } from './catalog.js';

/**
 * Feature keys the server checks in one place. Callers pass a plan's limits (from
 * limitsForUser / entitlementsForPlan) — never string-compare plan ids in feature code.
 */
export const ENTITLEMENT_FEATURES = [
  'market.opportunities',
  'market.intel.full',
  'market.compare',
  'market.finder.advanced',
  'audit.free_credit',
  'demo.limited',
] as const;
export type EntitlementFeature = (typeof ENTITLEMENT_FEATURES)[number];

export type MarketUnlockFeature = Extract<
  EntitlementFeature,
  'market.opportunities' | 'market.intel.full' | 'market.compare' | 'market.finder.advanced'
>;

/** What a locked Market click should show: what unlocks, whether demo helps, plan CTA. */
export interface MarketUnlockDto {
  feature: MarketUnlockFeature;
  title: string;
  body: string;
  /** Lowest paid plan that unlocks this, when a plan does. */
  unlocksOnPlan: BillingPlan | null;
  unlocksOnPlanName: string | null;
  /** True when a limited demo can preview a sample of this without a paid plan. */
  demoAvailable: boolean;
  cta: { label: string; href: 'billing' | 'demo' | 'signup' };
}

export interface ResolvedEntitlements {
  plan: BillingPlan;
  limits: PlanLimits;
  /** Early Access is invite-only posture, not a plan — never replaced by demo. */
  earlyAccess: true;
  /** Limited demo overlay (sample data / tight caps), separate from Early Access. */
  demo: boolean;
}

/** Resolve plan limits; demo overlay tightens caps without inventing a new BillingPlan id. */
export function entitlementsForPlan(
  plan: BillingPlan,
  options: { demo?: boolean; freeAuditAllowance?: number } = {},
): ResolvedEntitlements {
  const base = planById(plan).limits;
  const freeAudit =
    options.freeAuditAllowance !== undefined ? options.freeAuditAllowance : base.freeAuditCredits;
  let limits: PlanLimits = { ...base, freeAuditCredits: freeAudit };
  const demo = options.demo === true;
  if (demo) {
    limits = {
      ...limits,
      marketOpportunities: Math.min(limits.marketOpportunities ?? 3, 3),
      marketIntelFull: false,
      marketCompareSlots: Math.min(limits.marketCompareSlots ?? 2, 2),
      marketFinderAdvanced: false,
      freeAuditCredits: Math.min(freeAudit, 2),
      demoAiJobCap: limits.demoAiJobCap ?? 5,
    };
  }
  return { plan, limits, earlyAccess: true, demo };
}

export function marketUnlock(feature: MarketUnlockFeature): MarketUnlockDto {
  switch (feature) {
    case 'market.opportunities':
      return {
        feature,
        title: 'More Market opportunities',
        body: 'Your plan shows the top ranked opportunities. Pro unlocks the top 25; Pro Plus and Enterprise show every opportunity with full scores and reasons.',
        unlocksOnPlan: 'CREATOR',
        unlocksOnPlanName: planById('CREATOR').name,
        demoAvailable: true,
        cta: { label: 'See plans', href: 'billing' },
      };
    case 'market.intel.full':
      return {
        feature,
        title: 'Full game intelligence',
        body: 'Hourly history, similar games, chart ranks and the full profile unlock on Pro Plus and above. You still get the public snapshot and daily averages on every plan.',
        unlocksOnPlan: 'STUDIO',
        unlocksOnPlanName: planById('STUDIO').name,
        demoAvailable: true,
        cta: { label: 'See plans', href: 'billing' },
      };
    case 'market.compare':
      return {
        feature,
        title: 'Compare more games',
        body: 'Individual compares two games. Pro compares up to four with full daily series.',
        unlocksOnPlan: 'CREATOR',
        unlocksOnPlanName: planById('CREATOR').name,
        demoAvailable: false,
        cta: { label: 'See plans', href: 'billing' },
      };
    case 'market.finder.advanced':
      return {
        feature,
        title: 'Advanced Market filters',
        body: 'Momentum, opportunity score, found-early and growth-range filters unlock on Pro. Genre, name search and basic sorts stay free.',
        unlocksOnPlan: 'CREATOR',
        unlocksOnPlanName: planById('CREATOR').name,
        demoAvailable: false,
        cta: { label: 'See plans', href: 'billing' },
      };
  }
}

/** Throw a stable plan_limit_reached with unlock payload when a Market feature is locked. */
export function assertMarketEntitled(
  limits: PlanLimits,
  feature: Extract<
    EntitlementFeature,
    'market.intel.full' | 'market.compare' | 'market.finder.advanced'
  >,
  detail?: { compareCount?: number },
): void {
  if (feature === 'market.intel.full' && !limits.marketIntelFull) {
    throw lockedError(marketUnlock(feature));
  }
  if (feature === 'market.finder.advanced' && !limits.marketFinderAdvanced) {
    throw lockedError(marketUnlock(feature));
  }
  if (feature === 'market.compare') {
    const slots = limits.marketCompareSlots;
    const count = detail?.compareCount ?? 0;
    if (slots !== null && count > slots) {
      throw lockedError(marketUnlock(feature));
    }
  }
}

function lockedError(unlock: MarketUnlockDto): AppError {
  return new AppError('plan_limit_reached', unlock.title, [
    { path: 'entitlement', message: unlock.body },
    { path: 'feature', message: unlock.feature },
  ]);
}

/** Finder query fields that count as advanced (paid) filters. */
export const ADVANCED_FINDER_KEYS = [
  'momentum',
  'minOpportunity',
  'foundEarly',
  'minGrowth24h',
  'maxGrowth24h',
  'minGrowth7d',
  'maxGrowth7d',
  'minGrowth30d',
  'maxGrowth30d',
  'minVisitGrowth7d',
  'minPeakShare',
  'maxPeakShare',
] as const;

export function finderUsesAdvanced(
  query: Partial<Record<(typeof ADVANCED_FINDER_KEYS)[number], unknown>>,
): boolean {
  return ADVANCED_FINDER_KEYS.some((key) => {
    const value = query[key];
    if (value === undefined || value === null) return false;
    if (Array.isArray(value) && value.length === 0) return false;
    return true;
  });
}
