import { randomBytes } from 'node:crypto';
import type {
  BenchmarkQuery,
  BenchmarkResult,
  ApiKeyInfo,
  AuthorizationRequest,
  MetricQuery,
  MetricSeries,
  OAuthTokens,
  RobloxCredential,
  RobloxIdentity,
  RobloxPort,
  StoreItemPage,
  UniverseInfo,
} from './roblox-port.js';
import { demoBenchmark, demoMetric } from './analytics-demo.js';
import { RobloxApiError } from './roblox-port.js';

/** Scopes the mock pretends to grant: the ones shipLua's OAuth app requests. */
const MOCK_SCOPES = [
  'openid',
  'profile',
  'developer-product:read',
  'game-pass:read',
  'universe.analytics:read',
];

/**
 * DEVELOPMENT ONLY. Pretends to be Roblox so the connection flow can be tried without a Roblox
 * account. Everything it returns is invented; connections made with it are marked as mock and
 * the UI labels them as demo data. Refuses to construct in production.
 */
export class MockRobloxAdapter implements RobloxPort {
  readonly label = 'Mock Roblox (demo data)';
  readonly isMock = true;
  private readonly liveRefreshTokens = new Set<string>();

  constructor(
    private readonly redirectUri: string,
    nodeEnv: string,
  ) {
    if (nodeEnv === 'production') {
      throw new Error('MockRobloxAdapter must not be used in production.');
    }
  }

  /** Skips Roblox entirely: straight back to the callback with a mock code. */
  authorizationUrl(request: AuthorizationRequest): string {
    const params = new URLSearchParams({ code: `mock_${request.nonce}`, state: request.state });
    return `${this.redirectUri}?${params.toString()}`;
  }

  exchangeCode(code: string): Promise<OAuthTokens> {
    if (!code.startsWith('mock_')) {
      return Promise.reject(new RobloxApiError(400, 'invalid_grant', 'Invalid mock code.'));
    }
    return Promise.resolve(this.issue(`mock.${code.slice(5)}`));
  }

  refresh(refreshToken: string): Promise<OAuthTokens> {
    if (!this.liveRefreshTokens.delete(refreshToken)) {
      // After an API restart the mock forgets its tokens; accept them so dev sessions survive.
      if (!refreshToken.startsWith('mock_rt_')) {
        return Promise.reject(new RobloxApiError(400, 'invalid_grant', 'Unknown refresh token.'));
      }
    }
    return Promise.resolve(this.issue(null));
  }

  revoke(refreshToken: string): Promise<void> {
    this.liveRefreshTokens.delete(refreshToken);
    return Promise.resolve();
  }

  verifyIdToken(idToken: string): Promise<RobloxIdentity> {
    if (!idToken.startsWith('mock.')) {
      return Promise.reject(new RobloxApiError(400, 'invalid_id_token', 'Not a mock ID token.'));
    }
    return Promise.resolve({ userId: '1', name: 'Demo Roblox user', nonce: idToken.slice(5) });
  }

  grantedUniverses(): Promise<string[] | 'all'> {
    return Promise.resolve('all');
  }

  /** Two invented games per owner, so an "all" grant has something to list. */
  ownerUniverses(owner: { kind: 'user' | 'group'; id: string }): Promise<string[]> {
    const base = owner.kind === 'group' ? 9_000_000 : 8_000_000;
    return Promise.resolve([String(base + 1), String(base + 2)]);
  }

  introspectApiKey(apiKey: string): Promise<ApiKeyInfo> {
    if (!apiKey.startsWith('mock-')) {
      return Promise.reject(
        new RobloxApiError(
          400,
          'invalid_api_key',
          'The mock adapter accepts keys starting with "mock-".',
        ),
      );
    }
    return Promise.resolve({
      name: 'Mock API key',
      enabled: true,
      expired: false,
      expiresAt: null,
      scopes: [...MOCK_SCOPES.slice(2), 'universe.place.instance:read'].map((scope) => ({
        scope,
        universeId: null,
      })),
    });
  }

  getUniverse(_credential: RobloxCredential, universeId: string): Promise<UniverseInfo> {
    return Promise.resolve({
      id: universeId,
      displayName: `Demo experience ${universeId}`,
      owner: { kind: 'user', id: '1' },
    });
  }

  queryMetric(
    _credential: RobloxCredential,
    universeId: string,
    query: MetricQuery,
  ): Promise<MetricSeries[]> {
    return Promise.resolve(demoMetric(universeId, query));
  }

  queryBenchmark(
    _credential: RobloxCredential,
    universeId: string,
    query: BenchmarkQuery,
  ): Promise<BenchmarkResult> {
    return Promise.resolve(demoBenchmark(universeId, query));
  }

  /** Invented passes, the same for every universe so screenshots stay stable. */
  listGamePasses(): Promise<StoreItemPage> {
    return Promise.resolve({
      truncated: false,
      items: [
        demoItem('99887766', 'VIP', 399, true),
        demoItem('99887767', '2x Cash', 199, true),
        demoItem('99887768', 'Radio', 99, false),
      ],
    });
  }

  listDeveloperProducts(): Promise<StoreItemPage> {
    return Promise.resolve({
      truncated: false,
      items: [
        demoItem('1180042', '100 Coins', 25, true),
        demoItem('1180043', '1,000 Coins', 199, true),
        demoItem('1180044', 'Skip stage', 15, true),
      ],
    });
  }

  private issue(idToken: string | null): OAuthTokens {
    const refreshToken = `mock_rt_${randomBytes(16).toString('hex')}`;
    this.liveRefreshTokens.add(refreshToken);
    return {
      accessToken: `mock_at_${randomBytes(16).toString('hex')}`,
      refreshToken,
      expiresIn: 900,
      scope: MOCK_SCOPES.join(' '),
      idToken,
    };
  }
}

function demoItem(id: string, name: string, price: number, isForSale: boolean) {
  return {
    id,
    name: `${name} (demo)`,
    priceInRobux: price,
    isForSale,
    managedPricing: false,
    iconAssetId: null,
    updatedAt: '2026-10-01T00:00:00.000Z',
  };
}
