/**
 * Everything shipLua asks of Roblox, behind one port so the HTTP adapter, the labeled mock and
 * test fakes are interchangeable. Only official Open Cloud and OAuth 2.0 endpoints.
 */

export interface OAuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires (Roblox: 15 minutes). */
  expiresIn: number;
  /** Space-separated scopes actually granted. */
  scope: string;
  idToken: string | null;
}

export interface RobloxIdentity {
  /** Stable Roblox user id (OIDC `sub`). */
  userId: string;
  /** Display or user name at grant time; can change later. */
  name: string | null;
  /** The `nonce` claim, compared by the caller with the one it stored (hashed). */
  nonce: string | null;
}

export interface GrantedScope {
  scope: string;
  /** Universe the grant is limited to; null when it covers every granted resource. */
  universeId: string | null;
}

export interface ApiKeyInfo {
  name: string;
  enabled: boolean;
  expired: boolean;
  expiresAt: Date | null;
  scopes: GrantedScope[];
}

export interface UniverseInfo {
  id: string;
  displayName: string;
  /** The Roblox user or group that owns the experience, when Roblox says. */
  owner: { kind: 'user' | 'group'; id: string } | null;
}

export type MetricGranularity = 'OneMinute' | 'HalfHour' | 'OneHour' | 'OneDay' | 'None';

/** One Analytics Query API request (POST /analytics-query-api/v1/universes/{id}/metrics). */
export interface MetricQuery {
  metric: string;
  granularity: MetricGranularity;
  startTime: Date;
  endTime: Date;
  /** Dimension names, e.g. ["PlaceVersion"]. One series comes back per value. */
  breakdown?: string[];
  filter?: { dimension: string; values: string[]; operation: 'In' | 'NotIn' }[];
}

/** How Roblox rates a data point. Projected and NotStatisticallySignificant values may change. */
export type MetricPointStatus = 'Valid' | 'Projected' | 'NotStatisticallySignificant';

export interface MetricSeries {
  breakdowns: { dimension: string; value: string }[];
  points: { time: string; value: number; status?: MetricPointStatus }[];
}

export type BenchmarkType =
  'BENCHMARK_TYPE_GENRE' | 'BENCHMARK_TYPE_SIMILARITY' | 'BENCHMARK_TYPE_TOP_EXPERIENCES';

/** One Benchmarks API request (experimental; POST /analytics-benchmark/v1/universes/{id}/benchmarks). */
export interface BenchmarkQuery {
  metric: string;
  /** Both ends inclusive; Roblox allows at most 400 days. */
  startTime: Date;
  endTime: Date;
  benchmarkType: BenchmarkType;
  percentiles?: number[];
}

export interface BenchmarkResult {
  /** Whether higher (MAXIMIZE) or lower (MINIMIZE) is better, as Roblox states it. */
  objective: 'MAXIMIZE' | 'MINIMIZE' | null;
  series: { percentile: string; points: { time: string; value: number }[] }[];
}

/** A game pass or developer product as Roblox's creator list endpoints describe it. */
export interface StoreItem {
  id: string;
  name: string;
  /** Default price in Robux; null when Roblox reports none (not for sale or not priced yet). */
  priceInRobux: number | null;
  isForSale: boolean;
  /** Roblox sets the price per region and over time (managed pricing). */
  managedPricing: boolean;
  iconAssetId: string | null;
  updatedAt: string | null;
}

export interface StoreItemPage {
  items: StoreItem[];
  /** True when there were more pages than shipLua reads. */
  truncated: boolean;
}

/** A credential for one Open Cloud call. Never logged, never returned by the API. */
export type RobloxCredential =
  { kind: 'oauth'; accessToken: string } | { kind: 'api_key'; apiKey: string };

export class RobloxApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'RobloxApiError';
  }

  /** The grant itself is gone (revoked, expired, or a reused refresh token). */
  get isInvalidGrant() {
    return this.code === 'invalid_grant' || this.status === 401;
  }
}

export interface AuthorizationRequest {
  redirectUri?: string | undefined;
  state: string;
  nonce: string;
  codeChallenge: string;
  scopes: readonly string[];
  /**
   * Reconnect prompt (OIDC space-delimited). Roblox lists `none`, `login`, `consent`,
   * `select_account`; third-party apps must include account selection. Omit on first connect.
   * @see https://create.roblox.com/docs/cloud/auth/oauth2-reference
   */
  prompt?: 'login consent select_account';
}

export interface RobloxPort {
  /** Shown in the UI; the mock says plainly that its data is invented. */
  readonly label: string;
  readonly isMock: boolean;
  authorizationUrl(request: AuthorizationRequest): string;
  exchangeCode(code: string, codeVerifier: string, redirectUri?: string): Promise<OAuthTokens>;
  refresh(refreshToken: string): Promise<OAuthTokens>;
  revoke(refreshToken: string): Promise<void>;
  /** Validates signature, issuer, audience and expiry. The caller checks the nonce. */
  verifyIdToken(idToken: string): Promise<RobloxIdentity>;
  /** Universes the OAuth grant covers (POST /oauth/v1/token/resources). */
  grantedUniverses(accessToken: string): Promise<string[] | 'all'>;
  introspectApiKey(apiKey: string): Promise<ApiKeyInfo>;
  /**
   * Public experiences a Roblox user or group owns (Roblox's public games list, no token). Used
   * when an OAuth grant covers "all" experiences, so Found on Roblox can still list them.
   */
  ownerUniverses?(owner: { kind: 'user' | 'group'; id: string }): Promise<string[]>;
  getUniverse(credential: RobloxCredential, universeId: string): Promise<UniverseInfo>;
  /** Analytics Query API (beta, scope universe.analytics:read). Performance data is kept 28 days. */
  queryMetric(
    credential: RobloxCredential,
    universeId: string,
    query: MetricQuery,
  ): Promise<MetricSeries[]>;
  /** Benchmarks API (experimental, may change without notice). Same scope as analytics. */
  queryBenchmark(
    credential: RobloxCredential,
    universeId: string,
    query: BenchmarkQuery,
  ): Promise<BenchmarkResult>;
  /** Game passes with their configuration (beta, scope game-pass:read). Read-only. */
  listGamePasses(credential: RobloxCredential, universeId: string): Promise<StoreItemPage>;
  /** Developer products with their configuration (beta, scope developer-product:read). Read-only. */
  listDeveloperProducts(credential: RobloxCredential, universeId: string): Promise<StoreItemPage>;
}
