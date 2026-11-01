import { revokeTrustedDevices } from './login-gate.js';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { Prisma, type DatabaseClient } from '@luaflow/db';
import {
  generateToken,
  hashPassword,
  hashToken,
  uuidv7,
  validatePasswordStrength,
  verifyPassword,
} from '@luaflow/security';
import { systemClock, type Clock } from './clock.js';

/** Delivers email-change links and the "your account changed" notice to the old address. */
export interface AccountChangeNotifier {
  emailChangeLink(
    to: string,
    user: { displayName: string },
    token: string,
    validForMs: number,
  ): Promise<void>;
  accountChanged(
    to: string,
    user: { displayName: string },
    change:
      | { kind: 'password' }
      | { kind: 'email'; newEmail: string }
      | { kind: 'email_requested'; newEmail: string },
  ): Promise<void>;
}

export interface AccountChangeOptions {
  emailChangeTtlMs?: number;
  /** Minimum gap between email-change links for one account. */
  emailChangeIntervalMs?: number;
  /** Wrong passwords before the account locks; shared with sign-in. */
  maxFailedLogins?: number;
  lockoutMinutes?: number;
  /** An account without a password must have signed in this recently to change its email. */
  recentSignInMs?: number;
  clock?: Clock;
  onDeliveryError?: (error: unknown, what: string) => void;
}

const INVALID_LINK = 'This link is invalid or has expired. Ask for a new one from Settings.';
const WRONG_PASSWORD = 'That password is not correct.';
const LOCKED = 'Too many wrong passwords. Wait 15 minutes and try again.';
const SIGN_IN_AGAIN =
  'For your security, sign out and sign in again with Roblox, then change your email within 15 minutes.';

/**
 * Changing the password or email of a signed-in account. A password change needs the current
 * password and signs out every other session. An email change sends a single-use link to the
 * new address (the address is bound to the token, never taken from the confirming request) and
 * tells the old address once it is done.
 */
