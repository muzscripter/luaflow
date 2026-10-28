import { describe, expect, it } from 'vitest';
import { OAUTH_SCOPES, evaluateCapabilities, parseScopeString } from './capabilities.js';
import { RobloxHttpAdapter } from './roblox-http.js';

const byCapability = (results: ReturnType<typeof evaluateCapabilities>) =>
  Object.fromEntries(results.map((r) => [r.capability, r.state]));

describe('connect OAuth scopes', () => {
  it('requests the verified read scopes, including analytics', () => {
    // Sign-in is a different flow (openid and profile only). Connecting a game asks for
    // identity plus the read scopes in ADR-0007 and doc 06. No write scopes.
    expect([...OAUTH_SCOPES]).toEqual([
      'openid',
      'profile',
      'developer-product:read',
      'game-pass:read',
      'universe.analytics:read',
    ]);
    const url = new URL(
      new RobloxHttpAdapter({
        clientId: 'client',
        clientSecret: 'secret',
        redirectUri: 'https://app.example/callback',
      }).authorizationUrl({
        state: 'state',
        nonce: 'nonce',
        codeChallenge: 'challenge',
        scopes: OAUTH_SCOPES,
      }),
    );
    expect(url.origin + url.pathname).toBe('https://apis.roblox.com/oauth/v1/authorize');
    expect(url.searchParams.get('scope')).toBe(OAUTH_SCOPES.join(' '));
    expect(url.searchParams.get('scope')).not.toMatch(/:write/);
  });
});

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

  it('parses scope strings strictly', () => {
    expect(parseScopeString('openid  profile <script> game-pass:read openid')).toEqual([
      { scope: 'openid', universeId: null },
      { scope: 'profile', universeId: null },
      { scope: 'game-pass:read', universeId: null },
    ]);
  });
});
