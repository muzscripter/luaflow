import type { AuditLogService } from '@luaflow/audit-log';
import type { DatabaseClient } from '@luaflow/db';

export interface RevokeExposedInvitesOptions {
  /** Invites created before this moment had their code in a `/signup?invite=` link. */
  createdBefore: Date;
  /** Count only; change nothing. */
  dryRun: boolean;
  clock?: () => Date;
}

export interface RevokeExposedInvitesResult {
  /** Invites still usable (not revoked, not used up, not expired) that match the cutoff. */
  matched: number;
  revoked: number;
}

/**
 * Turns off access invites whose code went out in a query-string link (server and CDN logs,
 * Referer headers) before links moved the code into the URL fragment. Only invites that could
 * still create an account are touched; used-up, expired and already revoked ones are left as
 * they are. Each revocation writes an audit row in the same transaction. Codes are never read:
 * only ids and counts leave this function. Running it twice changes nothing the second time.
 */
export async function revokeExposedAccessInvites(
  db: DatabaseClient,
  audit: AuditLogService,
  options: RevokeExposedInvitesOptions,
): Promise<RevokeExposedInvitesResult> {
  const now = (options.clock ?? (() => new Date()))();
  return db.$transaction(async (tx) => {
    const candidates = await tx.accessInvite.findMany({
      where: {
        revokedAt: null,
        createdAt: { lt: options.createdBefore },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true, uses: true, maxUses: true },
    });
    const usable = candidates.filter((invite) => invite.uses < invite.maxUses);
    if (options.dryRun || usable.length === 0) {
      return { matched: usable.length, revoked: 0 };
    }
    const updated = await tx.accessInvite.updateMany({
      where: { id: { in: usable.map((invite) => invite.id) }, revokedAt: null },
      data: { revokedAt: now },
    });
    for (const invite of usable) {
      await audit.record(
        {
          actor: { type: 'SYSTEM' },
          action: 'admin.access_invite_revoked',
          targetType: 'access_invite',
          targetId: invite.id,
          metadata: { reason: 'code_exposed_in_query_string' },
        },
        tx,
      );
    }
    return { matched: usable.length, revoked: updated.count };
  });
}
