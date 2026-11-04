import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import type { DatabaseClient } from '@luaflow/db';
import { uuidv7, verifyPassword } from '@luaflow/security';
import { emailBanSubject, findActiveBan } from './access-ban.js';
import type { Clock } from './clock.js';
import { systemClock } from './clock.js';

const LIVE_SUBSCRIPTION = new Set(['TRIALING', 'ACTIVE', 'PAST_DUE']);

/** Revokes Roblox OAuth grants (and API keys) this person created, then deletes the rows. */
export interface GrantedConnectionRevoker {
  revokeGrantedBy(input: {
    userId: string;
    robloxUserId: bigint | null;
    /** Studios where this person is the only member. Every connection on them is removed. */
    soleOrgIds: readonly string[];
    actorUserId: string;
    request: RequestMeta;
  }): Promise<{ revoked: number; remoteFailed: number }>;
}

export interface AccountErasureOptions {
  /** Lower-cased platform-admin emails. Those accounts cannot be erased from here. */
  protectedEmails?: readonly string[];
  revokeConnections: GrantedConnectionRevoker['revokeGrantedBy'];
  clock?: Clock;
}

export interface EraseAccountInput {
  userId: string;
  confirmEmail: string;
  /** Required when the account has a password. Omitted for social-only sign-in. */
  password?: string | null;
  actorUserId: string;
  mode: 'self' | 'admin';
  reason?: string;
  request: RequestMeta;
}

/**
 * Right to erasure. The user row stays as a tombstone so studios keep tasks and comments
 * ("Deleted user") and the append-only audit log keeps its actor id. Personal fields, credentials,
 * sessions and Roblox tokens are removed. The audit log itself is not rewritten.
 */
