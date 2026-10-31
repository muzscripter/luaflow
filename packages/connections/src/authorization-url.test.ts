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

  it('sends exactly the parameters of the last working connect (2026-10-27), with no prompt', () => {
    const url = new URL(
      adapter.authorizationUrl({
        state: 's',
        nonce: 'n',
        codeChallenge: 'c',
        scopes: ['openid', 'profile', 'universe.analytics:read'],
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe('https://apis.roblox.com/oauth/v1/authorize');
    expect([...url.searchParams.keys()]).toEqual([
      'client_id',
      'redirect_uri',
      'scope',
      'response_type',
      'state',
      'nonce',
      'code_challenge',
      'code_challenge_method',
    ]);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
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

it('keeps connection authorization and exchange on one allowlisted callback host', async () => {
  const primary = 'https://shiplua.com/v1/connections/roblox/oauth/callback';
  const legacy = 'https://luaflow-web.onrender.com/v1/connections/roblox/oauth/callback';
  let tokenBody = '';
  const adapter = new RobloxHttpAdapter({
    clientId: 'client',
    clientSecret: 'secret',
    redirectUri: primary,
    allowedRedirectUris: [legacy],
    fetch: (_url, init) => {
      tokenBody =
        typeof init?.body === 'string'
          ? init.body
          : init?.body instanceof URLSearchParams
            ? init.body.toString()
            : '';
      return Promise.resolve(
        new Response(
          JSON.stringify({
            access_token: 'a',
            refresh_token: 'r',
            expires_in: 900,
            token_type: 'Bearer',
            scope: 'openid',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    },
  });
  const params = { state: 's', nonce: 'n', codeChallenge: 'c', scopes: ['openid'] };
  expect(
    new URL(adapter.authorizationUrl({ ...params, redirectUri: legacy })).searchParams.get(
      'redirect_uri',
    ),
  ).toBe(legacy);
  await adapter.exchangeCode('code', 'verifier', legacy);
  expect(new URLSearchParams(tokenBody).get('redirect_uri')).toBe(legacy);
  expect(() =>
    adapter.authorizationUrl({ ...params, redirectUri: 'https://evil.example/callback' }),
  ).toThrow('not allowlisted');
});
