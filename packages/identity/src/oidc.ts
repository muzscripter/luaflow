import type { IdentityProviderId } from '@luaflow/contracts';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

/** Who the provider says signed in. Only `subject` identifies the person; the rest is display. */
export interface ExternalProfile {
  subject: string;
  /** Present only when the provider vouches for it (Google). Roblox never shares one. */
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  /** Roblox username or Google email, shown in settings. */
  label: string | null;
}

export interface AuthorizationParams {
  state: string;
  nonce: string;
  codeChallenge: string;
  redirectUri?: string | undefined;
}

/** One "Sign in with …" provider. Tests swap in a fake. */
export interface IdentityProviderPort {
  readonly id: IdentityProviderId;
  authorizationUrl(params: AuthorizationParams): string;
  /** Exchanges the code and verifies the ID token, including its nonce. Throws on any doubt. */
  complete(
    code: string,
    codeVerifier: string,
    nonce: string,
    redirectUri?: string,
  ): Promise<ExternalProfile>;
}

export interface OidcClientOptions {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  allowedRedirectUris?: string[];
  timeoutMs?: number;
  fetch?: typeof fetch;
}

interface OidcEndpoints {
  authorizeUrl: string;
  tokenUrl: string;
  jwksUrl: string;
  issuers: string[];
  scopes: string[];
  extraParams?: Record<string, string>;
}

export class OidcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OidcError';
  }
}

/**
 * Authorization code flow with PKCE and a nonce, for sign-in only: the access token is thrown
 * away and nothing is stored but the ID token's subject. Provider responses are untrusted and
 * are never echoed into errors or logs.
 */
abstract class OidcProvider implements IdentityProviderPort {
  abstract readonly id: IdentityProviderId;
  private readonly jwks: JWTVerifyGetKey;
  private readonly fetchImpl: typeof fetch;

  protected constructor(
    private readonly options: OidcClientOptions,
    private readonly endpoints: OidcEndpoints,
  ) {
    this.jwks = createRemoteJWKSet(new URL(endpoints.jwksUrl));
    this.fetchImpl = options.fetch ?? fetch;
  }

  authorizationUrl(params: AuthorizationParams): string {
    const query = new URLSearchParams({
      client_id: this.options.clientId,
      redirect_uri: this.redirectUri(params.redirectUri),
      response_type: 'code',
      scope: this.endpoints.scopes.join(' '),
      state: params.state,
      nonce: params.nonce,
      code_challenge: params.codeChallenge,
      code_challenge_method: 'S256',
      ...this.endpoints.extraParams,
    });
    return `${this.endpoints.authorizeUrl}?${query.toString()}`;
  }

  async complete(
    code: string,
    codeVerifier: string,
    nonce: string,
    redirectUri?: string,
  ): Promise<ExternalProfile> {
    const response = await this.fetchImpl(this.endpoints.tokenUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: codeVerifier,
        redirect_uri: this.redirectUri(redirectUri),
        client_id: this.options.clientId,
        client_secret: this.options.clientSecret,
      }),
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
    });
    if (!response.ok) {
      throw new OidcError(`token endpoint responded ${response.status}`);
    }
    const body = (await response.json()) as Record<string, unknown>;
    const idToken = body['id_token'];
    if (typeof idToken !== 'string') {
      throw new OidcError('no ID token in the token response');
    }
    let payload: Record<string, unknown>;
    try {
      ({ payload } = await jwtVerify(idToken, this.jwks, {
        issuer: this.endpoints.issuers,
        audience: this.options.clientId,
        clockTolerance: 30,
      }));
    } catch {
      throw new OidcError('the ID token did not verify');
    }
    if (payload['nonce'] !== nonce) {
      throw new OidcError('the ID token nonce does not match');
    }
    const subject = payload['sub'];
    if (typeof subject !== 'string' || subject.length === 0 || subject.length > 255) {
      throw new OidcError('the ID token has no usable subject');
    }
    return this.profile(subject, payload);
  }

  private redirectUri(override?: string): string {
    const uri = override ?? this.options.redirectUri;
    if (uri !== this.options.redirectUri && !this.options.allowedRedirectUris?.includes(uri)) {
      throw new OidcError('callback URI is not allowed');
    }
    return uri;
  }

  protected abstract profile(subject: string, claims: Record<string, unknown>): ExternalProfile;
}

const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

/** Roblox OAuth 2.0 with the openid and profile scopes. Roblox never shares an email. */
export class RobloxSignIn extends OidcProvider {
  readonly id = 'roblox' as const;

  constructor(options: OidcClientOptions & { baseUrl?: string }) {
    const base = (options.baseUrl ?? 'https://apis.roblox.com').replace(/\/$/, '');
    super(options, {
      authorizeUrl: `${base}/oauth/v1/authorize`,
      tokenUrl: `${base}/oauth/v1/token`,
      jwksUrl: `${base}/oauth/v1/certs`,
      issuers: [`${base}/oauth/`],
      scopes: ['openid', 'profile'],
    });
  }

  protected profile(subject: string, claims: Record<string, unknown>): ExternalProfile {
    if (!/^\d{1,19}$/.test(subject)) {
      throw new OidcError('the Roblox subject is not a user id');
    }
    const username = text(claims['preferred_username'], 100);
    return {
      subject,
      email: null,
      emailVerified: false,
      name: text(claims['name'], 100) ?? text(claims['nickname'], 100) ?? username,
      label: username,
    };
  }
}

/** Google OpenID Connect with the openid, email and profile scopes. */
export class GoogleSignIn extends OidcProvider {
  readonly id = 'google' as const;

  constructor(options: OidcClientOptions) {
    super(options, {
      authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
      issuers: ['https://accounts.google.com', 'accounts.google.com'],
      scopes: ['openid', 'email', 'profile'],
      extraParams: { prompt: 'select_account' },
    });
  }

  protected profile(subject: string, claims: Record<string, unknown>): ExternalProfile {
    const email = text(claims['email'], 320)?.toLowerCase() ?? null;
    const verified = claims['email_verified'] === true || claims['email_verified'] === 'true';
    return {
      subject,
      email: verified ? email : null,
      emailVerified: verified && email !== null,
      name: text(claims['name'], 100),
      label: email,
    };
  }
}
