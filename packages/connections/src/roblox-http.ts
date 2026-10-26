import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import {
  RobloxApiError,
  type ApiKeyInfo,
  type AuthorizationRequest,
  type GrantedScope,
  type OAuthTokens,
  type RobloxCredential,
  type RobloxIdentity,
  type RobloxPort,
  type UniverseInfo,
} from './roblox-port.js';

export interface RobloxHttpOptions {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** https://apis.roblox.com in production; a local fake in tests. */
  baseUrl?: string;
  /** Expected `iss` of ID tokens. */
  issuer?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

const DEFAULT_BASE = 'https://apis.roblox.com';

/** Roblox OAuth 2.0 (beta) and Open Cloud over HTTPS. */
export class RobloxHttpAdapter implements RobloxPort {
  readonly label = 'Roblox';
  readonly isMock = false;
  private readonly base: string;
  private readonly issuer: string;
  private readonly jwks: JWTVerifyGetKey;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: RobloxHttpOptions) {
    this.base = (options.baseUrl ?? DEFAULT_BASE).replace(/\/$/, '');
    this.issuer = options.issuer ?? `${this.base}/oauth/`;
    this.jwks = createRemoteJWKSet(new URL(`${this.base}/oauth/v1/certs`));
    this.fetchImpl = options.fetch ?? fetch;
  }

  authorizationUrl(request: AuthorizationRequest): string {
    const params = new URLSearchParams({
      client_id: this.options.clientId,
      redirect_uri: this.options.redirectUri,
      scope: request.scopes.join(' '),
      response_type: 'code',
      state: request.state,
      nonce: request.nonce,
      code_challenge: request.codeChallenge,
      code_challenge_method: 'S256',
    });
    return `${this.base}/oauth/v1/authorize?${params.toString()}`;
  }

  exchangeCode(code: string, codeVerifier: string): Promise<OAuthTokens> {
    return this.tokenRequest({
      grant_type: 'authorization_code',
      code,
      code_verifier: codeVerifier,
      redirect_uri: this.options.redirectUri,
    });
  }

