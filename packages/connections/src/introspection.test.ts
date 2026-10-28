import { describe, expect, it } from 'vitest';
import { parseIntrospection } from './roblox-http.js';

describe('API key introspection', () => {
  it('treats "*" universe access (all experiences, e.g. group keys) as unrestricted', () => {
    const info = parseIntrospection({
      name: 'Group analytics',
      enabled: true,
      expired: false,
      scopes: [{ name: 'universe.analytics', operations: ['read'], universeIds: ['*'] }],
    });
    expect(info.scopes).toEqual([{ scope: 'universe.analytics:read', universeId: null }]);
  });

  it('canonicalizes the hyphenated analytics scope', () => {
    const info = parseIntrospection({
      scopes: [{ name: 'universe-analytics', operations: ['read'], universeIds: ['42'] }],
    });
    expect(info.scopes).toEqual([{ scope: 'universe.analytics:read', universeId: '42' }]);
  });

  it('keeps numeric universe ids and drops anything that is not one', () => {
    const info = parseIntrospection({
      scopes: [{ name: 'game-pass', operations: ['read'], universeIds: [123, '456', 'abc', 1.5] }],
    });
    expect(info.scopes.map((s) => s.universeId)).toEqual(['123', '456', null, null]);
  });
});
