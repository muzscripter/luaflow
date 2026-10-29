import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OidcError, RobloxSignIn } from './oidc.js';

let server: Server;
let base = '';
let privateKey: CryptoKey;
let nextIdToken = '';
let lastTokenBody = '';

beforeAll(async () => {
  const keys = await generateKeyPair('ES256');
  privateKey = keys.privateKey;
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' };
  server = createServer((req, res) => {
    if (req.url === '/oauth/v1/certs') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    if (req.url === '/oauth/v1/token') {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        lastTokenBody = body;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ access_token: 'at', id_token: nextIdToken }));
      });
      return;
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
});

const provider = () =>
  new RobloxSignIn({
    clientId: 'client-1',
    clientSecret: 'secret-1',
    redirectUri: 'https://luaflow.example/v1/auth/oauth/roblox/callback',
    baseUrl: base,
  });

async function idToken(claims: Record<string, unknown>, audience = 'client-1') {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
    .setIssuer(`${base}/oauth/`)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey);
}

describe('RobloxSignIn', () => {
  it('asks only for openid and profile, with PKCE', () => {
    const url = new URL(
      provider().authorizationUrl({ state: 's', nonce: 'n', codeChallenge: 'c' }),
    );
    expect(url.searchParams.get('scope')).toBe('openid profile');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('returns the verified Roblox user and sends the verifier', async () => {
    nextIdToken = await idToken({ sub: '12345', nonce: 'n1', preferred_username: 'builder' });
    const profile = await provider().complete('code-1', 'verifier-1', 'n1');
    expect(profile).toMatchObject({ subject: '12345', email: null, label: 'builder' });
    expect(new URLSearchParams(lastTokenBody).get('code_verifier')).toBe('verifier-1');
  });

  it('rejects a wrong nonce, a wrong audience and a non-numeric subject', async () => {
    nextIdToken = await idToken({ sub: '12345', nonce: 'other' });
    await expect(provider().complete('c', 'v', 'n1')).rejects.toBeInstanceOf(OidcError);
    nextIdToken = await idToken({ sub: '12345', nonce: 'n1' }, 'someone-else');
    await expect(provider().complete('c', 'v', 'n1')).rejects.toBeInstanceOf(OidcError);
    nextIdToken = await idToken({ sub: 'abc', nonce: 'n1' });
    await expect(provider().complete('c', 'v', 'n1')).rejects.toBeInstanceOf(OidcError);
  });
});

describe('allowlisted callback hosts', () => {
  it('uses the same selected URI in authorization and token exchange', async () => {
    const uri = 'https://shiplua.com/v1/auth/oauth/roblox/callback';
    const legacy = 'https://luaflow-web.onrender.com/v1/auth/oauth/roblox/callback';
    const p = new RobloxSignIn({
      clientId: 'client-1',
      clientSecret: 'secret-1',
      redirectUri: uri,
      allowedRedirectUris: [legacy],
      baseUrl: base,
    });
    nextIdToken = await idToken({ sub: '123', nonce: 'n' });
    expect(
      new URL(
        p.authorizationUrl({ state: 's', nonce: 'n', codeChallenge: 'c', redirectUri: legacy }),
      ).searchParams.get('redirect_uri'),
    ).toBe(legacy);
    await p.complete('code', 'verifier', 'n', legacy);
    expect(new URLSearchParams(lastTokenBody).get('redirect_uri')).toBe(legacy);
    expect(() =>
      p.authorizationUrl({
        state: 's',
        nonce: 'n',
        codeChallenge: 'c',
        redirectUri: 'https://evil.example/callback',
      }),
    ).toThrow('callback URI is not allowed');
    await expect(
      p.complete('code', 'verifier', 'n', 'https://evil.example/callback'),
    ).rejects.toThrow('callback URI is not allowed');
  });
});