  refresh(refreshToken: string): Promise<OAuthTokens> {
    return this.tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  async revoke(refreshToken: string): Promise<void> {
    await this.form('/oauth/v1/token/revoke', { token: refreshToken });
  }

  async verifyIdToken(idToken: string): Promise<RobloxIdentity> {
    try {
      const { payload } = await jwtVerify(idToken, this.jwks, {
        issuer: this.issuer,
        audience: this.options.clientId,
        clockTolerance: 30,
      });
      if (typeof payload.sub !== 'string' || !/^\d{1,19}$/.test(payload.sub)) {
        throw new Error('missing subject');
      }
      const name = payload['preferred_username'] ?? payload['nickname'] ?? payload['name'];
      const nonce = payload['nonce'];
      return {
        userId: payload.sub,
        name: typeof name === 'string' ? name.slice(0, 100) : null,
        nonce: typeof nonce === 'string' ? nonce : null,
      };
    } catch {
      throw new RobloxApiError(
        400,
        'invalid_id_token',
        'Roblox returned an identity we could not verify.',
      );
    }
  }

  async grantedUniverses(accessToken: string): Promise<string[]> {
    const body = await this.form('/oauth/v1/token/resources', { token: accessToken });
    // Shape per the OAuth reference; parsed defensively because Roblox OAuth is beta.
    const universes = new Set<string>();
    const infos = (body as { resource_infos?: unknown }).resource_infos;
    if (Array.isArray(infos)) {
      for (const info of infos) {
        const ids = (info as { resources?: { universe?: { ids?: unknown } } }).resources?.universe
          ?.ids;
        if (Array.isArray(ids)) {
          for (const id of ids) {
            if (typeof id === 'string' && /^\d{1,19}$/.test(id)) {
              universes.add(id);
            }
          }
        }
      }
    }
    return [...universes];
  }

  async introspectApiKey(apiKey: string): Promise<ApiKeyInfo> {
    const response = await this.request('/api-keys/v1/introspect', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    return parseIntrospection(response);
  }

  async getUniverse(credential: RobloxCredential, universeId: string): Promise<UniverseInfo> {
    const body = (await this.request(`/cloud/v2/universes/${encodeURIComponent(universeId)}`, {
      method: 'GET',
      headers: credentialHeaders(credential),
    })) as { displayName?: unknown };
    return {
      id: universeId,
      displayName: typeof body.displayName === 'string' ? body.displayName.slice(0, 100) : '',
    };
  }

  private async tokenRequest(fields: Record<string, string>): Promise<OAuthTokens> {
    const body = (await this.form('/oauth/v1/token', fields)) as Record<string, unknown>;
    const accessToken = body['access_token'];
    const refreshToken = body['refresh_token'];
    if (typeof accessToken !== 'string' || typeof refreshToken !== 'string') {
      throw new RobloxApiError(
        502,
        'invalid_token_response',
        'Roblox returned an unexpected token response.',
      );
    }
    return {
      accessToken,
      refreshToken,
      expiresIn: typeof body['expires_in'] === 'number' ? body['expires_in'] : 900,
      scope: typeof body['scope'] === 'string' ? body['scope'] : '',
      idToken: typeof body['id_token'] === 'string' ? body['id_token'] : null,
    };
  }

  private form(path: string, fields: Record<string, string>) {
    return this.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        ...fields,
        client_id: this.options.clientId,
        client_secret: this.options.clientSecret,
      }).toString(),
    });
  }

  private async request(path: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.base}${path}`, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
      });
    } catch {
      throw new RobloxApiError(
        503,
        'roblox_unreachable',
        'Roblox could not be reached. Try again shortly.',
      );
    }
    const text = await response.text();
    let body: unknown;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (!response.ok) {
      // Error bodies are not echoed: they are untrusted and could carry token fragments.
      const code =
        typeof (body as { error?: unknown } | null)?.error === 'string'
          ? String((body as { error: string }).error).slice(0, 64)
          : `http_${response.status}`;
      throw new RobloxApiError(response.status, code, describeStatus(response.status));
    }
    return body;
  }
}

function credentialHeaders(credential: RobloxCredential): Record<string, string> {
  return credential.kind === 'oauth'
    ? { authorization: `Bearer ${credential.accessToken}` }
    : { 'x-api-key': credential.apiKey };
}

function describeStatus(status: number): string {
  if (status === 401 || status === 403) {
    return 'Roblox refused this request. The connection may lack access or have been revoked.';
  }
  if (status === 404) {
    return 'Roblox could not find that resource.';
  }
  if (status === 429) {
    return 'Roblox is rate limiting requests. Try again shortly.';
  }
  return `Roblox returned an error (${status}).`;
}

/**
 * The introspection response schema is an open spike (doc 06): accept scopes either as
 * strings or as `{ name, operations[], universeIds? }` objects.
 */
export function parseIntrospection(body: unknown): ApiKeyInfo {
  const value = (body ?? {}) as Record<string, unknown>;
  const scopes: GrantedScope[] = [];
  const raw = Array.isArray(value['scopes']) ? value['scopes'] : [];
  for (const item of raw) {
    if (typeof item === 'string') {
      scopes.push({ scope: item, universeId: null });
      continue;
    }
    const entry = (item ?? {}) as Record<string, unknown>;
    const name = typeof entry['name'] === 'string' ? entry['name'] : null;
    if (!name) {
      continue;
    }
    const operations = Array.isArray(entry['operations'])
      ? entry['operations'].filter((op): op is string => typeof op === 'string')
      : [];
    const universeIds = (
      Array.isArray(entry['universeIds']) ? entry['universeIds'] : [null]
    ) as unknown[];
    for (const scope of operations.length > 0 ? operations.map((op) => `${name}:${op}`) : [name]) {
      for (const universeId of universeIds) {
        scopes.push({
          scope,
          universeId:
            typeof universeId === 'string' || typeof universeId === 'number'
              ? String(universeId)
              : null,
        });
      }
    }
  }
  const expiry = value['expirationTimeUtc'] ?? value['expirationTime'];
  const expiresAt =
    typeof expiry === 'string' && !Number.isNaN(Date.parse(expiry)) ? new Date(expiry) : null;
  return {
    name: typeof value['name'] === 'string' ? value['name'].slice(0, 100) : 'API key',
    enabled: value['enabled'] !== false,
    expired: value['expired'] === true,
    expiresAt,
    scopes,
  };
}