export class AccountErasureService {
  private readonly clock: Clock;
  private readonly protectedEmails: ReadonlySet<string>;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly options: AccountErasureOptions,
  ) {
    this.clock = options.clock ?? systemClock;
    this.protectedEmails = new Set(
      (options.protectedEmails ?? []).map((email) => email.toLowerCase()),
    );
  }

  async erase(input: EraseAccountInput): Promise<{ connectionsRevoked: number }> {
    const now = this.clock();
    const user = await this.db.user.findUnique({
      where: { id: input.userId },
      include: { password: true, identities: true },
    });
    if (!user || user.deletedAt !== null) {
      throw new AppError('not_found', 'Account not found.');
    }
    if (input.mode === 'self' && input.actorUserId !== user.id) {
      throw new AppError('forbidden', 'You can only delete your own account.');
    }
    if (this.protectedEmails.has(user.email.toLowerCase())) {
      throw new AppError('forbidden', 'This account cannot be deleted from here.');
    }
    if (input.confirmEmail.trim().toLowerCase() !== user.email) {
      throw new AppError('validation_failed', 'Type the account email exactly to confirm.', [
        { path: 'confirmEmail', message: 'Does not match this account' },
      ]);
    }
    if (input.mode === 'self' && user.password) {
      const password = input.password ?? '';
      if (!password || !(await verifyPassword(user.password.hash, password))) {
        throw new AppError('validation_failed', 'That password is not correct.', [
          { path: 'password', message: 'That password is not correct.' },
        ]);
      }
    }

    const memberships = await this.db.membership.findMany({
      where: { userId: user.id },
      include: { org: { include: { billingAccount: true } } },
    });
    const soleOrgIds: string[] = [];
    for (const membership of memberships) {
      const [members, owners] = await Promise.all([
        this.db.membership.count({ where: { orgId: membership.orgId } }),
        this.db.membership.count({ where: { orgId: membership.orgId, role: 'OWNER' } }),
      ]);
      const account = membership.org.billingAccount;
      if (members === 1 && account?.stripeSubscriptionId && LIVE_SUBSCRIPTION.has(account.status)) {
        throw new AppError(
          'conflict',
          `Cancel the subscription on ${membership.org.name} before deleting this account.`,
        );
      }
      if (membership.role === 'OWNER' && owners === 1 && members > 1) {
        const who = input.mode === 'admin' ? 'This person is' : 'You are';
        throw new AppError(
          'conflict',
          `${who} the only owner of ${membership.org.name}. Transfer ownership before deleting this account.`,
        );
      }
      if (members === 1) soleOrgIds.push(membership.orgId);
    }

    const roblox = user.identities.find((identity) => identity.provider === 'ROBLOX');
    const robloxUserId =
      roblox && /^\d{1,20}$/.test(roblox.subject) ? BigInt(roblox.subject) : null;
    const { revoked, remoteFailed } = await this.options.revokeConnections({
      userId: user.id,
      robloxUserId,
      soleOrgIds,
      actorUserId: input.actorUserId,
      request: input.request,
    });

    const accountBanned = await findActiveBan(this.db, now, [
      { kind: 'ACCOUNT', subject: user.id },
    ]);
    const keepEmailOut = input.mode === 'admin' && accountBanned !== null;

    await this.db.$transaction(async (tx) => {
      if (keepEmailOut) {
        await tx.accessBan.create({
          data: {
            id: uuidv7(),
            kind: 'EMAIL',
            subject: emailBanSubject(user.email),
            reason: 'Account was deleted while banned',
            createdById: input.actorUserId,
            createdAt: now,
          },
        });
      }
      for (const orgId of soleOrgIds) {
        await tx.organization.updateMany({
          where: { id: orgId, deletedAt: null },
          data: { deletedAt: now },
        });
      }
      await tx.membership.deleteMany({ where: { userId: user.id } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.trustedDevice.deleteMany({ where: { userId: user.id } });
      await tx.userToken.deleteMany({ where: { userId: user.id } });
      await tx.passwordCredential.deleteMany({ where: { userId: user.id } });
      await tx.totpFactor.deleteMany({ where: { userId: user.id } });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.mfaChallenge.deleteMany({ where: { userId: user.id } });
      await tx.externalIdentity.deleteMany({ where: { userId: user.id } });
      await tx.passkey.deleteMany({ where: { userId: user.id } });
      await tx.passkeyChallenge.deleteMany({ where: { userId: user.id } });
      await tx.oAuthFlow.deleteMany({ where: { userId: user.id } });
      await tx.inboxState.deleteMany({ where: { userId: user.id } });
      await tx.inboxMessage.deleteMany({ where: { userId: user.id } });
      await tx.knownIssueAffected.deleteMany({ where: { userId: user.id } });
      await tx.productReport.updateMany({
        where: { userId: user.id },
        data: {
          title: 'Deleted account',
          details: '',
          page: null,
          browser: null,
          allowContact: false,
          reply: null,
          teamNote: null,
        },
      });
      await tx.referralCode.updateMany({
        where: { userId: user.id, disabledAt: null },
        data: { disabledAt: now },
      });
      await tx.studioToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.agentToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.user.update({
        where: { id: user.id },
        data: {
          email: `deleted+${user.id}@users.invalid`,
          displayName: 'Deleted user',
          username: null,
          status: 'DISABLED',
          deletedAt: now,
          emailVerifiedAt: null,
          jobRole: null,
          startWith: null,
          productNews: false,
          onboardedAt: null,
          aiImprovementOptIn: false,
          aiImprovementOptInAt: null,
          aiImprovementConsentVersion: null,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: input.actorUserId },
          action: input.mode === 'admin' ? 'admin.user_deleted' : 'account.erased',
          targetType: 'user',
          targetId: user.id,
          metadata: {
            connectionsRevoked: revoked,
            remoteRevokeFailed: remoteFailed,
            studiosClosed: soleOrgIds.length,
            ...(input.reason ? { reason: input.reason.slice(0, 200) } : {}),
          },
          request: input.request,
        },
        tx,
      );
    });

    return { connectionsRevoked: revoked };
  }
}
