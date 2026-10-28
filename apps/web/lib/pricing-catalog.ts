import type { BillingCatalogDto } from '@luaflow/contracts';
import { apiUrl } from './api';

/**
 * Loads the public billing catalog from the API so pricing matches what the server enforces.
 * Falls back to null when the API is unreachable (page still renders a short notice).
 */
export async function loadPricingCatalog(): Promise<BillingCatalogDto | null> {
  try {
    const response = await fetch(apiUrl('/billing/catalog'), {
      next: { revalidate: 300 },
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    return (await response.json()) as BillingCatalogDto;
  } catch {
    return null;
  }
}