export class AccountChangeService {
  private readonly clock: Clock;
  private readonly emailChangeTtlMs: number;
  private readonly emailChangeIntervalMs: number;
  private readonly maxFailedLogins: number;
  private readonly lockoutMs: number;
  private readonly recentSignInMs: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly notifier: AccountChangeNotifier,
    private readonly options: AccountChangeOptions = {},
  ) {
    this.clock = options.clock ?? systemClock;
    this.emailChangeTtlMs = options.emailChangeTtlMs ?? 60 * 60_000;
    this.emailChangeIntervalMs = options.emailChangeIntervalMs ?? 60_000;
    this.maxFailedLogins = options.maxFailedLogins ?? 5;
    this.lockoutMs = (options.lockoutMinutes ?? 15) * 60_000;
    this.recentSignInMs = options.recentSignInMs ?? 15 * 60_000;
  }

  async changePassword(
    input: { userId: string; sessionId: string; currentPassword: string; newPassword: string },
    request: RequestMeta,
  ): Promise<void> {
    const user = await this.db.user.findUnique({
      where: { id: input.userId },
      include: { password: true },
    });
    if (!user || user.deletedAt !== null) throw new AppError('not_found', 'Account not found.');
    if (!user.password) {
      throw new AppError(
        'conflict',
        'This account has no password yet. Use "Forgot password" on the sign-in page to set one.',
      );
    }
    await this.checkPassword(
      user,
      user.password.hash,
      input.currentPassword,
      'currentPassword',
      request,
    );
    const strength = validatePasswordStrength(input.newPassword, {
      email: user.email,
      displayName: user.displayName,
    });
    if (!strength.ok) {
      throw new AppError('validation_failed', strength.reason, [
        { path: 'newPassword', message: strength.reason },
      ]);
    }
    const hash = await hashPassword(input.newPassword);
    const now = this.clock();
    await this.db.$transaction(async (tx) => {
      await tx.passwordCredential.update({ where: { userId: user.id }, data: { hash } });
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null, id: { not: input.sessionId } },
        data: { revokedAt: now, revokedReason: 'password_changed' },
      });
      // Every remembered browser has to pass the human check again.
      await revokeTrustedDevices(tx, user.id, now);
      await tx.userToken.updateMany({
        // A pending email change may be someone else's; securing the account cancels it.
        where: {
          userId: user.id,
          purpose: { in: ['PASSWORD_RESET', 'EMAIL_CHANGE'] },
          consumedAt: null,
        },
        data: { consumedAt: now },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: user.id },
          action: 'auth.password.changed',
          targetType: 'user',
          targetId: user.id,
          request,
        },
        tx,
      );
    });
    void this.deliver('password_changed', () =>
      this.notifier.accountChanged(user.email, user, { kind: 'password' }),
    );
  }

  /** Always answers the same way, so it cannot be used to learn which emails have accounts. */
  async requestEmailChange(
    input: { userId: string; sessionId: string; newEmail: string; password?: string | undefined },
    request: RequestMeta,
  ): Promise<{ validForSeconds: number }> {
    const answer = { validForSeconds: Math.round(this.emailChangeTtlMs / 1000) };
    const user = await this.db.user.findUnique({
      where: { id: input.userId },
      include: { password: true },
    });
    if (!user || user.deletedAt !== null) throw new AppError('not_found', 'Account not found.');
    if (user.password) {
      if (!input.password) {
        throw new AppError('validation_failed', WRONG_PASSWORD, [
          { path: 'password', message: WRONG_PASSWORD },
        ]);
      }
      await this.checkPassword(user, user.password.hash, input.password, 'password', request);
    } else {
      // No password to ask for (Roblox sign-in only), so only a fresh sign-in counts: an old or
      // stolen session alone must not be able to move the account to another inbox.
      const session = await this.db.session.findFirst({
        where: { id: input.sessionId, userId: user.id, revokedAt: null },
        select: { createdAt: true },
      });
      if (!session || this.clock().getTime() - session.createdAt.getTime() > this.recentSignInMs) {
        throw new AppError('forbidden', SIGN_IN_AGAIN);
      }
    }
    const newEmail = input.newEmail.trim().toLowerCase();
    if (newEmail === user.email) {
      throw new AppError('validation_failed', 'That is already your email.', [
        { path: 'newEmail', message: 'That is already your email.' },
      ]);
    }
    const now = this.clock();
    const taken = await this.db.user.findUnique({
      where: { email: newEmail },
      select: { id: true },
    });
    // A link is stored even for a taken address (it can never be confirmed, and nobody receives
    // it), so the per-account rate limit behaves the same either way.
    const token = generateToken(32);
    await this.db.$transaction(async (tx) => {
      // One issuance per account at a time, so the rate limit and "only the newest link works"
      // hold under concurrent requests.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`email-change:${user.id}`}, 0))`;
      const recent = await tx.userToken.findFirst({
        where: {
          userId: user.id,
          purpose: 'EMAIL_CHANGE',
          createdAt: { gt: new Date(now.getTime() - this.emailChangeIntervalMs) },
        },
        select: { id: true },
      });
      if (recent) {
        throw new AppError(
          'rate_limited',
          'A link was sent a moment ago. Wait a minute and try again.',
        );
      }
      await this.audit.record(
        {
          actor: { type: 'USER', userId: user.id },
          action: 'auth.email.change_requested',
          targetType: 'user',
          targetId: user.id,
          request,
        },
        tx,
      );
      // Only the newest link works.
      await tx.userToken.updateMany({
        where: { userId: user.id, purpose: 'EMAIL_CHANGE', consumedAt: null },
        data: { consumedAt: now },
      });
      await tx.userToken.create({
        data: {
          id: uuidv7(),
          userId: user.id,
          purpose: 'EMAIL_CHANGE',
          tokenHash: hashToken(token),
          newEmail,
          expiresAt: new Date(now.getTime() + this.emailChangeTtlMs),
          createdAt: now,
        },
      });
    });
    // The current address hears about the request at once, so the owner can stop it by
    // resetting the password (which cancels pending links).
    void this.deliver('email_change_requested_notice', () =>
      this.notifier.accountChanged(user.email, user, { kind: 'email_requested', newEmail }),
    );
    if (taken) return answer;
    void this.deliver('email_change_link', () =>
      this.notifier.emailChangeLink(newEmail, user, token, this.emailChangeTtlMs),
    );
    return answer;
  }

  /** Moves the account to the address bound to the link, marks it verified, tells the old one. */
  async confirmEmailChange(token: string, request: RequestMeta): Promise<{ email: string }> {
    const now = this.clock();
    const tokenHash = hashToken(token);
    let previous: { email: string; displayName: string } | null = null;
    let newEmail = '';
    try {
      await this.db.$transaction(async (tx) => {
        const used = await tx.userToken.updateMany({
          where: { tokenHash, purpose: 'EMAIL_CHANGE', consumedAt: null, expiresAt: { gt: now } },
          data: { consumedAt: now },
        });
        if (used.count !== 1) throw new AppError('validation_failed', INVALID_LINK);
        const record = await tx.userToken.findUniqueOrThrow({
          where: { tokenHash },
          include: { user: true },
        });
        if (!record.newEmail || record.user.deletedAt !== null) {
          throw new AppError('validation_failed', INVALID_LINK);
        }
        previous = { email: record.user.email, displayName: record.user.displayName };
        newEmail = record.newEmail;
        await tx.user.update({
          where: { id: record.userId },
          data: { email: newEmail, emailVerifiedAt: now },
        });
        // Links sent to the old address must not keep working.
        await tx.userToken.updateMany({
          where: {
            userId: record.userId,
            purpose: { in: ['EMAIL_VERIFICATION', 'PASSWORD_RESET', 'EMAIL_CHANGE'] },
            consumedAt: null,
          },
          data: { consumedAt: now },
        });
        await this.audit.record(
          {
            actor: { type: 'USER', userId: record.userId },
            action: 'auth.email.changed',
            targetType: 'user',
            targetId: record.userId,
            request,
          },
          tx,
        );
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError('conflict', 'That email is already used by another account.');
      }
      throw error;
    }
    const old = previous as { email: string; displayName: string } | null;
    if (old) {
      void this.deliver('email_changed_notice', () =>
        this.notifier.accountChanged(old.email, old, { kind: 'email', newEmail }),
      );
    }
    return { email: newEmail };
  }

  /** Checks a password like sign-in does: lockout first, and wrong answers count toward it. */
  private async checkPassword(
    user: { id: string; lockedUntil: Date | null },
    hash: string,
    password: string,
    path: string,
    request: RequestMeta,
  ): Promise<void> {
    const now = this.clock();
    if (user.lockedUntil !== null && user.lockedUntil > now) {
      throw new AppError('rate_limited', LOCKED);
    }
    if (await verifyPassword(hash, password)) {
      await this.db.user.update({ where: { id: user.id }, data: { failedLoginCount: 0 } });
      return;
    }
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
      targetType: 'user',
      targetId: user.id,
      metadata: { reason: 'bad_password_reauth', failedCount: updated.failedLoginCount },
      request,
    });
    if (shouldLock) throw new AppError('rate_limited', LOCKED);
    throw new AppError('validation_failed', WRONG_PASSWORD, [{ path, message: WRONG_PASSWORD }]);
  }

  private async deliver(what: string, send: () => Promise<void>): Promise<void> {
    try {
      await send();
    } catch (error) {
      this.options.onDeliveryError?.(error, what);
    }
  }
}
