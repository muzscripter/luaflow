import type { AuditAction, AuditLogService, RequestMeta } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import type { DatabaseClient, TransactionClient } from '@luaflow/db';
import { verifyPassword } from '@luaflow/security';
import {
  blockingStudio,
  deletionCredentialOk,
  studiosToClose,
  tombstoneEmail,
  type DeletionMembership,
} from './account-rules.js';
import type { Clock } from './clock.js';
import { systemClock } from './clock.js';

/** Revokes Roblox OAuth connections this person created. Implemented in @luaflow/connections. */
export interface OwnedConnectionRevoker {
  revokeOwnedByUser(
    userId: string,
    actorUserId: string,
    request: RequestMeta,
  ): Promise<{ connections: number; remoteRevoked: number; localOnly: number }>;
}

export interface EraseAccountInput {
  userId: string;
  /** The signed-in person. Themselves, or a platform admin. */
  actorUserId: string;
  request?: RequestMeta;
  /**
   * Present when the person deletes their own account. A platform admin omits it; the route
   * has already required two-step sign-in and the admin allowlist.
   */
  self?: { sessionId: string; confirmEmail: string; password?: string };
  /** Audit text when an admin deletes the account. */
  reason?: string;
  revoker: OwnedConnectionRevoker;
}

const PASSWORD_MISMATCH = 'That password doesn’t match.';
const RECENT_SIGN_IN =
  'Sign in again, then delete the account within 15 minutes. This account has no password.';

/**
 * Erases one person's account: personal fields, sign-in secrets, sessions, and the Roblox
 * OAuth grants they created. Studio data other members still use is kept. See account-rules.
 *
 * Sign-in identities (Roblox and Google) store only the provider's user id, never a token, and
 * this codebase has no remote revoke call for them. They are deleted locally so the provider
 * account can be linked again. OAuth connection refresh tokens are revoked at Roblox when the
 * key service can read them (`RobloxPort.revoke`); otherwise the local secret is destroyed.
 */
