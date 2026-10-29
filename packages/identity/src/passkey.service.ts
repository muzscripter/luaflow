import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type PasskeyLoginRequest,
  type PasskeyOptionsResponse,
  type PasskeyRegisterRequest,
  type PasskeySummary,
} from '@luaflow/contracts';
import { isUniqueViolation, type DatabaseClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { systemClock, type Clock } from './clock.js';
import type { IdentityService, IssuedSession } from './identity.service.js';

export interface PasskeyOptions {
  /** The web app's origin, e.g. https://shiplua.com. Passkeys are bound to its host name. */
  origin: string;
  rpName?: string;
  challengeTtlMs?: number;
  clock?: Clock;
}

const MAX_PASSKEYS_PER_USER = 10;
const SIGN_IN_FAILED = 'That passkey did not work. Try again or use your password.';
const EXPIRED = 'That took too long. Try again.';

/**
 * Passkey (WebAuthn) sign-in. Every challenge is single use and short-lived. Sign-in uses
 * discoverable credentials, so the browser offers the passkeys it has for this site and no email
 * is typed or revealed. User verification is required, so a passkey counts as two factors.
 */
export class PasskeyService {
  private readonly clock: Clock;
  private readonly rpId: string;
  private readonly challengeTtlMs: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly identity: IdentityService,
    private readonly options: PasskeyOptions,
  ) {
    this.clock = options.clock ?? systemClock;
    this.rpId = new URL(options.origin).hostname;
    this.challengeTtlMs = options.challengeTtlMs ?? 3 * 60_000;
  }

  async registrationOptions(user: {
    id: string;
    email: string;
    displayName: string;
  }): Promise<PasskeyOptionsResponse> {
    const existing = await this.db.passkey.findMany({
      where: { userId: user.id },
      select: { credentialId: true, transports: true },
    });
    const options = await generateRegistrationOptions({
      rpName: this.options.rpName ?? 'shipLua',
      rpID: this.rpId,
      userName: user.email,
      userDisplayName: user.displayName,
      userID: new TextEncoder().encode(user.id),
      attestationType: 'none',
      timeout: this.challengeTtlMs,
      excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    const challengeId = await this.saveChallenge(options.challenge, 'register', user.id);
    return { challengeId, options: { ...options } };
  }

  async register(
    userId: string,
    body: PasskeyRegisterRequest,
    request: RequestMeta,
  ): Promise<PasskeySummary> {
    const challenge = await this.consumeChallenge(body.challengeId, 'register', userId);
    if (!challenge) throw new AppError('validation_failed', EXPIRED);
    const count = await this.db.passkey.count({ where: { userId } });
    if (count >= MAX_PASSKEYS_PER_USER) {
      throw new AppError('conflict', `You can add up to ${MAX_PASSKEYS_PER_USER} passkeys.`);
    }
    let verification: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
      verification = await verifyRegistrationResponse({
        response: body.credential as unknown as RegistrationResponseJSON,
        expectedChallenge: challenge,
        expectedOrigin: this.options.origin,
        expectedRPID: this.rpId,
        requireUserVerification: true,
      });
    } catch {
      throw new AppError('validation_failed', 'That passkey could not be added. Try again.');
    }
    if (!verification.verified) {
      throw new AppError('validation_failed', 'That passkey could not be added. Try again.');
    }
    const { credential } = verification.registrationInfo;
    const now = this.clock();
    try {
      const row = await this.db.$transaction(async (tx) => {
        const created = await tx.passkey.create({
          data: {
            id: uuidv7(),
            userId,
            credentialId: credential.id,
            publicKey: Uint8Array.from(credential.publicKey),
            counter: BigInt(credential.counter),
            transports: (credential.transports ?? []).slice(0, 8),
            name: body.name,
            createdAt: now,
          },
        });
        await this.audit.record(
          {
            actor: { type: 'USER', userId },
            action: 'auth.passkey.added',
            targetType: 'user',
            targetId: userId,
            metadata: { passkeyId: created.id },
            request,
          },
          tx,
        );
        return created;
      });
      return toSummary(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('conflict', 'That passkey is already added to an account.');
      }
      throw error;
    }
  }

  async loginOptions(): Promise<PasskeyOptionsResponse> {
    const options = await generateAuthenticationOptions({
      rpID: this.rpId,
      userVerification: 'required',
      timeout: this.challengeTtlMs,
    });
    const challengeId = await this.saveChallenge(options.challenge, 'login', null);
    return { challengeId, options: { ...options } };
  }

  async login(body: PasskeyLoginRequest, request: RequestMeta): Promise<IssuedSession> {
    const challenge = await this.consumeChallenge(body.challengeId, 'login', null);
    if (!challenge) throw new AppError('unauthenticated', EXPIRED);
    const passkey = await this.db.passkey.findUnique({
      where: { credentialId: body.credential.id },
    });
    if (!passkey) throw new AppError('unauthenticated', SIGN_IN_FAILED);
    let verified: boolean;
    let newCounter = 0;
    try {
      const result = await verifyAuthenticationResponse({
        response: body.credential as unknown as AuthenticationResponseJSON,
        expectedChallenge: challenge,
        expectedOrigin: this.options.origin,
        expectedRPID: this.rpId,
        requireUserVerification: true,
        credential: {
          id: passkey.credentialId,
          publicKey: Uint8Array.from(passkey.publicKey),
          counter: Number(passkey.counter),
          transports: passkey.transports,
        },
      });
      verified = result.verified;
      newCounter = result.authenticationInfo.newCounter;
    } catch {
      verified = false;
    }
    if (!verified) {
      await this.audit.record({
        actor: { type: 'USER', userId: passkey.userId },
        action: 'auth.passkey.failed',
        outcome: 'failure',
        metadata: { passkeyId: passkey.id },
        request,
      });
      throw new AppError('unauthenticated', SIGN_IN_FAILED);
    }
    await this.db.passkey.update({
      where: { id: passkey.id },
      data: { counter: BigInt(newCounter), lastUsedAt: this.clock() },
    });
    try {
      return await this.identity.signInWithPasskey(passkey.userId, request);
    } catch (error) {
      // A banned or deleted account reads the same as a wrong passkey.
      if (error instanceof AppError && error.code === 'unauthenticated') {
        throw new AppError('unauthenticated', SIGN_IN_FAILED);
      }
      throw error;
    }
  }

  async list(userId: string): Promise<PasskeySummary[]> {
    const rows = await this.db.passkey.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toSummary);
  }

  /** Removes one of the caller's own passkeys. Another user's id is "not found". */
  async remove(userId: string, id: string, request: RequestMeta): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const removed = await tx.passkey.deleteMany({ where: { id, userId } });
      if (removed.count === 0) throw new AppError('not_found', 'Passkey not found.');
      await this.audit.record(
        {
          actor: { type: 'USER', userId },
          action: 'auth.passkey.removed',
          targetType: 'user',
          targetId: userId,
          metadata: { passkeyId: id },
          request,
        },
        tx,
      );
    });
  }

  private async saveChallenge(
    challenge: string,
    purpose: 'register' | 'login',
    userId: string | null,
  ): Promise<string> {
    const id = uuidv7();
    await this.db.passkeyChallenge.create({
      data: {
        id,
        userId,
        challenge,
        purpose,
        expiresAt: new Date(this.clock().getTime() + this.challengeTtlMs),
      },
    });
    return id;
  }

  /** Marks the challenge used and returns it, or null when missing, used, expired or not ours. */
  private async consumeChallenge(
    id: string,
    purpose: 'register' | 'login',
    userId: string | null,
  ): Promise<string | null> {
    const now = this.clock();
    const row = await this.db.passkeyChallenge.findUnique({ where: { id } });
    if (!row || row.purpose !== purpose || row.userId !== userId) return null;
    const consumed = await this.db.passkeyChallenge.updateMany({
      where: { id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    return consumed.count === 1 ? row.challenge : null;
  }
}

function toSummary(row: {
  id: string;
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}): PasskeySummary {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}
