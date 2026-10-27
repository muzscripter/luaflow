import type { MarketOpportunitiesResponse } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { limitOpportunities } from './opportunity-limit.js';

const page = (pageNo: number, cards: number, total: number) =>
  ({
    cards: Array.from({ length: cards }, (_, i) => ({ i })),
    total,
    page: pageNo,
    pageSize: 12,
    counts: {},
    isDemo: false,
    collecting: true,
  }) as unknown as MarketOpportunitiesResponse;

describe('limitOpportunities', () => {
  it('shows everything when the plan has no limit or few results exist', () => {
    expect(limitOpportunities(page(1, 12, 40), null)).toMatchObject({ locked: null });
    expect(limitOpportunities(page(1, 2, 2), 3).cards).toHaveLength(2);
  });

  it('keeps only the top results across pages and says how many are hidden', () => {
    const first = limitOpportunities(page(1, 12, 40), 3);
    expect(first.cards).toHaveLength(3);
    expect(first.locked).toEqual({ visible: 3, hidden: 37 });
    expect(limitOpportunities(page(2, 12, 40), 3).cards).toHaveLength(0);
    expect(limitOpportunities(page(2, 12, 40), 15).cards).toHaveLength(3);
  });
});
