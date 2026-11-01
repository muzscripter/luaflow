import { describe, expect, it } from 'vitest';
import {
  HOME_CARD_IDS,
  cardFromHash,
  cardsForQuestion,
  defaultHomeLayout,
  homeCardQuestion,
  moveHomeCard,
  normalizeHomeLayout,
  toggleHomeCardHidden,
} from './home-layout.js';

describe('home-layout', () => {
  it('puts the old studio pages under their question', () => {
    expect(homeCardQuestion('monetization')).toBe('how');
    expect(homeCardQuestion('reviews')).toBe('monitored');
    expect(homeCardQuestion('proposals')).toBe('queue');
  });

  it('lists a question’s visible cards in the member’s order', () => {
    const layout = normalizeHomeLayout({
      order: ['monetization', 'games', 'vitals'],
      hidden: ['games'],
    });
    // Cards added later (realtime) append after the stored order.
    expect(cardsForQuestion(layout, 'how')).toEqual(['monetization', 'vitals', 'realtime']);
    expect(cardsForQuestion(layout, 'queue')).toEqual(['proposals', 'runs', 'upcoming']);
  });

  it('reads a card from a URL hash', () => {
    expect(cardFromHash('#reviews')).toBe('reviews');
    expect(cardFromHash('monetization')).toBe('monetization');
    expect(cardFromHash('#nope')).toBeNull();
    expect(cardFromHash('')).toBeNull();
  });

  it('defaults to every card visible in six-question order', () => {
    expect(defaultHomeLayout()).toEqual({ order: [...HOME_CARD_IDS], hidden: [] });
  });

  it('drops unknown ids and appends missing ones', () => {
    const layout = normalizeHomeLayout({
      order: ['games', 'nope', 'attention', 'games'],
      hidden: ['attention', 'bogus'],
    });
    expect(layout.order[0]).toBe('games');
    expect(layout.order[1]).toBe('attention');
    expect(layout.order).toContain('kpis');
    expect(layout.order).toHaveLength(HOME_CARD_IDS.length);
    expect(layout.hidden).toEqual(['attention']);
  });

  it('moves a card and toggles hidden', () => {
    const order = moveHomeCard(['games', 'attention', 'releases'], 0, 2);
    expect(order).toEqual(['attention', 'releases', 'games']);
    expect(toggleHomeCardHidden(['games'], 'attention')).toEqual(['games', 'attention']);
    expect(toggleHomeCardHidden(['games', 'attention'], 'games')).toEqual(['attention']);
  });
});
