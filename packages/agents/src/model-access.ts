import type { BillingPlanId, HostedTier } from '@luaflow/contracts';
import type { ModelOption } from './model-roster.js';

/**
 * A studio's hosted-model entitlement: its plan, the shipLua tiers that plan runs on credits
 * (from the plan's AI terms, AI_PLAN_TERMS), and whether it is exempt (staff, beta testers).
 */
export interface HostedModelAccess {
  plan: BillingPlanId;
  tiers: readonly HostedTier[];
  unrestricted: boolean;
}

/**
 * Whether a studio may run a roster model on hosted credits. Decided by the model's shipLua tier
 * (Lite, Plus, Max), not by a name pattern, so a model the server places in a tier follows it.
 * Own keys never reach here.
 */
export function planAllowsModel(
  access: HostedModelAccess,
  option: Pick<ModelOption, 'hostedTier' | 'provider'>,
): boolean {
  if (access.unrestricted || option.provider === 'mock') return true;
  return access.tiers.includes(option.hostedTier);
}
