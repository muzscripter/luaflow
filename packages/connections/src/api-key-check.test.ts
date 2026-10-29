import { describe, expect, it } from 'vitest';
import { summarizeApiKey } from './api-key-check.js';

describe('summarizeApiKey', () => {
  it('lists missing read scopes, write scopes and limited universes', () => {
    const summary = summarizeApiKey({
      name: 'Studio key',
      enabled: true,
      expired: false,
      expiresAt: new Date('2026-12-01T00:00:00.000Z'),
      scopes: [
        { scope: 'universe-analytics:read', universeId: '42' },
        { scope: 'game-pass:read', universeId: '42' },
        { scope: 'universe-places:write', universeId: '42' },
        { scope: 'openid', universeId: null },
      ],
    });
    expect(summary).toEqual({
      name: 'Studio key',
      expiresAt: '2026-12-01T00:00:00.000Z',
      universeIds: ['42'],
      missingScopes: ['developer-product:read', 'universe.place.instance:read'],
      writeScopes: ['universe-places:write'],
    });
  });
});
