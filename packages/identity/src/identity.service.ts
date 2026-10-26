import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type LoginRequest,
  type SessionSummary,
  type SignupRequest,
} from '@luaflow/contracts';
import {
  isUniqueViolation,
  type DatabaseClient,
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
import { systemClock, type Clock } from './clock.js';
import { toSessionSummary } from './mappers.js';

export interface IdentityServiceOptions {
  sessionTtlDays: number;
  sessionIdleTimeoutHours: number;
  /** Consecutive failed logins before the account is locked. */
  maxFailedLogins?: number;
  lockoutMinutes?: number;
  clock?: Clock;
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
        // Phase 2: respond identically and email the existing owner instead (anti-enumeration).
        throw new AppError('conflict', 'An account with this email already exists.');
      }
      throw error;
    }
  }

  async login(input: LoginRequest, request: RequestMeta): Promise<IssuedSession> {
    const now = this.clock();
    const user = await this.db.user.findUnique({
      where: { email: input.email },
      include: { password: true },
    });
    const usable = user !== null && user.deletedAt === null && user.status === 'ACTIVE';
    const locked =
      user?.lockedUntil !== null && user?.lockedUntil !== undefined && user.lockedUntil > now;

    // Always run one password verification so all paths take similar time.
    const passwordOk = await verifyPasswordOrDummy(
      usable && !locked ? user.password?.hash : null,
      input.password,
    );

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

    return this.db.$transaction(async (tx) => {
      const fresh = await tx.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
      const issued = await this.createSession(tx, fresh, request);
      await this.audit.record(
        {
          actor: { type: 'USER', userId: user.id },
          action: 'auth.login.succeeded',
          targetType: 'session',
          targetId: issued.sessionId,
          request,
        },
        tx,
      );
      return issued;
    });
  }

  /** Resolves a cookie token to an active session, or null. Never throws for bad tokens. */
  async authenticate(token: string | undefined): Promise<AuthenticatedSession | null> {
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
      },
    });
    return { user, sessionId: session.id, token, csrfToken: deriveCsrfToken(token), expiresAt };
  }
}
