import { CREDIT_PACKS, type BillingCatalogDto, type CreditPackId } from '@luaflow/contracts';
import type { BillingPlan } from '@luaflow/db';
import {
  DEFAULT_FREE_AUDIT_CREDITS,
  PLANS,
  PROMO_CREDIT_VALIDITY_DAYS,
  PURCHASED_CREDIT_VALIDITY_DAYS,
  TOP_UP_PACKS,
  TRIAL_CREDITS,
  TRIAL_DAYS,
} from './catalog.js';
import { aiBenefitRows, aiTermsFor, type AiTermsOverrides } from './ai-access.js';
import { notIncluded, planComparison, planKeyLimits } from './plan-cards.js';
import { entitlementsForPlan } from './entitlements.js';
import { HOLD_CREDITS } from './pricing.js';

export type PublicCatalogPurchasable = Partial<
  Record<Exclude<BillingPlan, 'FREE'> | CreditPackId, boolean>
>;

export interface PublicCatalogOptions {
  /** Paid plans/packs that currently have a Stripe price and can be bought here. */
  purchasable?: PublicCatalogPurchasable;
  /** Overrides catalog FREE freeAuditCredits (env FREE_AUDIT_ALLOWANCE). */
  freeAuditAllowance?: number;
  /** Limited demo experience is available on this server. */
  demoEnabled?: boolean;
  /** Per-plan hosted-AI terms (AI_PLAN_TERMS). */
  aiTerms?: AiTermsOverrides;
}

/**
 * Public plan catalog for pricing and unlock screens — no studio secrets.
 * The API and the web SSR fallback both use this so cards cannot drift from billing.
 */
export function buildPublicCatalog(options: PublicCatalogOptions = {}): BillingCatalogDto {
  const freeAuditAllowance = options.freeAuditAllowance ?? DEFAULT_FREE_AUDIT_CREDITS;
  const purchasable = options.purchasable ?? {};
  return {
    plans: PLANS.map((plan) => {
      const resolved = entitlementsForPlan(plan.id, {
        freeAuditAllowance: plan.id === 'FREE' ? freeAuditAllowance : plan.limits.freeAuditCredits,
      });
      return {
        id: plan.id,
        name: plan.name,
        priceUsdMonthly: plan.priceUsdMonthly,
        monthlyCredits: aiTermsFor(plan.id, options.aiTerms).monthlyCredits,
        summary: plan.summary,
        highlights: [...plan.highlights],
        keyLimits: planKeyLimits(plan.id, options.aiTerms),
        notIncluded: notIncluded(plan.id, options.aiTerms),
        limits: { ...resolved.limits },
        purchasable: plan.id !== 'FREE' && purchasable[plan.id] === true,
      };
    }),
    packs: TOP_UP_PACKS.filter((pack): pack is typeof pack & { id: CreditPackId } =>
      (CREDIT_PACKS as readonly string[]).includes(pack.id),
    ).map((pack) => ({
      id: pack.id,
      credits: pack.credits,
      priceUsd: pack.priceUsd,
      purchasable: purchasable[pack.id] === true,
    })),
    terms: {
      purchasedValidityDays: PURCHASED_CREDIT_VALIDITY_DAYS,
      promoValidityDays: PROMO_CREDIT_VALIDITY_DAYS,
      trialDays: TRIAL_DAYS,
      trialCredits: TRIAL_CREDITS,
    },
    holdEstimates: { ...HOLD_CREDITS },
    aiBenefits: aiBenefitRows(options.aiTerms),
    comparison: planComparison(options.aiTerms, freeAuditAllowance),
    freeAuditAllowance,
    demoEnabled: options.demoEnabled === true,
    earlyAccess: true,
  };
}
