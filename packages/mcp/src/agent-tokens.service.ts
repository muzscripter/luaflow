import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  CLI_TOKEN_LABEL,
  type AgentTokenCreatedDto,
  type AgentTokenDto,
  type AgentTokenListDto,
  type CreateAgentTokenRequest,
} from '@luaflow/contracts';
import type { AgentToken, DatabaseClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { roleCan, type Action, type AuthorizationRequest } from '@luaflow/policy';
import { generateToken, hashToken, uuidv7 } from '@luaflow/security';

/** The parts of OrgsService this service needs. */
export interface AgentOrgs {
  getMembershipContext(orgId: string, userId: string): Promise<MembershipContext>;
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

export interface AgentTokenOptions {
  /** Public URL of the MCP endpoint, shown with the token so the tool can be configured. */
  mcpUrl: string;
  clock?: () => Date;
  tokenTtlDays?: number;
  /** Live tokens one person may hold in one studio. */
  maxTokensPerMember?: number;
}

/** An MCP request whose token checked out, with its owner's current role. */
export interface AgentPrincipal {
  tokenId: string;
  label: string;
  scope: AgentToken['scope'];
  ctx: MembershipContext;
}

export const AGENT_TOKEN_PREFIX = 'shiplua_';
// Short enough that "Test connection" on the settings page sees a new call within a minute.
const LAST_USED_WRITE_INTERVAL_MS = 60_000;
/** How long revoked and expired tokens stay on the settings page. */
const RECENTLY_ENDED_MS = 14 * 86_400_000;
const INVALID =
  'This shipLua token is not valid. Create a new one in shipLua under Settings, AI tools.';

/**
 * Personal tokens for Claude Code, Codex and Cursor. A token is tied to one person in one studio and
 * never carries more than that person's role, read again on every request: change the role or remove
 * the member and the token follows. Only the hash is stored.
 */
export class AgentTokenService {
  private readonly clock: () => Date;
  private readonly tokenTtlMs: number;
  private readonly maxTokens: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly orgs: AgentOrgs,
    private readonly options: AgentTokenOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.tokenTtlMs = (options.tokenTtlDays ?? 90) * 86_400_000;
    this.maxTokens = options.maxTokensPerMember ?? 10;
  }

  get mcpUrl(): string {
    return this.options.mcpUrl;
  }

  async create(
    ctx: MembershipContext,
    input: CreateAgentTokenRequest,
    request: RequestMeta,
  ): Promise<AgentTokenCreatedDto> {
    await this.orgs.assertAllowed(ctx, 'task.read', {}, request);
    if (input.scope === 'DRAFT') {
      // A token can't be handed a power its owner doesn't have.
      await this.orgs.assertAllowed(ctx, 'task.write', {}, request);
    }
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const now = this.clock();
    const live = await this.db.agentToken.count({
      where: { orgId, userId, revokedAt: null, expiresAt: { gt: now } },
    });
    if (live >= this.maxTokens) {
      throw new AppError(
        'plan_limit_reached',
        `You already have ${this.maxTokens} AI tool tokens here. Revoke one you no longer use.`,
      );
    }
    const secret = `${AGENT_TOKEN_PREFIX}${generateToken(32)}`;
    const row = await this.db.agentToken.create({
      data: {
        id: uuidv7(),
        orgId,
        userId,
        tokenHash: hashToken(secret),
        label: input.label,
        scope: input.scope,
        expiresAt: new Date(now.getTime() + this.tokenTtlMs),
      },
    });
    await this.audit.record({
      orgId,
      actor: { type: 'USER', userId },
      action: 'agent_token.created',
      targetType: 'agent_token',
      targetId: row.id,
      metadata: { scope: row.scope },
      request,
    });
    return { token: toDto(row, now), secret, mcpUrl: this.options.mcpUrl };
  }

  /**
   * Your own tokens in this studio. Nobody else's are listed, admins included. Tokens revoked or
   * expired in the last two weeks are listed too, so a client still sending one can be pointed out.
   */
  async list(ctx: MembershipContext): Promise<AgentTokenListDto> {
    await this.orgs.assertAllowed(ctx, 'task.read');
    const now = this.clock();
    const since = new Date(now.getTime() - RECENTLY_ENDED_MS);
    const rows = await this.db.agentToken.findMany({
      where: {
        orgId: ctx.org.id,
        userId: ctx.membership.userId,
        OR: [{ revokedAt: null, expiresAt: { gt: since } }, { revokedAt: { gt: since } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { items: rows.map((row) => toDto(row, now)), mcpUrl: this.options.mcpUrl };
  }

  async revoke(ctx: MembershipContext, tokenId: string, request: RequestMeta): Promise<void> {
    const revoked = await this.db.$transaction(async (tx) => {
      const { count } = await tx.agentToken.updateMany({
        where: { id: tokenId, orgId: ctx.org.id, userId: ctx.membership.userId, revokedAt: null },
        data: { revokedAt: this.clock() },
      });
      if (count !== 1) return false;
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'agent_token.revoked',
          targetType: 'agent_token',
          targetId: tokenId,
          request,
        },
        tx,
      );
      return true;
    });
    if (!revoked) {
      throw new AppError('not_found', 'That token was not found.');
    }
  }

  /**
   * "Sign out everywhere else" on the website: every live `shiplua` sign-in of this person, in
   * every studio. Only tokens the CLI created; tokens made for an AI tool by hand stay.
   */
  async revokeCliTokens(userId: string, request: RequestMeta): Promise<number> {
    return this.db.$transaction(async (tx) => {
      const now = this.clock();
      const rows = await tx.agentToken.findMany({
        where: {
          userId,
          revokedAt: null,
          expiresAt: { gt: now },
          OR: [{ label: CLI_TOKEN_LABEL }, { label: { startsWith: `${CLI_TOKEN_LABEL} · ` } }],
        },
        select: { id: true, orgId: true },
      });
      if (rows.length === 0) return 0;
      await tx.agentToken.updateMany({
        where: { id: { in: rows.map((row) => row.id) }, userId, revokedAt: null },
        data: { revokedAt: now },
      });
      for (const row of rows) {
        await this.audit.record(
          {
            orgId: row.orgId,
            actor: { type: 'USER', userId },
            action: 'agent_token.revoked',
            targetType: 'agent_token',
            targetId: row.id,
            metadata: { via: 'sign_out_others' },
            request,
          },
          tx,
        );
      }
      return rows.length;
    });
  }

  /** Resolves `Authorization: Bearer shiplua_...`. Throws `unauthenticated` for anything wrong. */
  async authenticate(token: string | undefined): Promise<AgentPrincipal> {
    if (!token?.startsWith(AGENT_TOKEN_PREFIX) || token.length > 120) {
      throw new AppError('unauthenticated', INVALID);
    }
    const now = this.clock();
    const row = await this.db.agentToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: { deletedAt: true, status: true } } },
    });
    if (!row) {
      throw new AppError('unauthenticated', INVALID);
    }
    if (row.revokedAt !== null || row.expiresAt <= now) {
      // A client is still sending a dead token. Note it (at most every few minutes) so the
      // settings page can say which tool to remove it from.
      if (
        !row.lastRejectedAt ||
        now.getTime() - row.lastRejectedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS
      ) {
        await this.db.agentToken.update({ where: { id: row.id }, data: { lastRejectedAt: now } });
      }
      throw new AppError('unauthenticated', INVALID);
    }
    if (row.user.deletedAt !== null || row.user.status !== 'ACTIVE') {
      throw new AppError('unauthenticated', INVALID);
    }
    let ctx: MembershipContext;
    try {
      ctx = await this.orgs.getMembershipContext(row.orgId, row.userId);
    } catch {
      // Removed from the studio: the token dies with the membership.
      throw new AppError('unauthenticated', INVALID);
    }
    if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS) {
      await this.db.agentToken.update({ where: { id: row.id }, data: { lastUsedAt: now } });
    }
    return { tokenId: row.id, label: row.label, scope: row.scope, ctx };
  }

  /** Whether this principal may propose drafts right now: the token's scope and the owner's role. */
  static canDraft(principal: AgentPrincipal): boolean {
    return principal.scope === 'DRAFT' && roleCan(principal.ctx.membership.role, 'task.write');
  }
}

function toDto(row: AgentToken, now: Date): AgentTokenDto {
  return {
    id: row.id,
    label: row.label,
    scope: row.scope,
    status: row.revokedAt ? 'REVOKED' : row.expiresAt <= now ? 'EXPIRED' : 'ACTIVE',
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
    lastRejectedAt: row.lastRejectedAt?.toISOString() ?? null,
  };
}
