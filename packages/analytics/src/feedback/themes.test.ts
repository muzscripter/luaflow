import { describe, expect, it } from 'vitest';
import { feedbackTerms } from './themes.js';

const row = (body: string, rating: number | null = null) => ({ category: 'bug', rating, body });

describe('feedbackTerms', () => {
  it('counts each item once and prefers the repeated phrase over its words', () => {
    const terms = feedbackTerms([
      row('Stage 3 obby is too hard', 2),
      row('the stage 3 jump is impossible!!', 1),
      row('Stage 3 again... too hard', 3),
      row('love the pets', 5),
      row('pets are cute, love them', 5),
    ]);
    const byTerm = new Map(terms.map((t) => [t.term, t]));
    expect(byTerm.get('stage')).toBeUndefined();
    expect(byTerm.get('stage 3')?.count).toBe(3);
    expect(byTerm.get('hard')?.count).toBe(2);
    expect(byTerm.get('pets')).toMatchObject({ count: 2, averageRating: 5 });
    expect(byTerm.get('love')?.count).toBe(2);
    expect(terms.every((t) => t.count >= 2)).toBe(true);
  });

  it('ignores filler words and one-off mentions', () => {
    expect(feedbackTerms([row('the and you'), row('the and you'), row('dragon')])).toEqual([]);
  });
});
