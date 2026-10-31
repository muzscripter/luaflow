import type { BillingPlanId } from '@luaflow/contracts';
import type { ModelOption } from './model-roster.js';

/** A studio's hosted-model entitlement: its plan, and whether it is exempt (staff, beta testers). */
export interface HostedModelAccess {
  plan: BillingPlanId;
  unrestricted: boolean;
}

/** Roster tiers each plan may use with credits. Keep in step with HOSTED_MODELS in billing. */
const PLAN_TIERS: Record<BillingPlanId, readonly ModelOption['tier'][] | 'all'> = {
  FREE: ['fast'],
  CREATOR: ['fast', 'balanced'],
  STUDIO: 'all',
  STUDIO_PRO: 'all',
};

/**
 * Whether a studio may run a roster model on hosted credits. Decided by the roster entry's tier
 * (Haiku is "fast", Sonnet "balanced", Opus and Fable "deep"), not by a name pattern, so a new
 * model id the roster lists is placed by its tier. Own keys never reach here.
 */
export function planAllowsModel(
  access: HostedModelAccess,
  option: Pick<ModelOption, 'tier' | 'provider'>,
): boolean {
  if (access.unrestricted || option.provider === 'mock') return true;
  const tiers = PLAN_TIERS[access.plan];
  return tiers === 'all' || tiers.includes(option.tier);
}
