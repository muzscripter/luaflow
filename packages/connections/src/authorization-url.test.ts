import { describe, expect, it } from 'vitest';
import { ROBLOX_RECONNECT_PROMPT } from '@luaflow/contracts';
import { RobloxHttpAdapter } from './roblox-http.js';

describe('RobloxHttpAdapter.authorizationUrl', () => {
  const adapter = new RobloxHttpAdapter({
    clientId: 'client',
    clientSecret: 'secret',
    redirectUri: 'https://app.example/callback',
    baseUrl: 'https://apis.roblox.com',
  });

  it('omits prompt on first connect', () => {
    const url = new URL(
      adapter.authorizationUrl({
        state: 's',
        nonce: 'n',
        codeChallenge: 'c',
        scopes: ['openid', 'universe.analytics:read'],
      }),
    );
    expect(url.searchParams.get('prompt')).toBeNull();
  });

  it('passes login consent select_account on reconnect (Roblox third-party requirement)', () => {
    const url = new URL(
      adapter.authorizationUrl({
        state: 's',
        nonce: 'n',
        codeChallenge: 'c',
        scopes: ['openid', 'universe.analytics:read'],
        prompt: ROBLOX_RECONNECT_PROMPT,
      }),
    );
    expect(url.searchParams.get('prompt')).toBe('login consent select_account');
    expect(url.searchParams.get('scope')).toContain('universe.analytics:read');
  });
});
