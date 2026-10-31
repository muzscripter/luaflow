import { describe, expect, it } from 'vitest';
import {
  HOME_CARD_IDS,
  defaultHomeLayout,
  moveHomeCard,
  normalizeHomeLayout,
  toggleHomeCardHidden,
} from './home-layout.js';

describe('home-layout', () => {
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
