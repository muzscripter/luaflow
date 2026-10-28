import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from 'jose';

/**
 * A local stand-in for apis.roblox.com, implementing just enough of OAuth 2.0 and Open Cloud
 * to test the real HTTP adapter end to end: PKCE, signed ID tokens, single-use refresh
 * tokens, revocation, granted resources and API key introspection.
 */
export class FakeRoblox {
  readonly clientId = 'fake-client-id';
  readonly clientSecret = 'fake-client-secret-value';
  /** Tamper switches for negative tests. */
  idTokenAudience: string | null = null;
  idTokenNonceOverride: string | null = null;
  grantedScopes = 'openid profile developer-product:read game-pass:read';
  grantedUniverseIds = ['42'];
  /** How `/oauth/v1/token/resources` reports the universe ids the person selected. */
  universeIdFormat: 'string' | 'number' | 'star' = 'string';
  refreshCalls = 0;
  revoked: string[] = [];
  private server: Server | null = null;
  private privateKey: CryptoKey | null = null;
  private jwk: JWK | null = null;
  private readonly codes = new Map<string, { nonce: string; challenge: string }>();
  private readonly refreshTokens = new Set<string>();
  private readonly accessTokens = new Set<string>();
  readonly apiKeys = new Map<string, { scopes: unknown[]; enabled: boolean; expired: boolean }>();
  baseUrl = '';
  /** Analytics requests received, for assertions. */
  readonly analyticsRequests: unknown[] = [];

