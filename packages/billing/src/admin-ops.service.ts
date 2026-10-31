import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { withPlatformAdmin, type DatabaseClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { randomCode } from './access.js';
import type { PlatformAdmin } from './admin.service.js';
import { hashBetaCode } from './billing.service.js';

const DAY_MS = 86_400_000;
const AUDIT_PAGE = 100;

/** Audit actions that never carry anything an admin shouldn't see; metadata is still trimmed. */
const SAFE_METADATA_KEYS = new Set([
  'reason',
  'label',
  'via',
  'role',
  'plan',
  'amount',
  'remoteRevoked',
  'secretsDestroyed',
  'byAdmin',
  'enabled',
  'forEmail',
  'maxUses',
]);

/**
 * The beta waitlist and the ShipLua team's read-only views of people, Roblox connections and
 * the audit log across studios. Reads never include secrets, AI conversations or scripts.
 */
export class PlatformOpsService {
  private readonly clock: () => Date;
  private readonly admins: ReadonlySet<string>;
  private readonly appUrl: string;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    options: { admins: readonly string[]; appUrl?: string; clock?: () => Date },
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.admins = new Set(options.admins.map((email) => email.toLowerCase()));
    this.appUrl = options.appUrl ?? '';
  }

  // ───────────────────────────── Waitlist ─────────────────────────────

  /**
   * Records a request to join. Always looks the same to the caller, whether the email is new,
   * already waiting, or already has an account, so the form can't be used to find accounts.
   */
  async requestAccess(input: { email: string; name: string; note?: string | undefined }) {
    const email = input.email.toLowerCase();
    const [user, pending] = await Promise.all([
      this.db.user.findUnique({ where: { email }, select: { id: true } }),
      this.db.accessRequest.findFirst({ where: { email, status: 'PENDING' }, select: { id: true } }),
    ]);
    if (user || pending) return;
    await this.db.accessRequest
      .create({
        data: {
          id: uuidv7(),
          email,
          name: input.name,
          note: input.note ? input.note.slice(0, 500) : null,
          createdAt: this.clock(),
        },
      })
      .catch((error: unknown) => {
        // Two requests at once: the partial unique index keeps one; the answer is the same.
        if ((error as { code?: string }).code === 'P2002') return;
        throw error;
      });
  }

  async listAccessRequests() {
    const rows = await this.db.accessRequest.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });
    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      name: row.name,
      note: row.note,
      status: row.status,
      decidedAt: row.decidedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /**
   * Approving creates a one-use invite bound to the request's email. The code is returned once
   * so the caller can email it; only its hash is stored.
   */
  async decideAccessRequest(
    admin: PlatformAdmin,
    id: string,
    input: { approve: boolean; expiresInDays: number },
    request: RequestMeta = {},
  ): Promise<{ email: string; name: string; link: string; expiresAt: Date } | null> {
    const now = this.clock();
    return this.db.$transaction(async (tx) => {
      const row = await tx.accessRequest.findUnique({ where: { id } });
      if (!row) throw new AppError('not_found', 'Request not found.');
      if (row.status !== 'PENDING') {
        throw new AppError('conflict', 'This request was already answered.');
      }
      if (!input.approve) {
        await tx.accessRequest.update({
          where: { id },
          data: { status: 'DECLINED', decidedById: admin.userId, decidedAt: now },
        });
        await this.audit.record(
          {
            actor: { type: 'USER', userId: admin.userId },
            action: 'admin.access_request_declined',
            targetType: 'access_request',
            targetId: id,
            request,
          },
          tx,
        );
        return null;
      }
      const body = randomCode(8);
      const code = `INV-${body.slice(0, 4)}-${body.slice(4, 8)}`;
      const inviteId = uuidv7();
      const expiresAt = new Date(now.getTime() + input.expiresInDays * DAY_MS);
      await tx.accessInvite.create({
        data: {
          id: inviteId,
          codeHash: hashBetaCode(code),
          prefix: code.slice(0, 8),
          label: `Waitlist: ${row.name}`.slice(0, 100),
          email: row.email,
          maxUses: 1,
          expiresAt,
          createdById: admin.userId,
          createdAt: now,
        },
      });
      await tx.accessRequest.update({
        where: { id },
        data: { status: 'APPROVED', inviteId, decidedById: admin.userId, decidedAt: now },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.access_request_approved',
          targetType: 'access_request',
          targetId: id,
          metadata: { inviteId, expiresInDays: input.expiresInDays },
          request,
        },
        tx,
      );
      const link = `${this.appUrl}/signup?invite=${encodeURIComponent(code)}&email=${encodeURIComponent(row.email)}`;
      return { email: row.email, name: row.name, link, expiresAt };
    });
  }

  // ───────────────────────────── People ─────────────────────────────

  /** One account: its studios and roles, sign-in methods and how it got in. No secrets. */
  async userDetail(userId: string) {
    return withPlatformAdmin(this.db, async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        include: {
          memberships: {
            include: { org: { select: { id: true, slug: true, name: true, deletedAt: true } } },
          },
          identities: { select: { provider: true, label: true, lastUsedAt: true } },
        },
      });
      if (!user) throw new AppError('not_found', 'User not found.');
      const [sessions, invite, connections] = await Promise.all([
        tx.session.count({
          where: { userId, revokedAt: null, expiresAt: { gt: this.clock() } },
        }),
        tx.accessInviteUse.findUnique({
          where: { userId },
          include: { invite: { select: { label: true, prefix: true } } },
        }),
        tx.connection.findMany({
          where: { createdById: userId },
          include: { org: { select: { slug: true, name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
      ]);
      return {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        status: user.status,
        emailVerified: user.emailVerifiedAt !== null,
        isAdmin: this.admins.has(user.email.toLowerCase()),
        createdAt: user.createdAt.toISOString(),
        activeSessions: sessions,
        joinedWith: invite ? `${invite.invite.label} (${invite.invite.prefix}…)` : null,
        signIn: user.identities.map((identity) => ({
          provider: String(identity.provider),
          label: identity.label,
          lastUsedAt: identity.lastUsedAt?.toISOString() ?? null,
        })),
        studios: user.memberships
          .filter((membership) => membership.org.deletedAt === null)
          .map((membership) => ({
            id: membership.org.id,
            slug: membership.org.slug,
            name: membership.org.name,
            role: String(membership.role),
          })),
        connections: connections.map((connection) => this.connectionRow(connection)),
      };
    });
  }

  // ───────────────────────────── Integrations ─────────────────────────────

  /** Roblox connections across every studio: counts by state, and the ones needing attention. */
  async integrationHealth() {
    return withPlatformAdmin(this.db, async (tx) => {
      const [byStatus, attention, recent] = await Promise.all([
        tx.connection.groupBy({ by: ['status', 'method'], _count: { _all: true } }),
        tx.connection.findMany({
          where: { status: { in: ['EXPIRED', 'ERROR', 'DEGRADED'] } },
          include: { org: { select: { slug: true, name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        tx.connection.findMany({
          where: { status: 'ACTIVE' },
          include: { org: { select: { slug: true, name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
      ]);
      return {
        counts: byStatus.map((row) => ({
          status: String(row.status),
          method: String(row.method),
          count: row._count._all,
        })),
        attention: attention.map((connection) => this.connectionRow(connection)),
        active: recent.map((connection) => this.connectionRow(connection)),
      };
    });
  }

  // ───────────────────────────── Audit log ─────────────────────────────

  /** The platform-wide audit trail, newest first. Metadata is limited to safe, short fields. */
  async auditLog(query: { action: string; before?: string | undefined }) {
    return withPlatformAdmin(this.db, async (tx) => {
      const rows = await tx.auditLog.findMany({
        where: {
          ...(query.action ? { action: { startsWith: query.action } } : {}),
          ...(query.before ? { createdAt: { lt: new Date(query.before) } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: AUDIT_PAGE,
        include: { org: { select: { slug: true } } },
      });
      const actorIds = [...new Set(rows.flatMap((row) => (row.actorUserId ? [row.actorUserId] : [])))];
      const actors = await tx.user.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, email: true },
      });
      const emailOf = new Map(actors.map((actor) => [actor.id, actor.email]));
      return rows.map((row) => ({
        id: row.id,
        at: row.createdAt.toISOString(),
        action: row.action,
        outcome: row.outcome,
        actorType: String(row.actorType),
        actor: row.actorUserId ? (emailOf.get(row.actorUserId) ?? 'Deleted account') : null,
        studio: row.org?.slug ?? null,
        targetType: row.targetType,
        targetId: row.targetId,
        details: safeMetadata(row.metadata),
      }));
    });
  }

  private connectionRow(connection: {
    id: string;
    orgId: string;
    method: unknown;
    status: unknown;
    label: string;
    isMock: boolean;
    robloxOwnerName: string | null;
    createdAt: Date;
    lastVerifiedAt: Date | null;
    lastError: string | null;
    org: { slug: string; name: string };
  }) {
    return {
      id: connection.id,
      studioId: connection.orgId,
      studio: connection.org.slug,
      studioName: connection.org.name,
      method: String(connection.method),
      status: String(connection.status),
      label: connection.label,
      isMock: connection.isMock,
      robloxAccount: connection.robloxOwnerName,
      createdAt: connection.createdAt.toISOString(),
      lastVerifiedAt: connection.lastVerifiedAt?.toISOString() ?? null,
      lastError: connection.lastError,
    };
  }
}

function safeMetadata(metadata: unknown): Record<string, string> {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata as Record<string, unknown>)) {
    if (!SAFE_METADATA_KEYS.has(key)) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = String(value).slice(0, 200);
    }
  }
  return out;
}
