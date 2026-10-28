import 'server-only';
import { buildPublicCatalog } from '@luaflow/billing/public-catalog';
import type { BillingCatalogDto } from '@luaflow/contracts';
import { serverApiOrigin } from './api-origin';

/**
 * Local plan catalog so /pricing never blanks out when Stripe or the API is unreachable.
 * Derived from `@luaflow/billing` so cards stay aligned with what the server enforces.
 * purchasable stays false so checkout is not offered from stale offline data.
 */
export function fallbackPricingCatalog(): BillingCatalogDto {
  return buildPublicCatalog();
}

function looksLikeCatalog(value: unknown): value is BillingCatalogDto {
  if (!value || typeof value !== 'object') return false;
  const plans = (value as BillingCatalogDto).plans;
  return Array.isArray(plans) && plans.length > 0 && typeof plans[0]?.id === 'string';
}

/**
 * Loads the public billing catalog from the API so pricing matches what the server enforces.
 * Falls back to the billing package catalog when the API is unreachable so cards still render.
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
