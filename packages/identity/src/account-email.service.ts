import { revokeTrustedDevices } from './login-gate.js';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import type { DatabaseClient, TransactionClient, User, UserTokenPurpose } from '@luaflow/db';
import {
  generateToken,
  hashPassword,
  hashToken,
  uuidv7,
  validatePasswordStrength,
} from '@luaflow/security';
import { systemClock, type Clock } from './clock.js';

/** Delivers one-time links. The token is only ever handed to the notifier. */
export interface AccountNotifier {
  emailVerification(user: User, token: string, validForMs: number): Promise<void>;
  passwordReset(user: User, token: string, validForMs: number): Promise<void>;
}

export interface AccountEmailOptions {
  verificationTtlMs?: number;
  resetTtlMs?: number;
  /** Minimum gap between verification emails to one user. */
  resendIntervalMs?: number;
  /** Minimum gap between password-reset emails to one account, regardless of caller IP. */
  resetMinIntervalMs?: number;
  clock?: Clock;
  /** Called when the notifier fails; delivery problems never change the API response. */
  onDeliveryError?: (error: unknown, purpose: UserTokenPurpose) => void;
}

const INVALID_LINK = 'This link is invalid or has expired. Request a new one.';

/** What happened when a verification email was asked for, so the UI can say it plainly. */
export type VerificationSendResult =
  | { status: 'sent'; validForSeconds: number }
  | { status: 'already_verified' }
  | { status: 'recently_sent'; retryAfterSeconds: number };

