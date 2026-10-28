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

  it('caps at eight entries', () => {
    for (let i = 0; i < 12; i += 1) {
      pushRecent('org', `/p/${i}`, `Page ${i}`);
    }
    expect(listRecent('org')).toHaveLength(8);
    expect(listRecent('org')[0]?.path).toBe('/p/11');
  });
});
