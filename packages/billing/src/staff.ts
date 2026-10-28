import type { DatabaseClient, TransactionClient } from '@luaflow/db';

/**
 * Full access for the ShipLua team's own studios, without touching anyone else's limits.
 *
 * A person counts as staff only when every check passes: their email is on the server-side
 * allowlist (PLATFORM_ADMIN_EMAILS, never sent by the browser), that email is verified (so
 * nobody can claim an allow-listed address by signing up with it first), and the account is
 * active. A studio gets full access only while a staff member is one of its owners, so
 * inviting staff as a regular member, or a staff member leaving, changes nothing for others.
 * IP addresses play no part.
 */
export class StaffAccess {
  private readonly emails: ReadonlySet<string>;

  constructor(
    private readonly db: DatabaseClient,
    emails: readonly string[],
  ) {
    this.emails = new Set(emails.map((email) => email.toLowerCase()));
  }

  get enabled(): boolean {
    return this.emails.size > 0;
  }

  async isStaffUser(userId: string, client: DatabaseClient | TransactionClient = this.db) {
    if (!this.enabled) return false;
    const user = await client.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerifiedAt: true, status: true, deletedAt: true },
    });
    return Boolean(
      user &&
      this.emails.has(user.email.toLowerCase()) &&
      user.emailVerifiedAt !== null &&
      user.status === 'ACTIVE' &&
      user.deletedAt === null,
    );
  }

  /** Runs inside the studio's tenant transaction. */
  async isStaffStudio(tx: TransactionClient, orgId: string): Promise<boolean> {
    if (!this.enabled) return false;
    const owners = await tx.membership.findMany({
      where: { orgId, role: 'OWNER' },
      select: { userId: true },
      take: 20,
    });
    for (const owner of owners) {
      if (await this.isStaffUser(owner.userId, tx)) return true;
    }
    return false;
  }
}