export class AccountErasureService {
  private readonly clock: Clock;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    options: { clock?: Clock } = {},
  ) {
    this.clock = options.clock ?? systemClock;
  }

  async erase(input: EraseAccountInput): Promise<void> {
    const user = await this.db.user.findUnique({
      where: { id: input.userId },
      include: { password: true },
    });
    if (!user || user.deletedAt !== null) {
      throw new AppError('not_found', 'Account not found.');
    }
    if (input.self) {
      await this.assertSelf(user.id, user.email, user.password?.hash ?? null, input.self);
    }

    const memberships = await this.membershipFacts(user.id);
    const blocked = blockingStudio(memberships);
    if (blocked)
      throw new AppError('conflict', this.blockMessage(blocked.orgName, input.self !== undefined));

    // Revoke before the account row changes. Each studio is its own tenant transaction, so this
    // cannot sit inside the erasure transaction. If erasure then fails, the grants are already
    // gone, which is the safe direction for the Roblox app's user cap.
    const revoked = await input.revoker.revokeOwnedByUser(
      user.id,
      input.actorUserId,
      input.request ?? {},
    );

    const now = this.clock();
    const action: AuditAction = input.self ? 'auth.account_deleted' : 'admin.user_deleted';
    await this.db.$transaction(async (tx) => {
      const fresh = await this.membershipFacts(user.id, tx);
      const stillBlocked = blockingStudio(fresh);
      if (stillBlocked) {
        throw new AppError(
          'conflict',
          this.blockMessage(stillBlocked.orgName, input.self !== undefined),
        );
      }
      const closing = new Set(studiosToClose(fresh));
      for (const membership of fresh) {
        if (closing.has(membership.orgId)) {
          await tx.organization.update({
            where: { id: membership.orgId },
            data: { deletedAt: now },
          });
        }
      }
      await tx.membership.deleteMany({ where: { userId: user.id } });

      const identities = await tx.externalIdentity.findMany({
        where: { userId: user.id },
        select: { provider: true, subject: true },
      });
      if (identities.length > 0) {
        await tx.signupTicket.deleteMany({
          where: {
            OR: identities.map((identity) => ({
              provider: identity.provider,
              subject: identity.subject,
            })),
          },
        });
      }
      await tx.externalIdentity.deleteMany({ where: { userId: user.id } });
      await tx.oAuthFlow.deleteMany({ where: { userId: user.id } });
      await tx.passwordCredential.deleteMany({ where: { userId: user.id } });
      await tx.totpFactor.deleteMany({ where: { userId: user.id } });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.mfaChallenge.deleteMany({ where: { userId: user.id } });
      await tx.userToken.deleteMany({ where: { userId: user.id } });
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'account_deleted' },
      });
      await tx.studioToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.agentToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.referralCode.updateMany({
        where: { userId: user.id, disabledAt: null },
        data: { disabledAt: now },
      });

      await tx.user.update({
        where: { id: user.id },
        data: {
          email: tombstoneEmail(user.id),
          displayName: 'Deleted user',
          username: null,
          status: 'DISABLED',
          deletedAt: now,
          emailVerifiedAt: null,
          jobRole: null,
          startWith: null,
          productNews: false,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: input.actorUserId },
          action,
          targetType: 'user',
          targetId: user.id,
          metadata: {
            connectionsRevoked: revoked.connections,
            remoteRevoked: revoked.remoteRevoked,
            localOnly: revoked.localOnly,
            studiosClosed: closing.size,
            ...(input.reason ? { reason: input.reason.slice(0, 200) } : {}),
          },
          request: input.request,
        },
        tx,
      );
    });
  }

  private blockMessage(orgName: string, self: boolean): string {
    const who = self ? 'You are' : 'This person is';
    return `${who} the only owner of ${orgName}, which still has other members. Make someone else an owner, then delete the account.`;
  }

  private async assertSelf(
    userId: string,
    email: string,
    passwordHash: string | null,
    self: NonNullable<EraseAccountInput['self']>,
  ): Promise<void> {
    if (self.confirmEmail !== email) {
      throw new AppError('validation_failed', 'Type the email address on this account.', [
        { path: 'confirmEmail', message: 'Does not match this account' },
      ]);
    }
    const session = await this.db.session.findFirst({
      where: { id: self.sessionId, userId, revokedAt: null },
    });
    if (!session) {
      throw new AppError('unauthenticated', 'Sign in to continue.');
    }
    const passwordOk = passwordHash
      ? self.password
        ? await verifyPassword(passwordHash, self.password)
        : false
      : false;
    const decision = deletionCredentialOk({
      hasPassword: passwordHash !== null,
      passwordOk,
      sessionAgeMs: this.clock().getTime() - session.createdAt.getTime(),
    });
    if (!decision.ok) {
      throw new AppError(
        decision.reason === 'password' ? 'unauthenticated' : 'conflict',
        decision.reason === 'password' ? PASSWORD_MISMATCH : RECENT_SIGN_IN,
        decision.reason === 'password' ? [{ path: 'password', message: PASSWORD_MISMATCH }] : [],
      );
    }
  }

  private async membershipFacts(
    userId: string,
    tx: DatabaseClient | TransactionClient = this.db,
  ): Promise<DeletionMembership[]> {
    const rows = await tx.membership.findMany({
      where: { userId, org: { deletedAt: null } },
      include: {
        org: {
          select: {
            id: true,
            name: true,
            memberships: { select: { role: true } },
          },
        },
      },
    });
    return rows.map((row) => ({
      orgId: row.org.id,
      orgName: row.org.name,
      role: row.role,
      memberCount: row.org.memberships.length,
      ownerCount: row.org.memberships.filter((member) => member.role === 'OWNER').length,
    }));
  }
}
