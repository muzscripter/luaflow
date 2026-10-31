import { describe, expect, it } from 'vitest';
import { parsePanes, withPane } from './agent-panes';

describe('chat panes', () => {
  const known = new Set(['a', 'b', 'c', 'd', 'e']);

  it('keeps known ids once, at most four', () => {
    expect(parsePanes('a,x,a,b,c,d,e', known)).toEqual(['a', 'b', 'c', 'd']);
    expect(parsePanes(null, known)).toEqual([]);
  });

  it('replaces the pane unless splitting, and drops the oldest past four', () => {
    expect(withPane(['a'], 'b', false)).toEqual(['b']);
    expect(withPane(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(withPane(['a', 'b', 'c', 'd'], 'e', true)).toEqual(['b', 'c', 'd', 'e']);
    expect(withPane(['a', 'b'], 'a', true)).toEqual(['a', 'b']);
  });
});
