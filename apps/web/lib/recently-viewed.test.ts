import { beforeEach, describe, expect, it } from 'vitest';
import { listRecent, pushRecent } from './recently-viewed.js';

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: storage },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
  });
});

describe('recently-viewed', () => {
  it('records newest first and dedupes paths', () => {
    pushRecent('org', '/tasks', 'Tasks');
    pushRecent('org', '/liveops', 'LiveOps');
    pushRecent('org', '/tasks', 'Tasks');
    const list = listRecent('org');
    expect(list.map((e) => e.path)).toEqual(['/tasks', '/liveops']);
  });

  it('never lists a redirect-only old link, new or already stored', () => {
    pushRecent('org', '/experiences/g1/distributions', 'distributions');
    expect(listRecent('org')).toEqual([]);
    store.set(
      'shiplua:recent:org',
      JSON.stringify([
        { path: '/experiences/g1/distributions', label: 'distributions', at: 1 },
        { path: '/experiences/g1/explore', label: 'Explore', at: 2 },
      ]),
    );
    expect(listRecent('org').map((e) => e.path)).toEqual(['/experiences/g1/explore']);
  });

  it('caps at eight entries', () => {
    for (let i = 0; i < 12; i += 1) {
      pushRecent('org', `/p/${i}`, `Page ${i}`);
    }
    expect(listRecent('org')).toHaveLength(8);
    expect(listRecent('org')[0]?.path).toBe('/p/11');
  });
});
