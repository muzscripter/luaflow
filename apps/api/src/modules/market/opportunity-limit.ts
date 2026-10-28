import {
  MARKET_LOCKED_PREVIEW_COUNT,
  marketUnlock,
} from '@luaflow/billing';
import type {
  MarketLockedOpportunityTeaser,
  MarketOpportunitiesResponse,
  MarketOpportunityCardDto,
} from '@luaflow/contracts';

/**
 * Keeps the best `allowed` opportunities in full (ranked best first) and attaches redacted
 * teasers for a few locked rows. Teasers never include scores, reasons or daily series.
 */
export function limitOpportunities(
  result: MarketOpportunitiesResponse,
  allowed: number | null,
): MarketOpportunitiesResponse {
  if (allowed === null || result.total <= allowed) {
    return { ...result, locked: null };
  }
  const start = (result.page - 1) * result.pageSize;
  const visible = Math.max(0, Math.min(result.cards.length, allowed - start));
  const fullCards = result.cards.slice(0, visible);
  const lockedSource = result.cards.slice(visible, visible + MARKET_LOCKED_PREVIEW_COUNT);
  const previews = lockedSource.map((card, index) => toTeaser(card, visible + index));
  return {
    ...result,
    cards: fullCards,
    locked: {
      visible: allowed,
      hidden: result.total - allowed,
      previews,
      unlock: marketUnlock('market.opportunities'),
    },
  };
}

/** Non-identifying teaser; never includes universe id, name, scores or series. */
export function toTeaser(
  card: MarketOpportunityCardDto,
  slot: number,
): MarketLockedOpportunityTeaser {
  return {
    slot,
    genre: card.game.genre ?? null,
    locked: true,
  };
}
