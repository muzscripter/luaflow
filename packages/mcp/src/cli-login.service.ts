import { randomInt } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  STUDIO_CODE_ALPHABET,
  type CliIdentityDto,
  type CliLoginClaim,
  type CliLoginInfo,
  type CliLoginStarted,
  type StartCliLogin,
} from '@luaflow/contracts';
import { Prisma, type DatabaseClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { roleCan } from '@luaflow/policy';
import { generateToken, hashToken, uuidv7 } from '@luaflow/security';
import { AGENT_TOKEN_PREFIX, type AgentOrgs, type AgentPrincipal } from './agent-tokens.service.js';

export interface CliLoginOptions {
  /** Base URL of the website, for the link the CLI prints. */
  webBaseUrl: string;
  clock?: () => Date;
  pairingTtlSeconds?: number;
  tokenTtlDays?: number;
  /** Same cap as Settings › AI tools. */
  maxTokensPerMember?: number;
}

/** Every token a CLI sign-in creates starts with this label, so Settings can tell them apart. */
export const CLI_TOKEN_LABEL = 'shipLua CLI';
const POLL_INTERVAL_SECONDS = 3;
const EXPIRED_CODE = 'That code has expired or was already used. Run shiplua again for a new one.';

function newUserCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += STUDIO_CODE_ALPHABET[randomInt(STUDIO_CODE_ALPHABET.length)];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

function labelFor(deviceName: string | null): string {
  return (deviceName ? `${CLI_TOKEN_LABEL} · ${deviceName}` : CLI_TOKEN_LABEL).slice(0, 100);
}

/**
 * Signs the `shiplua` CLI in without copying a token: the CLI shows a code, the member approves it
 * on the website, and the CLI's next poll receives a personal shipLua token (hash stored only).
 * The token carries no more than the member's role, re-read on every call (AgentTokenService).
 */
export class CliLoginService {
  private readonly clock: () => Date;
  private readonly pairingTtlMs: number;
  private readonly tokenTtlMs: number;
  private readonly maxTokens: number;
  private readonly webBase: string;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly orgs: AgentOrgs,
    options: CliLoginOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.pairingTtlMs = (options.pairingTtlSeconds ?? 600) * 1000;
    this.tokenTtlMs = (options.tokenTtlDays ?? 90) * 86_400_000;
    this.maxTokens = options.maxTokensPerMember ?? 10;
    this.webBase = options.webBaseUrl.replace(/\/$/, '');
  }

  // ───────────── From the CLI (no session) ─────────────

  async start(input: StartCliLogin, request: RequestMeta): Promise<CliLoginStarted> {
    const now = this.clock();
    await this.db.cliPairing.deleteMany({
      where: { expiresAt: { lt: new Date(now.getTime() - 86_400_000) } },
    });
    const deviceCode = generateToken(32);
    for (let attempt = 0; attempt < 5; attempt++) {
      const userCode = newUserCode();
      try {
        await this.db.cliPairing.create({
          data: {
            id: uuidv7(),
            userCode,
            deviceCodeHash: hashToken(deviceCode),
            deviceName: input.deviceName || null,
            os: input.os ?? null,
            cliVersion: input.cliVersion ?? null,
            ipAddress: request.ipAddress ?? null,
            createdAt: now,
            expiresAt: new Date(now.getTime() + this.pairingTtlMs),
          },
        });
        return {
          deviceCode,
          userCode,
          verifyUrl: `${this.webBase}/app/cli?code=${userCode}`,
          expiresInSeconds: Math.round(this.pairingTtlMs / 1000),
          intervalSeconds: POLL_INTERVAL_SECONDS,
        };
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
          throw error;
        }
      }
    }
    throw new Error('Could not allocate a unique CLI code');
  }

  /** Polled by the CLI. Hands out the token once, the first time it sees the approval. */
  async claim(deviceCode: string, request?: RequestMeta): Promise<CliLoginClaim> {
    const now = this.clock();
    const pairing = await this.db.cliPairing.findUnique({
      where: { deviceCodeHash: hashToken(deviceCode) },
    });
    if (!pairing || pairing.status === 'CLAIMED' || pairing.expiresAt <= now) {
      return { status: 'expired' };
    }
    if (pairing.status === 'PENDING') return { status: 'pending' };
    if (pairing.status === 'DENIED') return { status: 'denied' };
    const { orgId, approvedById } = pairing;
    if (!orgId || !approvedById) return { status: 'expired' };
    let ctx: MembershipContext;
    try {
      ctx = await this.orgs.getMembershipContext(orgId, approvedById);
    } catch {
      return { status: 'expired' };
    }
    const token = `${AGENT_TOKEN_PREFIX}${generateToken(32)}`;
    const tokenId = uuidv7();
    const label = labelFor(pairing.deviceName);
    const scope = roleCan(ctx.membership.role, 'task.write') ? 'DRAFT' : 'READ';
    const claimed = await this.db.$transaction(async (tx) => {
      const { count } = await tx.cliPairing.updateMany({
        where: { id: pairing.id, status: 'APPROVED' },
        data: { status: 'CLAIMED' },
      });
      if (count !== 1) return false;
      // Signing in again on the same computer replaces its old token instead of piling up.
      const replaced = await tx.agentToken.findMany({
        where: { orgId, userId: approvedById, label, revokedAt: null },
        select: { id: true },
      });
      if (replaced.length > 0) {
        await tx.agentToken.updateMany({
          where: { id: { in: replaced.map((row) => row.id) } },
          data: { revokedAt: now },
        });
      }
      await tx.agentToken.create({
        data: {
          id: tokenId,
          orgId,
          userId: approvedById,
          tokenHash: hashToken(token),
          label,
          scope,
          expiresAt: new Date(now.getTime() + this.tokenTtlMs),
        },
      });
      const actor = { type: 'USER' as const, userId: approvedById };
      for (const row of replaced) {
        await this.audit.record(
          {
            orgId,
            actor,
            action: 'agent_token.revoked',
            targetType: 'agent_token',
            targetId: row.id,
            metadata: { via: 'cli_login' },
            ...(request ? { request } : {}),
          },
          tx,
        );
      }
      await this.audit.record(
        {
          orgId,
          actor,
          action: 'agent_token.created',
          targetType: 'agent_token',
          targetId: tokenId,
          metadata: { scope, via: 'cli_login' },
          ...(request ? { request } : {}),
        },
        tx,
      );
      return true;
    });
    if (!claimed) return { status: 'expired' };
    return {
      status: 'approved',
      token,
      identity: {
        org: { id: ctx.org.id, name: ctx.org.name, slug: ctx.org.slug },
        user: { displayName: await this.displayName(approvedById) },
        label,
      },
    };
  }

  /** `shiplua whoami`. */
  async identity(principal: AgentPrincipal): Promise<CliIdentityDto> {
    const { ctx } = principal;
    return {
      org: { id: ctx.org.id, name: ctx.org.name, slug: ctx.org.slug },
      user: { displayName: await this.displayName(ctx.membership.userId) },
      label: principal.label,
    };
  }

  private async displayName(userId: string): Promise<string> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { displayName: true },
    });
    return user?.displayName ?? '';
  }

  // ───────────── From the website (session) ─────────────

  async get(ctx: MembershipContext, userCode: string): Promise<CliLoginInfo> {
    await this.orgs.assertAllowed(ctx, 'task.read');
    const pairing = await this.db.cliPairing.findUnique({ where: { userCode } });
    if (!pairing || pairing.status !== 'PENDING' || pairing.expiresAt <= this.clock()) {
      throw new AppError('not_found', EXPIRED_CODE);
    }
    return {
      userCode: pairing.userCode,
      deviceName: pairing.deviceName,
      os: pairing.os,
      cliVersion: pairing.cliVersion,
      createdAt: pairing.createdAt.toISOString(),
      expiresAt: pairing.expiresAt.toISOString(),
    };
  }

  async approve(ctx: MembershipContext, userCode: string, request: RequestMeta): Promise<void> {
    await this.orgs.assertAllowed(ctx, 'task.read', {}, request);
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const now = this.clock();
    const pairing = await this.db.cliPairing.findUnique({ where: { userCode } });
    if (!pairing || pairing.status !== 'PENDING' || pairing.expiresAt <= now) {
      throw new AppError('not_found', EXPIRED_CODE);
    }
    // The same computer's old token is replaced on claim, so it doesn't count here.
    const live = await this.db.agentToken.count({
      where: {
        orgId,
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
        label: { not: labelFor(pairing.deviceName) },
      },
    });
    if (live >= this.maxTokens) {
      throw new AppError(
        'plan_limit_reached',
        `You already have ${this.maxTokens} AI tool tokens here. Revoke one in Settings › AI tools first.`,
      );
    }
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.cliPairing.updateMany({
        where: { id: pairing.id, status: 'PENDING', expiresAt: { gt: now } },
        data: { status: 'APPROVED', orgId, approvedById: userId, approvedAt: now },
      });
      if (count !== 1) throw new AppError('not_found', EXPIRED_CODE);
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId },
          action: 'cli.login_approved',
          metadata: { userCode, deviceName: pairing.deviceName },
          request,
        },
        tx,
      );
    });
  }

  async deny(ctx: MembershipContext, userCode: string, request: RequestMeta): Promise<void> {
    await this.orgs.assertAllowed(ctx, 'task.read', {}, request);
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.cliPairing.updateMany({
        where: { userCode, status: 'PENDING', expiresAt: { gt: this.clock() } },
        data: { status: 'DENIED' },
      });
      if (count !== 1) throw new AppError('not_found', EXPIRED_CODE);
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'cli.login_denied',
          metadata: { userCode },
          request,
        },
        tx,
      );
    });
  }
}
