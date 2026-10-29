import { createHash } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type FinishSignupRequest,
  type IdentityProviderId,
  type OAuthErrorCode,
  type PendingSignup,
  type SignInMethods,
} from '@luaflow/contracts';
import { isUniqueViolation, type DatabaseClient, type IdentityProvider } from '@luaflow/db';
import { generateToken, hashToken, timingSafeEqualStrings, uuidv7 } from '@luaflow/security';
import { systemClock, type Clock } from './clock.js';
import type { IdentityService, IssuedSession, PendingMfa } from './identity.service.js';
import type { ExternalProfile, IdentityProviderPort } from './oidc.js';

export interface SocialSignInOptions {
  providers: IdentityProviderPort[];
  /** How long the browser has to come back from the provider. */
  flowTtlMs?: number;
  /** How long a Roblox sign-up waits for an email. */
  ticketTtlMs?: number;
  clock?: Clock;
}

/** Kept only in an HttpOnly cookie on the browser that started the flow. */
interface FlowState {
  p: IdentityProviderId;
  s: string;
  n: string;
  v: string;
  /** login, or link to the signed-in user `u`. */
  i: 'login' | 'link';
  u?: string;
  next: string;
  r?: string;
  exp: number;
}

interface CompleteInput {
  provider: IdentityProviderId;
  code: string | undefined;
  state: string | undefined;
  error: string | undefined;
  cookie: string | undefined;
  currentUserId: string | null;
  request: RequestMeta;
}

export type SocialResult =
  | { kind: 'signed_in'; issued: IssuedSession; next: string }
  | { kind: 'mfa'; pending: PendingMfa; next: string }
  | { kind: 'needs_email'; ticket: string; next: string }
  | { kind: 'linked'; next: string };

/** Ends a sign-in with a known reason the web app can show. */
export class SocialSignInError extends Error {
  constructor(
    readonly code: OAuthErrorCode,
    readonly next = '/app',
    /** Linking happens from settings, so its errors go back there instead of to /login. */
    readonly intent: 'login' | 'link' = 'login',
  ) {
    super(code);
    this.name = 'SocialSignInError';
  }
}

const DB_PROVIDER: Record<IdentityProviderId, IdentityProvider> = {
  roblox: 'ROBLOX',
  google: 'GOOGLE',
};
/** Sign-in methods that no longer sign anyone in. Linked rows stay so they can be disconnected. */
export const RETIRED_PROVIDERS: ReadonlySet<IdentityProviderId> = new Set(['google']);
const RETIRED_DB = new Set([...RETIRED_PROVIDERS].map((id) => DB_PROVIDER[id]));

const PROVIDER_ID: Record<IdentityProvider, IdentityProviderId> = {
  ROBLOX: 'roblox',
  GOOGLE: 'google',
};

const challengeOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

/**
 * Sign in with Roblox or Google. Accounts are matched by the provider's subject, never by name.
 * A Google email links to an existing account only when both sides have verified it; Roblox
 * shares no email, so a first Roblox sign-in asks for one before the account exists.
 */
