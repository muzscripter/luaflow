import type { AccountLimitOverrides } from './account-limits.js';
import { CREDIT_PACKS, type BillingCatalogDto, type CreditPackId } from '@luaflow/contracts';
import type { BillingPlan } from '@luaflow/db';
import {
  DEFAULT_FREE_AUDIT_CREDITS,
  PLANS,
  planById,
  PROMO_CREDIT_VALIDITY_DAYS,
  PURCHASED_CREDIT_VALIDITY_DAYS,
  TOP_UP_PACKS,
  TRIAL_CREDITS,
  TRIAL_DAYS,
} from './catalog.js';
import { aiBenefitRows, aiTermsFor, type AiTermsOverrides } from './ai-access.js';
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
  accountLimits?: AccountLimitOverrides;
}

/**
 * Public plan catalog for pricing and unlock screens — no studio secrets.
 * The API and the web SSR fallback both use this so cards cannot drift from billing.
 */
export function buildPublicCatalog(options: PublicCatalogOptions = {}): BillingCatalogDto {
  const freeAuditAllowance = options.freeAuditAllowance ?? DEFAULT_FREE_AUDIT_CREDITS;
  const purchasable = options.purchasable ?? {};
  return {
    plans: PLANS.map((definition) => {
      const plan = planById(definition.id);
      const account = options.accountLimits?.[plan.id];
      const resolved = entitlementsForPlan(plan.id, {
        freeAuditAllowance: plan.id === 'FREE' ? freeAuditAllowance : plan.limits.freeAuditCredits,
      });
      return {
        id: plan.id,
        name: plan.name,
        priceUsdMonthly: plan.priceUsdMonthly,
        monthlyCredits: aiTermsFor(plan.id, options.aiTerms).monthlyCredits,
        summary: plan.summary,
        highlights: [
          `${aiTermsFor(plan.id, options.aiTerms).monthlyCredits.toLocaleString('en-US')} AI credits a month`,
          ...plan.highlights,
        ],
        limits: {
          ...resolved.limits,
          ...(account?.games !== undefined ? { maxGames: account.games } : {}),
          ...(account?.studios !== undefined ? { maxStudios: account.studios } : {}),
        },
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
    freeAuditAllowance,
    demoEnabled: options.demoEnabled === true,
    earlyAccess: true,
  };
}
