import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import { AppError, type MfaStatus } from '@luaflow/contracts';
import type { DatabaseClient, TotpFactor, TransactionClient } from '@luaflow/db';
import {
  base32Encode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashToken,
  normalizeRecoveryCode,
  totpUri,
  uuidv7,
  verifyPassword,
  verifyTotp,
  type EnvelopeEncryptor,
} from '@luaflow/security';
import { systemClock, type Clock } from './clock.js';

export interface MfaServiceOptions {
  /** Shown in authenticator apps next to the account name. */
  issuer?: string;
  clock?: Clock;
}

export interface TotpEnrollment {
  /** Base32 secret for manual entry. Shown once; the server only keeps it encrypted. */
  secret: string;
  uri: string;
}

export type SecondFactorMethod = 'totp' | 'recovery_code';

/** Login-time port used by IdentityService, so it does not depend on encryption itself. */
export interface SecondFactor {
  isEnabled(userId: string): Promise<boolean>;
  verify(userId: string, code: string): Promise<SecondFactorMethod | null>;
}

const UNAVAILABLE =
  'Two-step sign-in is not available on this server yet. The key service is not configured.';
const INVALID_CODE = 'That code is not valid. Check your authenticator app and try again.';

function totpAad(userId: string): Buffer {
  return Buffer.from(`lf:v1:user:${userId}:totp`, 'utf8');
}