/** Email verification and password reset, both driven by single-use hashed tokens. */
export class AccountEmailService {
  private readonly clock: Clock;
  private readonly verificationTtlMs: number;
  private readonly resetTtlMs: number;
  private readonly resendIntervalMs: number;
  private readonly resetMinIntervalMs: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly notifier: AccountNotifier,
    private readonly options: AccountEmailOptions = {},
  ) {
    this.clock = options.clock ?? systemClock;
    this.verificationTtlMs = options.verificationTtlMs ?? 24 * 3_600_000;
    this.resetTtlMs = options.resetTtlMs ?? 60 * 60_000;
    this.resendIntervalMs = options.resendIntervalMs ?? 60_000;
    this.resetMinIntervalMs = options.resetMinIntervalMs ?? 60_000;
  }

  /**
   * Sends a verification link unless the address is verified or one was sent very recently.
   * Delivery failures are raised (as `provider_unavailable`) so the person is never told
   * "check your inbox" when nothing was sent; sign-up catches and logs them instead.
   */
  async sendVerification(user: User, request: RequestMeta): Promise<VerificationSendResult> {
    if (user.emailVerifiedAt) {
      return { status: 'already_verified' };
    }
    const now = this.clock();
    const recent = await this.db.userToken.findFirst({
      where: {
        userId: user.id,
        purpose: 'EMAIL_VERIFICATION',
        createdAt: { gt: new Date(now.getTime() - this.resendIntervalMs) },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, createdAt: true },
    });
    if (recent) {
      const waitMs = recent.createdAt.getTime() + this.resendIntervalMs - now.getTime();
      return { status: 'recently_sent', retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
    }
    const token = await this.issue(user, 'EMAIL_VERIFICATION', this.verificationTtlMs);
    await this.audit.record({
      actor: { type: 'USER', userId: user.id },
      action: 'auth.email.verification_sent',
      targetType: 'user',
      targetId: user.id,
      request,
    });
    try {
      await this.notifier.emailVerification(user, token, this.verificationTtlMs);
    } catch (error) {
      this.options.onDeliveryError?.(error, 'EMAIL_VERIFICATION');
      // The link never left: drop it so the next try is not blocked by the resend interval.
      await this.db.userToken.deleteMany({ where: { tokenHash: hashToken(token) } });
      throw new AppError(
        'provider_unavailable',
        'We couldn’t send the email. Email delivery isn’t working on shipLua right now; try again later.',
      );
    }
    return { status: 'sent', validForSeconds: Math.round(this.verificationTtlMs / 1000) };
  }

  async verifyEmail(token: string, request: RequestMeta): Promise<void> {
    const now = this.clock();
    await this.db.$transaction(async (tx) => {
      const record = await this.consume(tx, token, 'EMAIL_VERIFICATION', now);
      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: now },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: record.userId },
          action: 'auth.email.verified',
          targetType: 'user',
          targetId: record.userId,
          request,
        },
        tx,
      );
    });
  }

  /**
   * Always resolves the same way whether or not the email has an account, and does not wait
   * for delivery. A second request for the same account inside the minimum gap is ignored, so
   * many source addresses cannot flood one inbox. The first request for a real account still
   * does more database work than an unknown address.
   */
  async requestPasswordReset(email: string, request: RequestMeta): Promise<void> {
    const user = await this.db.user.findUnique({ where: { email } });
    if (!user || user.deletedAt !== null || user.status === 'DISABLED') {
      return;
    }
    const now = this.clock();
    const recent = await this.db.userToken.findFirst({
      where: {
        userId: user.id,
        purpose: 'PASSWORD_RESET',
        createdAt: { gt: new Date(now.getTime() - this.resetMinIntervalMs) },
      },
      select: { id: true },
    });
    if (recent) return;
    const token = await this.issue(user, 'PASSWORD_RESET', this.resetTtlMs);
    await this.audit.record({
      actor: { type: 'USER', userId: user.id },
      action: 'auth.password.reset_requested',
      targetType: 'user',
      targetId: user.id,
      request,
    });
    void this.deliver('PASSWORD_RESET', () =>
      this.notifier.passwordReset(user, token, this.resetTtlMs),
    );
  }

  /**
   * Sets a new password, signs out every session, clears any lockout and marks the email
   * verified (the link proved control of the inbox).
   */
  async resetPassword(token: string, password: string, request: RequestMeta): Promise<void> {
    const now = this.clock();
    const record = await this.db.userToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (
      !record ||
      record.purpose !== 'PASSWORD_RESET' ||
      record.user.deletedAt !== null ||
      record.user.status === 'DISABLED'
    ) {
      throw new AppError('validation_failed', INVALID_LINK);
    }
    const strength = validatePasswordStrength(password, {
      email: record.user.email,
      displayName: record.user.displayName,
    });
    if (!strength.ok) {
      throw new AppError('validation_failed', strength.reason, [
        { path: 'password', message: strength.reason },
      ]);
    }
    const hash = await hashPassword(password);
    await this.db.$transaction(async (tx) => {
      const consumed = await this.consume(tx, token, 'PASSWORD_RESET', now);
      await tx.passwordCredential.upsert({
        where: { userId: consumed.userId },
        create: { userId: consumed.userId, hash },
        update: { hash },
      });
      await tx.user.update({
        where: { id: consumed.userId },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          emailVerifiedAt: record.user.emailVerifiedAt ?? now,
        },
      });
      await tx.session.updateMany({
        where: { userId: consumed.userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'password_reset' },
      });
      await revokeTrustedDevices(tx, consumed.userId, now);
      // Any other outstanding reset links stop working too, and so does a pending email change,
      // which may be how someone else was taking the account.
      await tx.userToken.updateMany({
        where: {
          userId: consumed.userId,
          purpose: { in: ['PASSWORD_RESET', 'EMAIL_CHANGE'] },
          consumedAt: null,
        },
        data: { consumedAt: now },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: consumed.userId },
          action: 'auth.password.reset',
          targetType: 'user',
          targetId: consumed.userId,
          request,
        },
        tx,
      );
    });
  }

  private async issue(user: User, purpose: UserTokenPurpose, ttlMs: number): Promise<string> {
    const now = this.clock();
    const token = generateToken(32);
    await this.db.userToken.create({
      data: {
        id: uuidv7(),
        userId: user.id,
        purpose,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + ttlMs),
        createdAt: now,
      },
    });
    return token;
  }

  /** Atomically marks a token used; concurrent use of the same link succeeds at most once. */
  private async consume(
    tx: TransactionClient,
    token: string,
    purpose: UserTokenPurpose,
    now: Date,
  ) {
    const tokenHash = hashToken(token);
    const result = await tx.userToken.updateMany({
      where: { tokenHash, purpose, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (result.count !== 1) {
      throw new AppError('validation_failed', INVALID_LINK);
    }
    return tx.userToken.findUniqueOrThrow({ where: { tokenHash } });
  }

  private async deliver(purpose: UserTokenPurpose, send: () => Promise<void>): Promise<void> {
    try {
      await send();
    } catch (error) {
      this.options.onDeliveryError?.(error, purpose);
    }
  }
}
