import type { MarketOpportunitiesResponse } from '@luaflow/contracts';

/**
 * Keeps the best `allowed` opportunities (results are ranked best first across pages) and says
 * how many more a bigger plan would show. The counts per kind stay, so people see what exists.
 */
export function limitOpportunities(
  result: MarketOpportunitiesResponse,
  allowed: number | null,
): MarketOpportunitiesResponse {
  if (allowed === null || result.total <= allowed) return { ...result, locked: null };
  const start = (result.page - 1) * result.pageSize;
  const visible = Math.max(0, Math.min(result.cards.length, allowed - start));
  return {
    ...result,
    cards: result.cards.slice(0, visible),
    locked: { visible: allowed, hidden: result.total - allowed },
  };
}
