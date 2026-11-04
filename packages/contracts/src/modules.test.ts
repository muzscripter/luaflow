import { describe, expect, it } from 'vitest';
import { STUDIO_MODULES, hiddenByModules } from './modules.js';

describe('studio modules', () => {
  it('have unique ids and hide nothing while all are on', () => {
    const ids = STUDIO_MODULES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    const all = hiddenByModules(
      STUDIO_MODULES.map((m) => ({ id: m.id, enabled: true, updatedAt: null })),
    );
    expect([...all.gameSlugs, ...all.studioPaths]).toEqual([]);
  });

  it('hides the menu items of modules that are off', () => {
    const hidden = hiddenByModules([
      { id: 'experiments', enabled: false, updatedAt: null },
      { id: 'market', enabled: false, updatedAt: null },
      { id: 'valuation', enabled: true, updatedAt: null },
    ]);
    expect([...hidden.gameSlugs].sort()).toEqual(['configs', 'experiments']);
    expect([...hidden.studioPaths]).toEqual(['/market']);
  });
});