export class SocialSignInService {
  private readonly providers: Map<IdentityProviderId, IdentityProviderPort>;
  private readonly clock: Clock;
  private readonly flowTtlMs: number;
  private readonly ticketTtlMs: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly identity: IdentityService,
    options: SocialSignInOptions,
  ) {
    this.providers = new Map(options.providers.map((p) => [p.id, p]));
    this.clock = options.clock ?? systemClock;
    this.flowTtlMs = options.flowTtlMs ?? 10 * 60_000;
    this.ticketTtlMs = options.ticketTtlMs ?? 15 * 60_000;
  }

  available(): IdentityProviderId[] {
    return [...this.providers.keys()];
  }

  /** Returns where to send the browser and the cookie that must come back with it. */
  begin(
    providerId: IdentityProviderId,
    intent: { kind: 'login'; next: string } | { kind: 'link'; userId: string; next: string },
    redirectUri?: string,
  ): { url: string; cookie: string; maxAgeSeconds: number } {
    const provider = this.provider(providerId);
    const flow: FlowState = {
      p: providerId,
      ...(redirectUri ? { r: redirectUri } : {}),
      s: generateToken(24),
      n: generateToken(24),
      v: generateToken(48),
      i: intent.kind,
      ...(intent.kind === 'link' ? { u: intent.userId } : {}),
      next: intent.next,
      exp: this.clock().getTime() + this.flowTtlMs,
    };
    return {
      url: provider.authorizationUrl({
        redirectUri,
        state: flow.s,
        nonce: flow.n,
        codeChallenge: challengeOf(flow.v),
      }),
      cookie: Buffer.from(JSON.stringify(flow)).toString('base64url'),
      maxAgeSeconds: Math.floor(this.flowTtlMs / 1000),
    };
  }

  async complete(input: CompleteInput): Promise<SocialResult> {
    const flow = this.readFlow(input.cookie);
    try {
      return await this.completeFlow(input, flow);
    } catch (error) {
      if (error instanceof SocialSignInError && flow?.i === 'link') {
        throw new SocialSignInError(error.code, error.next, 'link');
      }
      throw error;
    }
  }

  private async completeFlow(input: CompleteInput, flow: FlowState | null): Promise<SocialResult> {
    const next = flow?.next ?? '/app';
    if (
      !flow ||
      flow.p !== input.provider ||
      !input.state ||
      !timingSafeEqualStrings(input.state, flow.s)
    ) {
      throw new SocialSignInError('oauth_failed', next);
    }
    if (input.error || !input.code) {
      throw new SocialSignInError(
        input.error === 'access_denied' ? 'oauth_cancelled' : 'oauth_failed',
        next,
      );
    }
    let profile: ExternalProfile;
    try {
      profile = await this.provider(input.provider).complete(input.code, flow.v, flow.n, flow.r);
    } catch {
      throw new SocialSignInError('oauth_failed', next);
    }
    const provider = DB_PROVIDER[input.provider];

    if (flow.i === 'link') {
      if (!flow.u || flow.u !== input.currentUserId) {
        throw new SocialSignInError('oauth_failed', next);
      }
      await this.link(flow.u, provider, profile, input.request, next);
      return { kind: 'linked', next };
    }

    const existing = await this.db.externalIdentity.findUnique({
      where: { provider_subject: { provider, subject: profile.subject } },
    });
    if (existing) {
      await this.db.externalIdentity.update({
        where: { id: existing.id },
        data: { lastUsedAt: this.clock(), label: profile.label ?? existing.label },
      });
      return this.signIn(existing.userId, input.request, next);
    }

    if (profile.email && profile.emailVerified) {
      const user = await this.db.user.findUnique({ where: { email: profile.email } });
      if (user) {
        // Both sides must have proven the address; otherwise someone could pre-register it.
        if (user.emailVerifiedAt === null) {
          throw new SocialSignInError('account_exists', next);
        }
        await this.link(user.id, provider, profile, input.request, next);
        return this.signIn(user.id, input.request, next);
      }
      try {
        const issued = await this.identity.createLinkedAccount(
          {
            email: profile.email,
            displayName: profile.name ?? profile.email.split('@')[0] ?? 'New member',
            emailVerified: true,
            identity: { provider, subject: profile.subject, label: profile.label },
          },
          input.request,
        );
        return { kind: 'signed_in', issued, next };
      } catch (error) {
        // Invite-only signup continues on the form so the user can supply a code.
        if (!(error instanceof AppError) || error.code !== 'forbidden') {
          throw this.conflictToSignInError(error, next);
        }
      }
    }

    // New identities must complete the signup form, including the invite gate.
    const ticket = generateToken(32);
    await this.db.signupTicket.create({
      data: {
        id: uuidv7(),
        tokenHash: hashToken(ticket),
        provider,
        subject: profile.subject,
        label: profile.label ?? profile.name,
        expiresAt: new Date(this.clock().getTime() + this.ticketTtlMs),
      },
    });
    return { kind: 'needs_email', ticket, next };
  }

  /** What the finish-sign-up page shows. Null when the ticket is missing or expired. */
  async pendingSignup(ticket: string | undefined): Promise<PendingSignup | null> {
    const row = await this.liveTicket(ticket);
    return row ? { provider: PROVIDER_ID[row.provider], suggestedName: row.label } : null;
  }

  async finishSignup(
    ticket: string | undefined,
    body: FinishSignupRequest,
    request: RequestMeta,
  ): Promise<IssuedSession> {
    const row = await this.liveTicket(ticket);
    if (!row) {
      throw new AppError('unauthenticated', 'That sign-up took too long. Start again.');
    }
    const issued = await this.identity.createLinkedAccount(
      {
        email: body.email,
        displayName: body.displayName,
        emailVerified: false,
        identity: { provider: row.provider, subject: row.subject, label: row.label },
        accessCode: body.accessCode ?? null,
      },
      request,
    );
    await this.db.signupTicket.updateMany({
      where: { id: row.id, consumedAt: null },
      data: { consumedAt: this.clock() },
    });
    return issued;
  }

  async methods(userId: string): Promise<SignInMethods> {
    const [password, identities] = await Promise.all([
      this.db.passwordCredential.findUnique({ where: { userId }, select: { userId: true } }),
      this.db.externalIdentity.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
    ]);
    return {
      hasPassword: password !== null,
      identities: identities.map((identity) => ({
        provider: PROVIDER_ID[identity.provider],
        label: identity.label,
        subject: identity.subject,
        createdAt: identity.createdAt.toISOString(),
        lastUsedAt: identity.lastUsedAt?.toISOString() ?? null,
      })),
      available: this.available(),
    };
  }

  /** Disconnects a provider, unless it is the only way left to sign in. */
  async unlink(userId: string, providerId: IdentityProviderId, request: RequestMeta) {
    const provider = DB_PROVIDER[providerId];
    await this.db.$transaction(async (tx) => {
      const identities = await tx.externalIdentity.findMany({ where: { userId } });
      const target = identities.find((identity) => identity.provider === provider);
      if (!target) {
        throw new AppError('not_found', 'That sign-in method is not connected.');
      }
      const password = await tx.passwordCredential.findUnique({ where: { userId } });
      // Only methods that still sign in count: a retired Google row can't stand in for Roblox.
      const others = identities.filter((identity) => identity.id !== target.id);
      const remaining = RETIRED_DB.has(target.provider)
        ? others
        : others.filter((identity) => !RETIRED_DB.has(identity.provider));
      if (!password && remaining.length === 0) {
        throw new AppError(
          'conflict',
          'This is your only way to sign in. Set a password or connect another method first.',
        );
      }
      await tx.externalIdentity.delete({ where: { id: target.id } });
      await this.audit.record(
        {
          actor: { type: 'USER', userId },
          action: 'auth.identity.unlinked',
          targetType: 'user',
          targetId: userId,
          metadata: { provider: providerId },
          request,
        },
        tx,
      );
    });
  }

  private async signIn(userId: string, request: RequestMeta, next: string): Promise<SocialResult> {
    try {
      const result = await this.identity.signInVerifiedUser(userId, request);
      return 'mfaRequired' in result
        ? { kind: 'mfa', pending: result, next }
        : { kind: 'signed_in', issued: result, next };
    } catch (error) {
      if (error instanceof AppError) {
        throw new SocialSignInError('account_unavailable', next);
      }
      throw error;
    }
  }

  private async link(
    userId: string,
    provider: IdentityProvider,
    profile: ExternalProfile,
    request: RequestMeta,
    next: string,
  ): Promise<void> {
    const owner = await this.db.externalIdentity.findUnique({
      where: { provider_subject: { provider, subject: profile.subject } },
    });
    if (owner) {
      if (owner.userId !== userId) throw new SocialSignInError('identity_in_use', next);
      return;
    }
    // One account per provider identifies a person; a second one would be a second identity.
    const current = await this.db.externalIdentity.findUnique({
      where: { userId_provider: { userId, provider } },
      select: { id: true },
    });
    if (current) throw new SocialSignInError('provider_already_linked', next);
    try {
      await this.db.$transaction(async (tx) => {
        await tx.externalIdentity.create({
          data: {
            id: uuidv7(),
            userId,
            provider,
            subject: profile.subject,
            label: profile.label,
            lastUsedAt: this.clock(),
          },
        });
        await this.audit.record(
          {
            actor: { type: 'USER', userId },
            action: 'auth.identity.linked',
            targetType: 'user',
            targetId: userId,
            metadata: { provider: PROVIDER_ID[provider] },
            request,
          },
          tx,
        );
      });
    } catch (error) {
      // Either the identity was linked to someone else meanwhile, or this user connected a
      // different account from the same provider in another tab.
      if (isUniqueViolation(error)) throw new SocialSignInError('identity_in_use', next);
      throw error;
    }
  }

  private conflictToSignInError(error: unknown, next: string): unknown {
    if (error instanceof AppError && error.code === 'conflict') {
      const inUse = error.details?.some((d) => d.message === 'identity_in_use');
      return new SocialSignInError(inUse ? 'identity_in_use' : 'account_exists', next);
    }
    return error;
  }

  private async liveTicket(ticket: string | undefined) {
    if (!ticket || ticket.length < 32 || ticket.length > 128) return null;
    const row = await this.db.signupTicket.findUnique({ where: { tokenHash: hashToken(ticket) } });
    if (!row || row.consumedAt !== null || row.expiresAt <= this.clock()) return null;
    return row;
  }

  private readFlow(cookie: string | undefined): FlowState | null {
    if (!cookie || cookie.length > 2048) return null;
    try {
      const flow = JSON.parse(Buffer.from(cookie, 'base64url').toString('utf8')) as FlowState;
      if (typeof flow.s !== 'string' || typeof flow.v !== 'string' || typeof flow.n !== 'string') {
        return null;
      }
      return flow.exp > this.clock().getTime() ? flow : null;
    } catch {
      return null;
    }
  }

  private provider(id: IdentityProviderId): IdentityProviderPort {
    const provider = this.providers.get(id);
    if (!provider) {
      throw new AppError('not_found', 'This sign-in method is not available.');
    }
    return provider;
  }
}
