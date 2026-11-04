import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  MFA_CHALLENGE_TTL_MS,
  type LoginRequest,
  type SessionSummary,
  type SignupRequest,
} from '@luaflow/contracts';
import {
  isUniqueViolation,
  type DatabaseClient,
  type Prisma,
  type TransactionClient,
  type User,
} from '@luaflow/db';
import {
  deriveCsrfToken,
  generateToken,
  hashPassword,
  hashToken,
  uuidv7,
  validatePasswordStrength,
  verifyPasswordOrDummy,
} from '@luaflow/security';
import { banSubjects, deviceKeyFromId, findActiveBan, type BanKind } from './access-ban.js';
import { systemClock, type Clock } from './clock.js';
import { toSessionSummary } from './mappers.js';
import type { SecondFactor } from './mfa.service.js';
import type { LoginGate } from './login-gate.js';
import type { PolicyService } from './policy.service.js';

export interface IdentityServiceOptions {
  sessionTtlDays: number;
  sessionIdleTimeoutHours: number;
  /** Consecutive failed logins before the account is locked. */
  maxFailedLogins?: number;
  lockoutMinutes?: number;
  /** When set, accounts with a confirmed factor get a challenge instead of a session. */
  secondFactor?: SecondFactor;
  mfaChallengeTtlMs?: number;
  /** Decides whether a new account may be created (invite-only sign-up, referrals). */
  signupGate?: SignupGate;
  /** Records versioned ToS + Data Use acceptance at sign-up. */
  policies: PolicyService;
  /** Told after a sign-in from a browser and network this account has not used before. */
  loginAlerts?: LoginAlertNotifier;
  /** Human check and failure counters that run before the password hash. */
  loginGate?: LoginGate;
  clock?: Clock;
}

export interface NewSignIn {
  at: Date;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface LoginAlertNotifier {
  newDevice(user: User, signIn: NewSignIn): Promise<void>;
}

/**
 * Runs inside the sign-up transaction, after the user row exists. Throwing refuses the sign-up
 * and rolls the account back, so an invite is only used up by an account that was created.
 */
export interface SignupGate {
  admit(
    tx: TransactionClient,
    input: { userId: string; email: string; code: string | null },
  ): Promise<void>;
}

/** Password step passed but a second factor is required before a session is issued. */
export interface PendingMfa {
  mfaRequired: true;
  challengeToken: string;
  expiresAt: Date;
}

/** Returned once at login/signup. `token` goes into the cookie and is never stored. */
export interface IssuedSession {
  user: User;
  sessionId: string;
  token: string;
  csrfToken: string;
  expiresAt: Date;
}

export interface AuthenticatedSession {
  user: User;
  sessionId: string;
  csrfToken: string;
}

const LAST_SEEN_WRITE_INTERVAL_MS = 60_000;
const MAX_ACTIVE_SESSIONS_PER_USER = 50;
const INVALID_CREDENTIALS = 'Email or password is incorrect.';
const HUMAN_CHECK_NEEDED = 'Please confirm you are a person to continue signing in.';
const MAX_MFA_ATTEMPTS = 5;
const MFA_EXPIRED = 'This sign-in attempt expired. Enter your email and password again.';

export class IdentityService {
  private readonly clock: Clock;
  private readonly maxFailedLogins: number;
  private readonly lockoutMs: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly options: IdentityServiceOptions,
  ) {
    this.clock = options.clock ?? systemClock;
    this.maxFailedLogins = options.maxFailedLogins ?? 5;
    this.lockoutMs = (options.lockoutMinutes ?? 15) * 60_000;
  }