/** Authenticator-app (TOTP) second factor with one-time recovery codes. */
export class MfaService implements SecondFactor {
  private readonly clock: Clock;
  private readonly issuer: string;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    /** Null when no KMS is configured; enrollment then reports provider_unavailable. */
    private readonly encryptor: EnvelopeEncryptor | null,
    options: MfaServiceOptions = {},
  ) {
    this.clock = options.clock ?? systemClock;
    this.issuer = options.issuer ?? 'ShipLua';
  }

  async status(userId: string): Promise<MfaStatus> {
    const [factor, remaining] = await Promise.all([
      this.db.totpFactor.findUnique({ where: { userId } }),
      this.db.mfaRecoveryCode.count({ where: { userId, usedAt: null } }),
    ]);
    const confirmedAt = factor?.confirmedAt ?? null;
    const enabled = confirmedAt !== null;
    return {
      enabled,
      enabledAt: confirmedAt?.toISOString() ?? null,
      recoveryCodesRemaining: enabled ? remaining : 0,
      available: this.encryptor !== null,
      pendingSetup: factor !== null && confirmedAt === null,
    };
  }

  async isEnabled(userId: string): Promise<boolean> {
    const factor = await this.db.totpFactor.findUnique({
      where: { userId },
      select: { confirmedAt: true },
    });
    return Boolean(factor?.confirmedAt);
  }

  /** Starts (or restarts) enrollment with a fresh secret. Not active until confirmed. */
  async beginEnrollment(userId: string, email: string): Promise<TotpEnrollment> {
    const encryptor = this.requireEncryptor();
    const existing = await this.db.totpFactor.findUnique({ where: { userId } });
    if (existing?.confirmedAt) {
      throw new AppError('conflict', 'Two-step sign-in is already on for this account.');
    }
    const secret = generateTotpSecret();
    try {
      const envelope = await encryptor.encrypt(secret, totpAad(userId));
      const data = {
        ciphertext: new Uint8Array(envelope.ciphertext),
        iv: new Uint8Array(envelope.iv),
        authTag: new Uint8Array(envelope.authTag),
        encryptedDataKey: new Uint8Array(envelope.encryptedDataKey),
        kmsKeyId: envelope.kmsKeyId,
        confirmedAt: null,
        lastUsedStep: null,
        createdAt: this.clock(),
      };
      // Only replaces an unconfirmed factor; a concurrent confirm wins.
      if (existing) {
        const replaced = await this.db.totpFactor.updateMany({
          where: { userId, confirmedAt: null },
          data,
        });
        if (replaced.count !== 1) {
          throw new AppError('conflict', 'Two-step sign-in is already on for this account.');
        }
      } else {
        await this.db.totpFactor.create({ data: { userId, ...data } });
      }
      return { secret: base32Encode(secret), uri: totpUri(secret, email, this.issuer) };
    } finally {
      secret.fill(0);
    }
  }

  /** Confirms enrollment with a first code. Returns recovery codes, shown once. */
  async confirmEnrollment(
    userId: string,
    sessionId: string,
    code: string,
    request: RequestMeta,
  ): Promise<string[]> {
    const factor = await this.db.totpFactor.findUnique({ where: { userId } });
    if (!factor) {
      throw new AppError('not_found', 'Start setting up two-step sign-in first.');
    }
    if (factor.confirmedAt) {
      throw new AppError('conflict', 'Two-step sign-in is already on for this account.');
    }
    const step = await this.matchTotp(factor, code);
    if (step === null) {
      throw new AppError('validation_failed', INVALID_CODE, [
        { path: 'code', message: INVALID_CODE },
      ]);
    }
    const codes = generateRecoveryCodes();
    await this.db.$transaction(async (tx) => {
      const confirmed = await tx.totpFactor.updateMany({
        where: { userId, confirmedAt: null },
        data: { confirmedAt: this.clock(), lastUsedStep: BigInt(step) },
      });
      if (confirmed.count !== 1) {
        throw new AppError('conflict', 'Two-step sign-in is already on for this account.');
      }
      await this.replaceRecoveryCodes(tx, userId, codes);
      // The session that proved the factor counts as second-factor verified.
      const verified = await tx.session.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { mfaVerifiedAt: this.clock() },
      });
      if (verified.count !== 1) {
        throw new AppError(
          'unauthenticated',
          'Your session expired while turning on two-step sign-in. Sign in again, then finish setup.',
        );
      }
      await this.audit.record(
        {
          actor: { type: 'USER', userId },
          action: 'auth.mfa.enabled',
          targetType: 'user',
          targetId: userId,
          request,
        },
        tx,
      );
    });
    return codes;
  }

  /** True when the person is OWNER or ADMIN of any non-deleted studio. */
  async holdsPrivilegedRole(userId: string): Promise<boolean> {
    const row = await this.db.membership.findFirst({
      where: {
        userId,
        role: { in: ['OWNER', 'ADMIN'] },
        org: { deletedAt: null },
      },
      select: { id: true },
    });
    return row !== null;
  }

  /** Turns MFA off. Requires the password and a current code (or a recovery code). */
  async disable(
    userId: string,
    password: string,
    code: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.assertPassword(userId, password);
    if (!(await this.isEnabled(userId))) {
      throw new AppError('not_found', 'Two-step sign-in is not on for this account.');
    }
    if (await this.holdsPrivilegedRole(userId)) {
      throw new AppError(
        'forbidden',
        'Workspace owners and admins must keep two-step sign-in on. Ask another owner to change your role first if you need to turn it off.',
      );
    }
    if ((await this.verify(userId, code)) === null) {
      await this.recordFailure(userId, 'disable', request);
      throw new AppError('validation_failed', INVALID_CODE, [
        { path: 'code', message: INVALID_CODE },
      ]);
    }
    await this.db.$transaction(async (tx) => {
      await tx.totpFactor.deleteMany({ where: { userId } });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await this.audit.record(
        {
          actor: { type: 'USER', userId },
          action: 'auth.mfa.disabled',
          targetType: 'user',
          targetId: userId,
          request,
        },
        tx,
      );
    });
  }

  /** Replaces all recovery codes. Requires a current authenticator code. */
  async regenerateRecoveryCodes(
    userId: string,
    code: string,
    request: RequestMeta,
  ): Promise<string[]> {
    const factor = await this.db.totpFactor.findUnique({ where: { userId } });
    if (!factor?.confirmedAt) {
      throw new AppError('not_found', 'Two-step sign-in is not on for this account.');
    }
    if ((await this.consumeTotp(factor, code)) === false) {
      await this.recordFailure(userId, 'regenerate', request);
      throw new AppError('validation_failed', INVALID_CODE, [
        { path: 'code', message: INVALID_CODE },
      ]);
    }
    const codes = generateRecoveryCodes();
    await this.db.$transaction(async (tx) => {
      await this.replaceRecoveryCodes(tx, userId, codes);
      await this.audit.record(
        {
          actor: { type: 'USER', userId },
          action: 'auth.mfa.recovery_codes_regenerated',
          targetType: 'user',
          targetId: userId,
          request,
        },
        tx,
      );
    });
    return codes;
  }

  /**
   * Checks a 6-digit authenticator code or a recovery code, consuming it so it cannot be
   * replayed. Returns which kind matched, or null.
   */
  async verify(userId: string, code: string): Promise<SecondFactorMethod | null> {
    const trimmed = code.trim();
    if (/^\d{6}$/.test(trimmed)) {
      const factor = await this.db.totpFactor.findUnique({ where: { userId } });
      if (!factor?.confirmedAt) {
        return null;
      }
      return (await this.consumeTotp(factor, trimmed)) ? 'totp' : null;
    }
    const normalized = normalizeRecoveryCode(trimmed);
    if (!/^[a-z2-9]{10}$/.test(normalized)) {
      return null;
    }
    const used = await this.db.mfaRecoveryCode.updateMany({
      where: { userId, codeHash: hashToken(normalized), usedAt: null },
      data: { usedAt: this.clock() },
    });
    if (used.count !== 1) {
      return null;
    }
    await this.audit.record({
      actor: { type: 'USER', userId },
      action: 'auth.mfa.recovery_code_used',
      targetType: 'user',
      targetId: userId,
    });
    return 'recovery_code';
  }

  /** Verifies a TOTP code and advances last_used_step atomically, so a code works once. */
  private async consumeTotp(factor: TotpFactor, code: string): Promise<boolean> {
    const step = await this.matchTotp(factor, code);
    if (step === null) {
      return false;
    }
    const advanced = await this.db.totpFactor.updateMany({
      where: {
        userId: factor.userId,
        OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: BigInt(step) } }],
      },
      data: { lastUsedStep: BigInt(step) },
    });
    return advanced.count === 1;
  }

  private async matchTotp(factor: TotpFactor, code: string): Promise<number | null> {
    const encryptor = this.requireEncryptor();
    const secret = await encryptor.decrypt(
      {
        ciphertext: Buffer.from(factor.ciphertext),
        iv: Buffer.from(factor.iv),
        authTag: Buffer.from(factor.authTag),
        encryptedDataKey: Buffer.from(factor.encryptedDataKey),
        kmsKeyId: factor.kmsKeyId,
      },
      totpAad(factor.userId),
    );
    try {
      const after = factor.lastUsedStep === null ? null : Number(factor.lastUsedStep);
      return verifyTotp(secret, code.trim(), this.clock(), after);
    } finally {
      secret.fill(0);
    }
  }

  private async replaceRecoveryCodes(
    tx: TransactionClient,
    userId: string,
    codes: readonly string[],
  ): Promise<void> {
    await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await tx.mfaRecoveryCode.createMany({
      data: codes.map((code) => ({
        id: uuidv7(),
        userId,
        codeHash: hashToken(normalizeRecoveryCode(code)),
      })),
    });
  }

  private async assertPassword(userId: string, password: string): Promise<void> {
    const credential = await this.db.passwordCredential.findUnique({ where: { userId } });
    if (!credential || !(await verifyPassword(credential.hash, password))) {
      throw new AppError('validation_failed', 'Your password is incorrect.', [
        { path: 'password', message: 'Your password is incorrect.' },
      ]);
    }
  }

  private async recordFailure(userId: string, during: string, request: RequestMeta) {
    await this.audit.record({
      actor: { type: 'USER', userId },
      action: 'auth.mfa.failed',
      outcome: 'failure',
      metadata: { during },
      request,
    });
  }

  private requireEncryptor(): EnvelopeEncryptor {
    if (!this.encryptor) {
      throw new AppError('provider_unavailable', UNAVAILABLE);
    }
    return this.encryptor;
  }
}
