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
    change: { kind: 'password' } | { kind: 'email'; newEmail: string },
  ): Promise<void>;
}

export interface AccountChangeOptions {
  emailChangeTtlMs?: number;
  /** Minimum gap between email-change links for one account. */
  emailChangeIntervalMs?: number;
  clock?: Clock;
  onDeliveryError?: (error: unknown, what: string) => void;
}

const INVALID_LINK = 'This link is invalid or has expired. Ask for a new one from Settings.';
const WRONG_PASSWORD = 'That password is not correct.';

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

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly notifier: AccountChangeNotifier,
    private readonly options: AccountChangeOptions = {},
  ) {
    this.clock = options.clock ?? systemClock;
    this.emailChangeTtlMs = options.emailChangeTtlMs ?? 60 * 60_000;
    this.emailChangeIntervalMs = options.emailChangeIntervalMs ?? 60_000;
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
    if (!(await verifyPassword(user.password.hash, input.currentPassword))) {
      throw new AppError('validation_failed', WRONG_PASSWORD, [
        { path: 'currentPassword', message: WRONG_PASSWORD },
      ]);
    }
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
      await tx.userToken.updateMany({
        where: { userId: user.id, purpose: 'PASSWORD_RESET', consumedAt: null },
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
    input: { userId: string; newEmail: string; password?: string | undefined },
    request: RequestMeta,
  ): Promise<{ validForSeconds: number }> {
    const answer = { validForSeconds: Math.round(this.emailChangeTtlMs / 1000) };
    const user = await this.db.user.findUnique({
      where: { id: input.userId },
      include: { password: true },
    });
    if (!user || user.deletedAt !== null) throw new AppError('not_found', 'Account not found.');
    if (user.password) {
      if (!input.password || !(await verifyPassword(user.password.hash, input.password))) {
        throw new AppError('validation_failed', WRONG_PASSWORD, [
          { path: 'password', message: WRONG_PASSWORD },
        ]);
      }
    }
    const newEmail = input.newEmail.trim().toLowerCase();
    if (newEmail === user.email) {
      throw new AppError('validation_failed', 'That is already your email.', [
        { path: 'newEmail', message: 'That is already your email.' },
      ]);
    }
    const now = this.clock();
    const recent = await this.db.userToken.findFirst({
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
    const taken = await this.db.user.findUnique({
      where: { email: newEmail },
      select: { id: true },
    });
    await this.audit.record({
      actor: { type: 'USER', userId: user.id },
      action: 'auth.email.change_requested',
      targetType: 'user',
      targetId: user.id,
      request,
    });
    // A link is stored even for a taken address (it can never be confirmed, and nobody receives
    // it), so the per-account rate limit behaves the same either way.
    const token = generateToken(32);
    await this.db.$transaction(async (tx) => {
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
            purpose: { in: ['EMAIL_VERIFICATION', 'PASSWORD_RESET'] },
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

  private async deliver(what: string, send: () => Promise<void>): Promise<void> {
    try {
      await send();
    } catch (error) {
      this.options.onDeliveryError?.(error, what);
    }
  }
}