  async signup(input: SignupRequest, request: RequestMeta): Promise<IssuedSession> {
    const strength = validatePasswordStrength(input.password, {
      email: input.email,
      displayName: input.displayName,
    });
    if (!strength.ok) {
      throw new AppError('validation_failed', strength.reason, [
        { path: 'password', message: strength.reason },
      ]);
    }
    await this.assertSignupAllowed(input.email, request);
    const passwordHash = await hashPassword(input.password);
    const userId = uuidv7();
    try {
      return await this.db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            id: userId,
            email: input.email,
            displayName: input.displayName,
            password: { create: { hash: passwordHash } },
          },
        });
        await this.options.signupGate?.admit(tx, {
          userId: user.id,
          email: user.email,
          code: input.accessCode ?? null,
        });
        await this.options.policies.recordAcceptances(
          tx,
          user.id,
          {
            termsVersion: input.termsVersion,
            dataUseVersion: input.dataUseVersion,
            ageConfirmed: input.ageConfirmed,
          },
          request,
        );
        const issued = await this.createSession(tx, user, request);
        await this.audit.record(
          {
            actor: { type: 'USER', userId: user.id },
            action: 'auth.signup',
            targetType: 'user',
            targetId: user.id,
            request,
          },
          tx,
        );
        return issued;
      });
    } catch (error) {
      if (isUniqueViolation(error, 'email')) {
        // Same status and wording whether the email is taken or not discoverable: do not confirm
        // that an account exists. (Once mail is on, send the owner a "you already have an account"
        // note instead of changing this response.)
        throw await this.duplicateEmailError(input.email, input.accessCode ?? null);
      }
      throw error;
    }
  }

  /**
   * `trustedDeviceToken` is the `__Host-lf_device` cookie, when the browser has one. A trusted
   * browser of this account skips the human check; anyone else may be asked for one first.
   */
  async login(
    input: LoginRequest,
    request: RequestMeta,
    trustedDeviceToken?: string,
  ): Promise<IssuedSession | PendingMfa> {
    await this.assertNetworkAllowed(request);
    const now = this.clock();
    const user = await this.db.user.findUnique({
      where: { email: input.email },
      include: { password: true },
    });
    const usable = user !== null && user.deletedAt === null && user.status === 'ACTIVE';
    const locked =
      user?.lockedUntil !== null && user?.lockedUntil !== undefined && user.lockedUntil > now;

    // Before any hash: decide whether this sign-in has to prove it is a person.
    const gate = this.options.loginGate;
    if (gate?.humanCheckEnabled) {
      const trusted = await gate.isTrusted(user?.id ?? null, trustedDeviceToken);
      const challenge = trusted ? null : await gate.challengeNeeded(input.email);
      if (challenge?.needed) {
        const passed = await gate.verifyHuman(input.humanCheckToken, request.ipAddress ?? null);
        if (!passed) {
          await this.audit.record({
            actor: { type: 'ANONYMOUS' },
            action: 'auth.login.challenged',
            outcome: 'denied',
            metadata: {
              reason: challenge.reason,
              token: input.humanCheckToken ? 'invalid' : 'missing',
            },
            request,
          });
          throw new AppError('challenge_required', HUMAN_CHECK_NEEDED);
        }
      }
    }

    // Always run one password verification so all paths take similar time.
    const passwordOk = await verifyPasswordOrDummy(
      usable && !locked ? user.password?.hash : null,
      input.password,
    );
    if (!usable || locked || !passwordOk) {
      await gate?.recordFailure(input.email);
    } else {
      await gate?.recordSuccess(input.email);
    }

    if (!user || !usable) {
      await this.audit.record({
        actor: { type: 'ANONYMOUS' },
        action: 'auth.login.failed',
        outcome: 'failure',
        metadata: { reason: user ? 'account_unusable' : 'unknown_email' },
        request,
      });
      throw new AppError('unauthenticated', INVALID_CREDENTIALS);
    }
    if (locked) {
      await this.audit.record({
        actor: { type: 'USER', userId: user.id },
        action: 'auth.login.failed',
        outcome: 'denied',
        metadata: { reason: 'locked' },
        request,
      });
      // Same message as a wrong password, so lockout state is not an oracle.
      throw new AppError('unauthenticated', INVALID_CREDENTIALS);
    }
    if (!passwordOk) {
      await this.recordFailedLogin(user, now, request);
      throw new AppError('unauthenticated', INVALID_CREDENTIALS);
    }

    const factor = this.options.secondFactor;
    if (factor && (await factor.isEnabled(user.id))) {
      return this.issueMfaChallenge(user, request);
    }
    return this.completeLogin(user.id, request, null);
  }

  /**
   * Remembers this browser after a completed sign-in, so its next password sign-in skips the
   * human check. Null when there is no gate or the browser is already trusted.
   */
  async rememberDevice(userId: string, current: string | undefined) {
    return this.options.loginGate?.remember(userId, current) ?? null;
  }

  /** Exchanges a login challenge plus an authenticator or recovery code for a session. */
  async completeMfaLogin(
    challengeToken: string,
    code: string,
    request: RequestMeta,
  ): Promise<IssuedSession> {
    const factor = this.options.secondFactor;
    const now = this.clock();
    const challenge = await this.db.mfaChallenge.findUnique({
      where: { tokenHash: hashToken(challengeToken) },
    });
    if (!factor || !challenge || challenge.consumedAt !== null || challenge.expiresAt <= now) {
      throw new AppError('unauthenticated', MFA_EXPIRED);
    }
    // Count the attempt before checking the code, so parallel guesses share the budget.
    const counted = await this.db.mfaChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, attempts: { lt: MAX_MFA_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count !== 1) {
      throw new AppError('unauthenticated', MFA_EXPIRED);
    }
    const method = await factor.verify(challenge.userId, code);
    if (method === null) {
      await this.audit.record({
        actor: { type: 'USER', userId: challenge.userId },
        action: 'auth.mfa.failed',
        outcome: 'failure',
        metadata: { during: 'login', attempt: challenge.attempts + 1 },
        request,
      });
      throw new AppError('validation_failed', 'That code is not valid.', [
        { path: 'code', message: 'That code is not valid.' },
      ]);
    }
    const consumed = await this.db.mfaChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) {
      throw new AppError('unauthenticated', MFA_EXPIRED);
    }
    return this.completeLogin(challenge.userId, request, method);
  }

  private async issueMfaChallenge(user: User, request: RequestMeta): Promise<PendingMfa> {
    const now = this.clock();
    const token = generateToken(32);
    const expiresAt = new Date(
      now.getTime() + (this.options.mfaChallengeTtlMs ?? MFA_CHALLENGE_TTL_MS),
    );
    await this.db.$transaction(async (tx) => {
      // The password was right, so the failure counter resets here as for a full login.
      await tx.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
      // One live challenge per user; older ones stop working.
      await tx.mfaChallenge.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.mfaChallenge.create({
        data: { id: uuidv7(), userId: user.id, tokenHash: hashToken(token), expiresAt },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: user.id },
          action: 'auth.mfa.challenge_issued',
          targetType: 'user',
          targetId: user.id,
          request,
        },
        tx,
      );
    });
    return { mfaRequired: true, challengeToken: token, expiresAt };
  }

  private async completeLogin(
    userId: string,
    request: RequestMeta,
    mfaMethod: string | null,
  ): Promise<IssuedSession> {
    await this.assertNetworkAllowed(request);
    const issued = await this.db.$transaction(async (tx) => {
      const fresh = await tx.user.update({
        where: { id: userId },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
      if (fresh.deletedAt !== null || fresh.status !== 'ACTIVE') {
        throw new AppError('unauthenticated', INVALID_CREDENTIALS);
      }
      if (await findActiveBan(tx, this.clock(), [{ kind: 'ACCOUNT', subject: userId }])) {
        throw new AppError('unauthenticated', INVALID_CREDENTIALS);
      }
      const newDevice = await this.isNewDevice(tx, userId, request);
      const issued = await this.createSession(tx, fresh, request, mfaMethod !== null);
      await this.audit.record(
        {
          actor: { type: 'USER', userId },
          action: 'auth.login.succeeded',
          targetType: 'session',
          targetId: issued.sessionId,
          ...(mfaMethod ? { metadata: { mfa: mfaMethod } } : {}),
          request,
        },
        tx,
      );
      return { issued, newDevice };
    });
    if (issued.newDevice && this.options.loginAlerts) {
      // Best effort: a mail outage must not block sign-in.
      this.options.loginAlerts
        .newDevice(issued.issued.user, {
          at: this.clock(),
          ipAddress: request.ipAddress ?? null,
          userAgent: request.userAgent?.slice(0, 200) ?? null,
        })
        .catch(() => undefined);
    }
    return issued.issued;
  }

  /**
   * True when the account has signed in before, but never from this browser nor this network.
   * The very first sign-in is not "new": there is nothing to compare it with.
   */
  private async isNewDevice(
    tx: TransactionClient,
    userId: string,
    request: RequestMeta,
  ): Promise<boolean> {
    const previous = await tx.session.count({ where: { userId } });
    if (previous === 0) return false;
    const deviceKey = deviceKeyFromId(request.deviceId);
    const known: Prisma.SessionWhereInput[] = [];
    if (deviceKey) known.push({ deviceKey });
    if (request.ipAddress) known.push({ ipAddress: request.ipAddress });
    if (known.length === 0) return false;
    const seen = await tx.session.count({ where: { userId, OR: known } });
    return seen === 0;
  }

  /**
   * Signs in a user who proved who they are with Roblox. Accounts with a second factor
   * still get a challenge first, exactly as after a password.
   */
  async signInVerifiedUser(
    userId: string,
    request: RequestMeta,
  ): Promise<IssuedSession | PendingMfa> {
    await this.assertNetworkAllowed(request);
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt !== null || user.status !== 'ACTIVE') {
      throw new AppError('unauthenticated', 'This account cannot sign in.');
    }
    const factor = this.options.secondFactor;
    if (factor && (await factor.isEnabled(user.id))) {
      return this.issueMfaChallenge(user, request);
    }
    return this.completeLogin(user.id, request, null);
  }

  /**
   * Signs in a user who proved who they are with a passkey. The passkey checked user
   * verification (PIN or biometrics) on the device, so it counts as a second factor too.
   */
  async signInWithPasskey(userId: string, request: RequestMeta): Promise<IssuedSession> {
    return this.completeLogin(userId, request, 'passkey');
  }

  /**
   * Creates an account without a password, linked to a Roblox identity, and signs it in. A
   * duplicate email is a generic validation failure (no enumeration); a duplicate identity is
   * "identity_in_use".
   */
  async createLinkedAccount(
    input: {
      email: string;
      displayName: string;
      emailVerified: boolean;
      identity: { provider: 'ROBLOX'; subject: string; label: string | null };
      accessCode?: string | null;
      termsVersion: string;
      dataUseVersion: string;
      ageConfirmed: true;
    },
    request: RequestMeta,
  ): Promise<IssuedSession> {
    await this.assertSignupAllowed(input.email, request);
    const now = this.clock();
    const userId = uuidv7();
    try {
      return await this.db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            id: userId,
            email: input.email,
            displayName: input.displayName,
            emailVerifiedAt: input.emailVerified ? now : null,
            identities: {
              create: {
                id: uuidv7(),
                provider: input.identity.provider,
                subject: input.identity.subject,
                label: input.identity.label,
                lastUsedAt: now,
              },
            },
          },
        });
        await this.options.signupGate?.admit(tx, {
          userId: user.id,
          email: user.email,
          code: input.accessCode ?? null,
        });
        await this.options.policies.recordAcceptances(
          tx,
          user.id,
          {
            termsVersion: input.termsVersion,
            dataUseVersion: input.dataUseVersion,
            ageConfirmed: input.ageConfirmed,
          },
          request,
        );
        const issued = await this.createSession(tx, user, request);
        await this.audit.record(
          {
            actor: { type: 'USER', userId: user.id },
            action: 'auth.signup',
            targetType: 'user',
            targetId: user.id,
            metadata: { via: input.identity.provider.toLowerCase() },
            request,
          },
          tx,
        );
        return issued;
      });
    } catch (error) {
      if (isUniqueViolation(error, 'email')) {
        throw await this.duplicateEmailError(input.email, input.accessCode ?? null);
      }
      if (isUniqueViolation(error, 'subject')) {
        throw new AppError('conflict', 'That account is already connected to a shipLua user.', [
          { path: 'identity', message: 'identity_in_use' },
        ]);
      }
      throw error;
    }
  }

  /** Resolves a cookie token to an active session, or null. Never throws for bad tokens. */
  async authenticate(
    token: string | undefined,
    request: RequestMeta = {},
  ): Promise<AuthenticatedSession | null> {
    if (!token || token.length < 32 || token.length > 128) {
      return null;
    }
    const now = this.clock();
    const session = await this.db.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!session || session.revokedAt !== null || session.expiresAt <= now) {
      return null;
    }
    const idleCutoff = now.getTime() - this.options.sessionIdleTimeoutHours * 3_600_000;
    if (session.lastSeenAt.getTime() < idleCutoff) {
      await this.db.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'idle_timeout' },
      });
      return null;
    }
    const { user } = session;
    if (user.deletedAt !== null || user.status !== 'ACTIVE') {
      return null;
    }
    const banned = await findActiveBan(
      this.db,
      now,
      banSubjects({
        userId: user.id,
        ips: [request.ipAddress, session.ipAddress],
        deviceIds: [request.deviceId],
        deviceKeys: [session.deviceKey],
      }),
    );
    if (banned) {
      await this.db.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'access_ban' },
      });
      return null;
    }
    if (now.getTime() - session.lastSeenAt.getTime() > LAST_SEEN_WRITE_INTERVAL_MS) {
      await this.db.session.update({ where: { id: session.id }, data: { lastSeenAt: now } });
    }
    return { user, sessionId: session.id, csrfToken: deriveCsrfToken(token) };
  }

  async logout(userId: string, sessionId: string, request: RequestMeta): Promise<void> {
    await this.revoke(userId, sessionId, 'logout', 'auth.logout', request);
  }

  async listSessions(userId: string, currentSessionId: string): Promise<SessionSummary[]> {
    const sessions = await this.db.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: this.clock() } },
      orderBy: { lastSeenAt: 'desc' },
      take: MAX_ACTIVE_SESSIONS_PER_USER,
    });
    return sessions.map((session) => toSessionSummary(session, currentSessionId));
  }

  /** Revokes one of the caller's own sessions. Another user's session id is "not found". */
  async revokeSession(userId: string, sessionId: string, request: RequestMeta): Promise<void> {
    const revoked = await this.revoke(
      userId,
      sessionId,
      'user_revoked',
      'auth.session.revoked',
      request,
    );
    if (!revoked) {
      throw new AppError('not_found', 'Session not found.');
    }
  }

  /** "Sign out everywhere else": every other live session of this user, one audit row each. */
  async revokeOtherSessions(
    userId: string,
    currentSessionId: string,
    request: RequestMeta,
  ): Promise<number> {
    return this.db.$transaction(async (tx) => {
      const now = this.clock();
      const others = await tx.session.findMany({
        where: { userId, id: { not: currentSessionId }, revokedAt: null, expiresAt: { gt: now } },
        select: { id: true },
      });
      if (others.length === 0) return 0;
      const ids = others.map((row) => row.id);
      await tx.session.updateMany({
        where: { id: { in: ids }, userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'user_revoked_others' },
      });
      for (const id of ids) {
        await this.audit.record(
          {
            actor: { type: 'USER', userId },
            action: 'auth.session.revoked',
            targetType: 'session',
            targetId: id,
            metadata: { via: 'sign_out_others' },
            request,
          },
          tx,
        );
      }
      return ids.length;
    });
  }

  private async revoke(
    userId: string,
    sessionId: string,
    reason: string,
    action: 'auth.logout' | 'auth.session.revoked',
    request: RequestMeta,
  ): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const result = await tx.session.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: this.clock(), revokedReason: reason },
      });
      if (result.count === 0) {
        return false;
      }
      await this.audit.record(
        {
          actor: { type: 'USER', userId },
          action,
          targetType: 'session',
          targetId: sessionId,
          request,
        },
        tx,
      );
      return true;
    });
  }

  private async recordFailedLogin(user: User, now: Date, request: RequestMeta): Promise<void> {
    // Atomic increment so concurrent attempts cannot undercount.
    const updated = await this.db.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 } },
    });
    const shouldLock = updated.failedLoginCount >= this.maxFailedLogins;
    if (shouldLock) {
      await this.db.user.update({
        where: { id: user.id },
        data: { lockedUntil: new Date(now.getTime() + this.lockoutMs), failedLoginCount: 0 },
      });
    }
    await this.audit.record({
      actor: { type: 'USER', userId: user.id },
      action: shouldLock ? 'auth.login.locked' : 'auth.login.failed',
      outcome: shouldLock ? 'denied' : 'failure',
      metadata: { reason: 'bad_password', failedCount: updated.failedLoginCount },
      request,
    });
  }

  private async createSession(
    tx: TransactionClient,
    user: User,
    request: RequestMeta,
    mfaVerified = false,
  ): Promise<IssuedSession> {
    const now = this.clock();
    const token = generateToken(32);
    const expiresAt = new Date(now.getTime() + this.options.sessionTtlDays * 86_400_000);
    const session = await tx.session.create({
      data: {
        id: uuidv7(),
        userId: user.id,
        tokenHash: hashToken(token),
        createdAt: now,
        lastSeenAt: now,
        expiresAt,
        ipAddress: request.ipAddress ?? null,
        userAgent: request.userAgent?.slice(0, 512) ?? null,
        deviceKey: deviceKeyFromId(request.deviceId),
        mfaVerifiedAt: mfaVerified ? now : null,
      },
    });
    return { user, sessionId: session.id, token, csrfToken: deriveCsrfToken(token), expiresAt };
  }

  /** IP and browser bans. Account bans stay on the same message as a wrong password. */
  private async assertNetworkAllowed(request: RequestMeta): Promise<void> {
    const kind = await this.networkBan(request);
    if (kind === 'IP') {
      throw new AppError('forbidden', 'Sign-in from this network is not allowed.');
    }
    if (kind === 'DEVICE') {
      throw new AppError('forbidden', 'Sign-in from this browser is not allowed.');
    }
  }

  /**
   * The error for an email that already has an account. The signup gate (invite-only) would run
   * after the user row exists, so a taken email would otherwise fail before the gate and differ
   * from a new email ("invite-only" vs "couldn't create"). Run the gate against a throwaway row in
   * a transaction that always rolls back, and answer with its error when it refuses; nothing
   * (invite use, membership) is kept.
   */
  private async duplicateEmailError(email: string, code: string | null): Promise<unknown> {
    const generic = new AppError(
      'validation_failed',
      'We couldn’t create that account. If you already have one, sign in instead.',
    );
    const gate = this.options.signupGate;
    if (!gate) return generic;
    const rollback = new Error('signup check rollback');
    try {
      await this.db.$transaction(async (tx) => {
        const id = uuidv7();
        await tx.user.create({
          data: { id, email: `${id}@signup-check.invalid`, displayName: 'signup check' },
        });
        await gate.admit(tx, { userId: id, email, code });
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback && error instanceof AppError) return error;
      if (error !== rollback) throw error;
    }
    return generic;
  }

  private async assertSignupAllowed(email: string, request: RequestMeta): Promise<void> {
    await this.assertNetworkAllowed(request);
    const banned = await findActiveBan(this.db, this.clock(), banSubjects({ email }));
    if (banned) {
      throw new AppError('forbidden', 'An account cannot be created for this email.');
    }
  }

  private async networkBan(
    request: RequestMeta,
  ): Promise<Extract<BanKind, 'IP' | 'DEVICE'> | null> {
    const banned = await findActiveBan(
      this.db,
      this.clock(),
      banSubjects({ ips: [request.ipAddress], deviceIds: [request.deviceId] }),
    );
    return banned?.kind === 'IP' || banned?.kind === 'DEVICE' ? banned.kind : null;
  }
}
