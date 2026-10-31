import { describe, expect, it } from 'vitest';
import { evaluateCapabilities, GROUP_GAME_HINT, parseScopeString } from './capabilities.js';

const byCapability = (results: ReturnType<typeof evaluateCapabilities>) =>
  Object.fromEntries(results.map((r) => [r.capability, r.state]));

describe('capability discovery', () => {
  it('marks missing scopes as MISSING_SCOPE, never as empty data', () => {
    const results = evaluateCapabilities({
      method: 'ROBLOX_OAUTH',
      universeId: '42',
      scopes: parseScopeString('openid profile game-pass:read'),
      grantedUniverses: ['42'],
      universe: { ok: true, displayName: 'Shop' },
    });
    expect(byCapability(results)).toEqual({
      UNIVERSE_READ: 'AVAILABLE',
      DEVELOPER_PRODUCT_READ: 'MISSING_SCOPE',
      GAME_PASS_READ: 'AVAILABLE',
      ANALYTICS_READ: 'MISSING_SCOPE',
      INSTANCE_READ: 'UNSUPPORTED',
    });
  });

  it('treats an experience outside the OAuth grant as not covered', () => {
    const results = evaluateCapabilities({
      method: 'ROBLOX_OAUTH',
      universeId: '7',
      scopes: parseScopeString('developer-product:read game-pass:read'),
      grantedUniverses: ['42'],
      universe: { ok: false, detail: 'Roblox refused this request.' },
    });
    expect(new Set(results.map((r) => r.state))).toEqual(new Set(['MISSING_SCOPE', 'UNSUPPORTED']));
  });

  it('honours universe-limited API key scopes', () => {
    const results = evaluateCapabilities({
      method: 'ROBLOX_API_KEY',
      universeId: '42',
      scopes: [
        { scope: 'developer-product:read', universeId: '42' },
        { scope: 'game-pass:read', universeId: '99' },
        { scope: 'universe.place.instance:read', universeId: null },
      ],
      grantedUniverses: null,
      universe: { ok: true, displayName: 'Shop' },
    });
    expect(byCapability(results)).toMatchObject({
      DEVELOPER_PRODUCT_READ: 'AVAILABLE',
      GAME_PASS_READ: 'MISSING_SCOPE',
      INSTANCE_READ: 'AVAILABLE',
    });
  });

  it('treats a grant of every experience as covering this one', () => {
    const results = evaluateCapabilities({
      method: 'ROBLOX_OAUTH',
      universeId: '42',
      scopes: parseScopeString('universe.analytics:read'),
      grantedUniverses: 'all',
      universe: { ok: true, displayName: 'Shop' },
    });
    expect(byCapability(results).ANALYTICS_READ).toBe('AVAILABLE');
  });

  it('accepts the hyphenated analytics scope some API keys return', () => {
    const results = evaluateCapabilities({
      method: 'ROBLOX_API_KEY',
      universeId: '42',
      scopes: [{ scope: 'universe-analytics:read', universeId: '42' }],
      grantedUniverses: null,
      universe: { ok: true, displayName: 'Shop' },
    });
    expect(byCapability(results).ANALYTICS_READ).toBe('AVAILABLE');
  });

  it('parses scope strings strictly', () => {
    expect(parseScopeString('openid  profile <script> game-pass:read openid')).toEqual([
      { scope: 'openid', universeId: null },
      { scope: 'profile', universeId: null },
      { scope: 'game-pass:read', universeId: null },
    ]);
    expect(parseScopeString('universe-analytics:read')).toEqual([
      { scope: 'universe.analytics:read', universeId: null },
    ]);
  });
});

describe('group games', () => {
  const base = {
    method: 'ROBLOX_OAUTH' as const,
    universeId: '7',
    scopes: parseScopeString('universe.analytics:read'),
    grantedUniverses: ['8'],
    universe: { ok: true as const, displayName: 'Group game' },
  };

  it('tells people to authorize with group permission when a group game is not selected', () => {
    const results = evaluateCapabilities({ ...base, ownerKind: 'group' });
    const analytics = results.find((r) => r.capability === 'ANALYTICS_READ');
    expect(analytics?.state).toBe('MISSING_SCOPE');
    expect(analytics?.detail).toContain(GROUP_GAME_HINT);
  });

  it('leaves the hint off for games a person owns', () => {
    const results = evaluateCapabilities({ ...base, ownerKind: 'user' });
    expect(results.every((r) => !r.detail?.includes(GROUP_GAME_HINT))).toBe(true);
  });
});
