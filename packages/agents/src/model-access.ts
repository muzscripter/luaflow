import type { BillingPlanId } from '@luaflow/contracts';

/** Hosted model access; locally supplied keys do not use hosted plan entitlements. */
export function planAllowsModel(plan: BillingPlanId, model: string, isMock = false): boolean {
  if (isMock || plan === 'STUDIO' || plan === 'STUDIO_PRO') return true;
  return /^claude-haiku-/.test(model) || (plan === 'CREATOR' && /^claude-sonnet-/.test(model));
}
