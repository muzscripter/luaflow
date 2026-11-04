import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { canonicalScope } from './capabilities.js';
import {
  RobloxApiError,
  type ApiKeyInfo,
  type AuthorizationRequest,
  type BenchmarkQuery,
  type BenchmarkResult,
  type GrantedScope,
  type MetricPointStatus,
  type MetricQuery,
  type MetricSeries,
  type OAuthTokens,
  type RobloxCredential,
  type RobloxIdentity,
  type RobloxPort,
  type StoreItem,
  type StoreItemPage,
  type UniverseInfo,
} from './roblox-port.js';

export interface RobloxHttpOptions {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  allowedRedirectUris?: readonly string[];
  /** https://apis.roblox.com in production; a local fake in tests. */
  baseUrl?: string;
  /** Expected `iss` of ID tokens. */
  issuer?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  /** Waits between polls of a long-running analytics query. Tests pass a no-op. */
  sleep?: (ms: number) => Promise<void>;
}

const ANALYTICS_POLLS = 6;
/** Pages of 50 read per store list: 500 items, far more than any game sells. */
const STORE_PAGES = 10;
const STORE_PAGE_SIZE = 50;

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
      redirect_uri: this.callbackUri(request.redirectUri),
      scope: request.scopes.join(' '),
      response_type: 'code',
      state: request.state,
      nonce: request.nonce,
      code_challenge: request.codeChallenge,
      code_challenge_method: 'S256',
    });
    // Reconnect passes prompt=login consent select_account so Roblox shows account picker,
    // login, and the experience/scope consent screen again (required for third-party apps).
    // There is no documented parameter that pre-selects one universe; the person picks it there.
    if (request.prompt) params.set('prompt', request.prompt);
    return `${this.base}/oauth/v1/authorize?${params.toString()}`;
  }

  exchangeCode(code: string, codeVerifier: string, redirectUri?: string): Promise<OAuthTokens> {
    return this.tokenRequest({
      grant_type: 'authorization_code',
      code,
      code_verifier: codeVerifier,
      redirect_uri: this.callbackUri(redirectUri),
    });
  }

  private callbackUri(override?: string): string {
    const uri = override ?? this.options.redirectUri;
    if (uri !== this.options.redirectUri && !this.options.allowedRedirectUris?.includes(uri)) {
      throw new Error('OAuth callback is not allowlisted');
    }
    return uri;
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

  grantedUniverses(accessToken: string): Promise<string[] | 'all'> {
    return this.form('/oauth/v1/token/resources', { token: accessToken }).then(
      parseGrantedUniverses,
    );
  }

  async ownerUniverses(owner: { kind: 'user' | 'group'; id: string }): Promise<string[]> {
    if (!/^\d{1,19}$/.test(owner.id)) return [];
    const path = owner.kind === 'group' ? 'groups' : 'users';
    const response = await this.fetchImpl(
      `https://games.roblox.com/v2/${path}/${owner.id}/games?accessFilter=Public&limit=50&sortOrder=Desc`,
      { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10_000) },
    );
    if (!response.ok) {
      throw new RobloxApiError(response.status, 'owner_games_failed', 'Roblox did not list games.');
    }
    return parseOwnerUniverses(await response.json().catch(() => null));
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
    })) as { displayName?: unknown; user?: unknown; group?: unknown };
    return {
      id: universeId,
      displayName: typeof body.displayName === 'string' ? body.displayName.slice(0, 100) : '',
      owner: parseOwner(body.user, 'user') ?? parseOwner(body.group, 'group'),
    };
  }

  async queryMetric(
    credential: RobloxCredential,
    universeId: string,
    query: MetricQuery,
  ): Promise<MetricSeries[]> {
    const headers = { ...credentialHeaders(credential), 'content-type': 'application/json' };
    let body = (await this.request(
      `/analytics-query-api/v1/universes/${encodeURIComponent(universeId)}/metrics`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          metric: query.metric,
          granularity: query.granularity,
          startTime: query.startTime.toISOString(),
          endTime: query.endTime.toISOString(),
          ...(query.breakdown?.length ? { breakdown: query.breakdown } : {}),
          ...(query.filter?.length ? { filter: query.filter } : {}),
        }),
      },
    )) as AnalyticsOperation | null;
    const sleep = this.options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
    for (let poll = 0; body && body.done === false && poll < ANALYTICS_POLLS; poll++) {
      const path = typeof body.path === 'string' ? body.path.replace(/^\/+/, '') : '';
      // Only follow operation paths, never an absolute URL from the response.
      if (!/^[\w\-/]+$/.test(path)) {
        break;
      }
      await sleep(1000 * 2 ** poll);
      body = (await this.request(`/analytics-query-api/${path}`, {
        method: 'GET',
        headers: credentialHeaders(credential),
      })) as AnalyticsOperation | null;
    }
    if (!body || body.done === false) {
      throw new RobloxApiError(504, 'analytics_pending', 'Roblox is still preparing this data.');
    }
    return parseMetricSeries(body.response);
  }

  async queryBenchmark(
    credential: RobloxCredential,
    universeId: string,
    query: BenchmarkQuery,
  ): Promise<BenchmarkResult> {
    const body = await this.request(
      `/analytics-benchmark/v1/universes/${encodeURIComponent(universeId)}/benchmarks`,
      {
        method: 'POST',
        headers: { ...credentialHeaders(credential), 'content-type': 'application/json' },
        body: JSON.stringify({
          metric: query.metric,
          startTime: query.startTime.toISOString(),
          endTime: query.endTime.toISOString(),
          benchmarkType: query.benchmarkType,
          ...(query.percentiles ? { percentiles: query.percentiles } : {}),
        }),
      },
    );
    return parseBenchmark(body);
  }

  listGamePasses(credential: RobloxCredential, universeId: string): Promise<StoreItemPage> {
    return this.storeList(
      credential,
      `/game-passes/v1/universes/${encodeURIComponent(universeId)}/game-passes/creator`,
      'gamePasses',
      'gamePassId',
      'iconAssetId',
    );
  }

  listDeveloperProducts(credential: RobloxCredential, universeId: string): Promise<StoreItemPage> {
    return this.storeList(
      credential,
      `/developer-products/v2/universes/${encodeURIComponent(universeId)}/developer-products/creator`,
      'developerProducts',
      'productId',
      'iconImageAssetId',
    );
  }

  /** Follows `nextPageToken` up to STORE_PAGES pages. */
  private async storeList(
    credential: RobloxCredential,
    path: string,
    listKey: string,
    idKey: string,
    iconKey: string,
  ): Promise<StoreItemPage> {
    const items: StoreItem[] = [];
    let pageToken: string | null = null;
    for (let page = 0; page < STORE_PAGES; page++) {
      const query = new URLSearchParams({ pageSize: String(STORE_PAGE_SIZE) });
      if (pageToken) query.set('pageToken', pageToken);
      const body = await this.request(`${path}?${query.toString()}`, {
        method: 'GET',
        headers: credentialHeaders(credential),
      });
      const parsed = parseStorePage(body, listKey, idKey, iconKey);
      items.push(...parsed.items);
      pageToken = parsed.nextPageToken;
      if (!pageToken) return { items, truncated: false };
    }
    return { items, truncated: true };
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

interface AnalyticsOperation {
  path?: unknown;
  done?: unknown;
  response?: unknown;
}

/** Reads `response.values[]` defensively: the API is in beta and its content is untrusted. */
export function parseMetricSeries(response: unknown): MetricSeries[] {
  const values = (response as { values?: unknown } | null)?.values;
  if (!Array.isArray(values)) {
    throw new RobloxApiError(
      502,
      'unexpected_analytics_response',
      'Roblox returned analytics in an unexpected shape.',
    );
  }
  return values.slice(0, 200).map((series: unknown) => {
    const s = (series ?? {}) as { breakdowns?: unknown; dataPoints?: unknown };
    const breakdowns = (Array.isArray(s.breakdowns) ? s.breakdowns : [])
      .map((b: unknown) => b as { dimension?: unknown; value?: unknown })
      .filter(
        (b) =>
          typeof b.dimension === 'string' &&
          (typeof b.value === 'string' || typeof b.value === 'number'),
      )
      .map((b) => ({
        dimension: String(b.dimension).slice(0, 64),
        value: String(b.value).slice(0, 100),
      }));
    const points = (Array.isArray(s.dataPoints) ? s.dataPoints : [])
      .map((p: unknown) => p as { time?: unknown; value?: unknown; status?: unknown })
      .filter(
        (p) =>
          typeof p.time === 'string' && typeof p.value === 'number' && Number.isFinite(p.value),
      )
      .map((p) => {
        const status = POINT_STATUSES.find((known) => known === p.status);
        return {
          time: String(p.time).slice(0, 40),
          value: p.value as number,
          ...(status ? { status } : {}),
        };
      });
    return { breakdowns, points };
  });
}

const POINT_STATUSES: MetricPointStatus[] = ['Valid', 'Projected', 'NotStatisticallySignificant'];

/** Reads a Benchmarks API answer defensively: the API is experimental and its content untrusted. */
export function parseBenchmark(body: unknown): BenchmarkResult {
  const result = ((body as { result?: unknown } | null)?.result ?? body) as {
    values?: unknown;
    objective?: unknown;
  } | null;
  const values = result?.values;
  if (!Array.isArray(values)) {
    throw new RobloxApiError(
      502,
      'unexpected_benchmark_response',
      'Roblox returned benchmarks in an unexpected shape.',
    );
  }
  const objective =
    result?.objective === 'MAXIMIZE' || result?.objective === 'MINIMIZE' ? result.objective : null;
  return {
    objective,
    series: values.slice(0, 20).map((entry: unknown) => {
      const e = (entry ?? {}) as { breakdownValue?: unknown; dataPoints?: unknown };
      // breakdownValue is a percentile label, either bare or as { value }.
      const raw =
        typeof e.breakdownValue === 'object' && e.breakdownValue !== null
          ? (e.breakdownValue as { value?: unknown }).value
          : e.breakdownValue;
      const label = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : '';
      const points = (Array.isArray(e.dataPoints) ? e.dataPoints : [])
        .map((p: unknown) => p as { time?: unknown; value?: unknown })
        .filter(
          (p) =>
            typeof p.time === 'string' && typeof p.value === 'number' && Number.isFinite(p.value),
        )
        .slice(0, 500)
        .map((p) => ({ time: String(p.time).slice(0, 40), value: p.value as number }));
      return { percentile: label.slice(0, 40), points };
    }),
  };
}

const asId = (value: unknown): string | null =>
  (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) ||
  (typeof value === 'string' && /^\d{1,19}$/.test(value))
    ? String(value)
    : null;

/**
 * Reads one page of a creator store list defensively: the APIs are in beta and the content
 * (names especially) is untrusted, so only known fields are kept, trimmed, and typed.
 */
export function parseStorePage(
  body: unknown,
  listKey: string,
  idKey: string,
  iconKey: string,
): { items: StoreItem[]; nextPageToken: string | null } {
  const record = (body ?? {}) as Record<string, unknown>;
  const list = Array.isArray(record[listKey]) ? (record[listKey] as unknown[]) : [];
  const items: StoreItem[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const id = asId(row[idKey]);
    if (!id) continue;
    const price = (row['priceInformation'] as { defaultPriceInRobux?: unknown } | null)
      ?.defaultPriceInRobux;
    const updated = row['updatedTimestamp'];
    items.push({
      id,
      name: typeof row['name'] === 'string' ? row['name'].slice(0, 100) : '',
      priceInRobux:
        typeof price === 'number' && Number.isSafeInteger(price) && price >= 0 ? price : null,
      isForSale: row['isForSale'] === true,
      managedPricing: row['isManagedPricingEnabled'] === true,
      iconAssetId: asId(row[iconKey]),
      updatedAt:
        typeof updated === 'string' && !Number.isNaN(Date.parse(updated))
          ? new Date(updated).toISOString()
          : null,
    });
  }
  const next = record['nextPageToken'];
  return {
    items,
    nextPageToken: typeof next === 'string' && next.length > 0 && next.length <= 512 ? next : null,
  };
}

function credentialHeaders(credential: RobloxCredential): Record<string, string> {
  return credential.kind === 'oauth'
    ? { authorization: `Bearer ${credential.accessToken}` }
    : { 'x-api-key': credential.apiKey };
}

function describeStatus(status: number): string {
  if (status === 401 || status === 403) {
    return (
      'Roblox refused this request. The connection may lack access or have been revoked. ' +
      'For a group game, the API key must be created under the group in Creator Hub by someone ' +
      'with the group API key permission.'
    );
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
        scopes.push({ scope: canonicalScope(scope), universeId: parseUniverseId(universeId) });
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

/**
 * Universes selected on Roblox's OAuth consent screen (`POST /oauth/v1/token/resources`).
 * Ids arrive as strings or numbers. `"*"` means every experience the account can grant.
 * A resources list (`{ type: "universe", ids }`) is accepted as well as the object form.
 */
export function parseGrantedUniverses(body: unknown): string[] | 'all' {
  const ids = new Set<string>();
  let all = false;
  const take = (value: unknown) => {
    if (!Array.isArray(value)) return;
    for (const id of value) {
      if (id === '*' || id === 'all') {
        all = true;
        continue;
      }
      const text =
        typeof id === 'number' && Number.isInteger(id)
          ? String(id)
          : typeof id === 'string'
            ? id
            : null;
      if (text !== null && /^\d{1,19}$/.test(text)) ids.add(text);
    }
  };
  const infos = (body as { resource_infos?: unknown } | null)?.resource_infos;
  if (Array.isArray(infos)) {
    for (const info of infos) {
      const resources = (info as { resources?: unknown } | null)?.resources;
      if (Array.isArray(resources)) {
        for (const resource of resources) {
          const entry = (resource ?? {}) as { type?: unknown; name?: unknown; ids?: unknown };
          const type = entry.type ?? entry.name;
          if (type === 'universe' || type === 'Universe') take(entry.ids);
        }
      } else if (resources && typeof resources === 'object') {
        take((resources as { universe?: { ids?: unknown } }).universe?.ids);
      }
    }
  }
  return all ? 'all' : [...ids];
}

/**
 * A numeric universe id, or null for "every experience". Roblox reports keys whose
 * access covers all of the owner's experiences (common for group keys) with "*".
 */
function parseUniverseId(value: unknown): string | null {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  return typeof id === 'string' && /^\d{1,19}$/.test(id) ? id : null;
}

/** Cloud v2 names owners "users/123" or "groups/456". */
export function parseOwner(value: unknown, kind: 'user' | 'group') {
  if (typeof value !== 'string') return null;
  const match = /^(?:users|groups)\/(\d{1,19})$/.exec(value);
  return match?.[1] ? { kind, id: match[1] } : null;
}

/** Universe ids from games.roblox.com/v2/{users|groups}/{id}/games. */
export function parseOwnerUniverses(body: unknown): string[] {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  return data.flatMap((game) => {
    const id = (game as { id?: unknown }).id;
    return typeof id === 'number' && Number.isInteger(id) && id > 0 ? [String(id)] : [];
  });
}
