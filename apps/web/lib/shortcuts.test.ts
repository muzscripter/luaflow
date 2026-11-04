import { describe, expect, it } from 'vitest';
import { GO_SHORTCUTS, readGo } from './shortcuts.js';

describe('go shortcuts', () => {
  it('jumps on g then a letter, within the window', () => {
    const first = readGo('g', 1000, null);
    expect(first).toEqual({ pending: 1000, go: null });
    expect(readGo('i', 1500, first.pending).go?.label).toBe('Inbox');
    expect(readGo('g', 1500, first.pending).go?.label).toBe('Games');
  });

  it('ignores a late second key and unknown letters', () => {
    expect(readGo('i', 5000, 1000)).toEqual({ pending: null, go: null });
    expect(readGo('z', 1100, 1000).go).toBeNull();
    expect(readGo('x', 0, null)).toEqual({ pending: null, go: null });
  });

  it('has one shortcut per key', () => {
    const keys = GO_SHORTCUTS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