  async start(): Promise<void> {
    const { privateKey, publicKey } = await generateKeyPair('ES256');
    this.privateKey = privateKey;
    this.jwk = { ...(await exportJWK(publicKey)), kid: 'fake-1', alg: 'ES256', use: 'sig' };
    this.server = createServer((request, response) => {
      void this.handle(request).then(
        ({ status, body }) => {
          response.writeHead(status, { 'content-type': 'application/json' });
          response.end(JSON.stringify(body));
        },
        () => {
          response.writeHead(500);
          response.end('{}');
        },
      );
    });
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve));
    const { port } = this.server.address() as AddressInfo;
    this.baseUrl = `http://127.0.0.1:${port}`;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.server?.close(() => resolve()));
  }

  /** What Roblox does when the user approves: remembers the request and issues a code. */
  approve(authorizationUrl: string): { code: string; state: string } {
    const url = new URL(authorizationUrl);
    const code = randomBytes(16).toString('hex');
    this.codes.set(code, {
      nonce: url.searchParams.get('nonce') ?? '',
      challenge: url.searchParams.get('code_challenge') ?? '',
    });
    return { code, state: url.searchParams.get('state') ?? '' };
  }

  isLiveRefreshToken(token: string) {
    return this.refreshTokens.has(token);
  }

  /** As if the user removed shipLua's access in their Roblox settings. */
  forgetRefreshTokens() {
    this.refreshTokens.clear();
  }

  private async handle(request: IncomingMessage): Promise<{ status: number; body: unknown }> {
    const url = new URL(request.url ?? '/', this.baseUrl);
    const raw = await new Promise<string>((resolve) => {
      let data = '';
      request.on('data', (chunk: Buffer) => (data += chunk.toString('utf8')));
      request.on('end', () => resolve(data));
    });
    const form = new URLSearchParams(raw);

    if (url.pathname === '/oauth/v1/certs') {
      return { status: 200, body: { keys: [this.jwk] } };
    }
    if (url.pathname.startsWith('/oauth/v1/token')) {
      if (
        form.get('client_id') !== this.clientId ||
        form.get('client_secret') !== this.clientSecret
      ) {
        return { status: 401, body: { error: 'invalid_client' } };
      }
    }
    if (url.pathname === '/oauth/v1/token') {
      if (form.get('grant_type') === 'authorization_code') {
        const entry = this.codes.get(form.get('code') ?? '');
        this.codes.delete(form.get('code') ?? '');
        const challenge = createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url');
        if (!entry || challenge !== entry.challenge) {
          return { status: 400, body: { error: 'invalid_grant' } };
        }
        return { status: 200, body: await this.tokens(entry.nonce) };
      }
      if (form.get('grant_type') === 'refresh_token') {
        this.refreshCalls += 1;
        const token = form.get('refresh_token') ?? '';
        if (!this.refreshTokens.delete(token)) {
          return { status: 400, body: { error: 'invalid_grant' } };
        }
        // Slow enough that a concurrent caller would race without a lock.
        await new Promise((resolve) => setTimeout(resolve, 150));
        return { status: 200, body: await this.tokens(null) };
      }
      return { status: 400, body: { error: 'unsupported_grant_type' } };
    }
    if (url.pathname === '/oauth/v1/token/revoke') {
      const token = form.get('token') ?? '';
      this.refreshTokens.delete(token);
      this.revoked.push(token);
      return { status: 200, body: {} };
    }
    if (url.pathname === '/oauth/v1/token/resources') {
      if (!this.accessTokens.has(form.get('token') ?? '')) {
        return { status: 401, body: { error: 'invalid_token' } };
      }
      return {
        status: 200,
        body: {
          resource_infos: [
            {
              owner: { id: '1001', type: 'User' },
              resources: {
                universe: {
                  ids:
                    this.universeIdFormat === 'star'
                      ? ['*']
                      : this.universeIdFormat === 'number'
                        ? this.grantedUniverseIds.map((id) => Number(id))
                        : this.grantedUniverseIds,
                },
              },
            },
          ],
        },
      };
    }
    if (url.pathname === '/api-keys/v1/introspect') {
      const { apiKey } = JSON.parse(raw || '{}') as { apiKey?: string };
      const key = apiKey ? this.apiKeys.get(apiKey) : undefined;
      if (!key) {
        return { status: 401, body: { error: 'invalid_api_key' } };
      }
      return { status: 200, body: { name: 'CI key', ...key } };
    }
    const metrics = /^\/analytics-query-api\/v1\/universes\/(\d+)\/metrics$/.exec(url.pathname);
    if (metrics || url.pathname === '/analytics-query-api/operations/op-1') {
      const apiKey = request.headers['x-api-key'];
      const bearer = request.headers.authorization?.replace(/^Bearer /, '');
      if (
        !(typeof apiKey === 'string' && this.apiKeys.has(apiKey)) &&
        !(bearer && this.accessTokens.has(bearer))
      ) {
        return { status: 401, body: { error: 'unauthorized' } };
      }
      if (metrics) {
        this.analyticsRequests.push(JSON.parse(raw || '{}'));
        // Large queries come back as an operation to poll.
        return { status: 202, body: { path: 'operations/op-1', done: false } };
      }
      return {
        status: 200,
        body: {
          path: 'operations/op-1',
          done: true,
          response: {
            values: [
              {
                breakdowns: [{ dimension: 'PlaceVersion', value: '7', displayValue: 'v7' }],
                dataPoints: [
                  { time: '2026-10-25T00:00:00Z', value: 1.5 },
                  { time: '2026-10-26T00:00:00Z', value: 'NaN' },
                ],
              },
            ],
          },
        },
      };
    }
    const universe = /^\/cloud\/v2\/universes\/(\d+)$/.exec(url.pathname);
    if (universe) {
      const bearer = request.headers.authorization?.replace(/^Bearer /, '');
      const apiKey = request.headers['x-api-key'];
      const authorized =
        (bearer !== undefined && this.accessTokens.has(bearer)) ||
        (typeof apiKey === 'string' && this.apiKeys.has(apiKey));
      if (!authorized) {
        return { status: 401, body: { error: 'unauthorized' } };
      }
      return universe[1] === '42'
        ? { status: 200, body: { path: 'universes/42', displayName: 'Fake Shop' } }
        : { status: 403, body: { error: 'forbidden' } };
    }
    return { status: 404, body: { error: 'not_found' } };
  }

  private async tokens(nonce: string | null) {
    const accessToken = `at_${randomBytes(16).toString('hex')}`;
    const refreshToken = `rt_${randomBytes(16).toString('hex')}`;
    this.accessTokens.add(accessToken);
    this.refreshTokens.add(refreshToken);
    const idToken =
      nonce === null || !this.privateKey
        ? undefined
        : await new SignJWT({
            nonce: this.idTokenNonceOverride ?? nonce,
            preferred_username: 'builderman_test',
          })
            .setProtectedHeader({ alg: 'ES256', kid: 'fake-1' })
            .setSubject('1001')
            .setIssuer(`${this.baseUrl}/oauth/`)
            .setAudience(this.idTokenAudience ?? this.clientId)
            .setIssuedAt()
            .setExpirationTime('5m')
            .sign(this.privateKey);
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: 900,
      scope: this.grantedScopes,
      ...(idToken ? { id_token: idToken } : {}),
    };
  }
}
