import type { BillingCatalogDto, PlanDto } from '@luaflow/contracts';
import { serverApiOrigin } from './api-origin';

/**
 * Keep in sync with `packages/billing/src/catalog.ts` + HOLD_CREDITS / TRIAL_*.
 * Used when the API catalog cannot be reached at SSR (private network blips, deploys).
 * Cards must still render; purchasable stays false so checkout is not offered from stale data.
 */
const FALLBACK_PLANS: PlanDto[] = [
  {
    id: 'FREE',
    name: 'Individual',
    priceUsdMonthly: 0,
    monthlyCredits: 200,
    summary: 'Analytics, tasks, releases, LiveOps and a small hosted AI allowance.',
    highlights: [
      '200 AI credits a month',
      'Top 3 Market opportunities',
      '2 free AI code reviews',
      'Studio plugin and MCP',
    ],
    limits: {
      marketOpportunities: 3,
      marketIntelFull: false,
      marketCompareSlots: 2,
      marketFinderAdvanced: false,
      freeAuditCredits: 2,
      demoAiJobCap: null,
    },
    purchasable: false,
  },
  {
    id: 'CREATOR',
    name: 'Pro',
    priceUsdMonthly: 15,
    monthlyCredits: 1_000,
    summary: 'For a solo developer who uses the assistant most days.',
    highlights: [
      '1,000 AI credits a month',
      'Top 25 Market opportunities',
      'Advanced Market filters',
      'Everything in Individual',
    ],
    limits: {
      marketOpportunities: 25,
      marketIntelFull: false,
      marketCompareSlots: 4,
      marketFinderAdvanced: true,
      freeAuditCredits: 0,
      demoAiJobCap: null,
    },
    purchasable: false,
  },
  {
    id: 'STUDIO',
    name: 'Pro Plus',
    priceUsdMonthly: 39,
    monthlyCredits: 3_000,
    summary: 'For a small team with scheduled agents.',
    highlights: [
      '3,000 AI credits a month',
      'Every Market opportunity',
      'Full Market intelligence',
      'Scheduled agents for the team',
    ],
    limits: {
      marketOpportunities: null,
      marketIntelFull: true,
      marketCompareSlots: null,
      marketFinderAdvanced: true,
      freeAuditCredits: 0,
      demoAiJobCap: null,
    },
    purchasable: false,
  },
  {
    id: 'STUDIO_PRO',
    name: 'Enterprise',
    priceUsdMonthly: 99,
    monthlyCredits: 8_000,
    summary: 'For studios that run agents across several experiences.',
    highlights: [
      '8,000 AI credits a month',
      'Every Market opportunity',
      'Full Market intelligence',
      'Priority support from the team',
    ],
    limits: {
      marketOpportunities: null,
      marketIntelFull: true,
      marketCompareSlots: null,
      marketFinderAdvanced: true,
      freeAuditCredits: 0,
      demoAiJobCap: null,
    },
    purchasable: false,
  },
];

/** Local plan catalog so /pricing never blanks out when Stripe or the API is unreachable. */
export function fallbackPricingCatalog(): BillingCatalogDto {
  return {
    plans: FALLBACK_PLANS.map((plan) => ({
      ...plan,
      highlights: [...plan.highlights],
      limits: { ...plan.limits },
    })),
    packs: [
      { id: 'credits_1000', credits: 1_000, priceUsd: 10, purchasable: false },
      { id: 'credits_3000', credits: 3_000, priceUsd: 27, purchasable: false },
    ],
    terms: {
      purchasedValidityDays: 365,
      promoValidityDays: 90,
      trialDays: 7,
      trialCredits: 300,
    },
    holdEstimates: {
      conversation: 40,
      agent_run: 60,
      assistant_run: 20,
      ai_review: 80,
      ai_fix: 80,
    },
    freeAuditAllowance: 2,
    demoEnabled: false,
    earlyAccess: true,
  };
}

function looksLikeCatalog(value: unknown): value is BillingCatalogDto {
  if (!value || typeof value !== 'object') return false;
  const plans = (value as BillingCatalogDto).plans;
  return Array.isArray(plans) && plans.length > 0 && typeof plans[0]?.id === 'string';
}

/**
 * Loads the public billing catalog from the API so pricing matches what the server enforces.
 * Falls back to the local plan config when the API is unreachable so cards still render.
 */
export async function loadPricingCatalog(): Promise<BillingCatalogDto> {
  const origin = serverApiOrigin();
  if (!origin) return fallbackPricingCatalog();
  try {
    const response = await fetch(`${origin}/v1/billing/catalog`, {
      // Short TTL: a failed deploy window should not blank pricing for long once the API returns.
      next: { revalidate: 60 },
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return fallbackPricingCatalog();
    const body: unknown = await response.json();
    return looksLikeCatalog(body) ? body : fallbackPricingCatalog();
  } catch {
    return fallbackPricingCatalog();
  }
}
