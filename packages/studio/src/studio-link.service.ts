import { randomInt } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  RELEASES,
  STUDIO_CODE_ALPHABET,
  type ApproveStudioPairing,
  type StartStudioPairing,
  type StudioLinkDto,
  type NearbyStudioPairingDto,
  type StudioPairingClaim,
  type StudioPairingInfo,
  type StudioPairingStarted,
  type StudioPreferencesDto,
  type StudioTokenDto,
} from '@luaflow/contracts';
import { Prisma, withTenant, type DatabaseClient, type StudioToken } from '@luaflow/db';
import { canSeeGame, gameWhere, type MembershipContext } from '@luaflow/orgs';
import { roleCan, type Action, type AuthorizationRequest } from '@luaflow/policy';
import { generateToken, hashToken, uuidv7 } from '@luaflow/security';

import { isUnreliableClientAddress } from './client-address.js';

/** The parts of OrgsService this service needs. */
export interface StudioOrgs {
  getMembershipContext(orgId: string, userId: string): Promise<MembershipContext>;
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

/** Lets the approve page offer the open game: who has it, what Roblox calls it, and adding it. */
export interface StudioExperiences {
  projectForUniverse(
    orgId: string,
    universeId: string,
  ): Promise<{ id: string; name: string } | null>;
  game(universeId: string): Promise<{ name: string; iconUrl: string | null } | null>;
  /** Creates the experience as the member (checks project.create). */
  create(
    ctx: MembershipContext,
    input: { name: string; universeId: string },
    request: RequestMeta,
  ): Promise<{ id: string }>;
}

export interface StudioLinkOptions {
  /** Offers the open game on the approve page. Without it the page only lists experiences. */
  experiences?: StudioExperiences;
  /** Base URL of the website, used to build the link shown in Studio. */
  webBaseUrl: string;
  clock?: () => Date;
  pairingTtlSeconds?: number;
  tokenTtlDays?: number;
  /**
   * Match private and loopback addresses for "Is this you?". Only for local development: behind a
   * misconfigured proxy every request shares one private address, and the prompt would reach
   * everyone.
   */
  matchPrivateAddresses?: boolean;
}

/** A plugin request whose token checked out, with the member's current role. */
export interface StudioPrincipal {
  tokenId: string;
  /** The connection's name, usually the place name. */
  label: string;
  ctx: MembershipContext;
  project: { id: string; name: string };
  displayName: string;
}

export const STUDIO_TOKEN_PREFIX = 'lfs_';
/** Header the plugin sends with its own version; anything else is ignored. */
export const PLUGIN_VERSION_HEADER = 'x-shiplua-plugin';
const PLUGIN_VERSION_PATTERN = /^\d{1,4}(\.\d{1,4}){1,3}$/;
const POLL_INTERVAL_SECONDS = 3;
const LAST_USED_WRITE_INTERVAL_MS = 5 * 60_000;
/** How recent a sign-in must be to be offered as "Is this you?". */
const NEARBY_WINDOW_MS = 10 * 60_000;
const EXPIRED_CODE = 'That code has expired or was already used. Start again from Studio.';
const SIGNED_OUT = 'This Studio is signed out. Connect it again from the shipLua plugin.';

function newUserCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += STUDIO_CODE_ALPHABET[randomInt(STUDIO_CODE_ALPHABET.length)];
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export class StudioLinkService {
  private readonly clock: () => Date;
  private readonly pairingTtlMs: number;
  private readonly tokenTtlMs: number;
  private readonly webBase: string;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly orgs: StudioOrgs,
    private readonly options: StudioLinkOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.pairingTtlMs = (options.pairingTtlSeconds ?? 600) * 1000;
    this.tokenTtlMs = (options.tokenTtlDays ?? 90) * 86_400_000;
    this.webBase = options.webBaseUrl.replace(/\/$/, '');
  }

  // ───────────── From Studio (no session) ─────────────

  async startPairing(
    input: StartStudioPairing,
    request: RequestMeta,
  ): Promise<StudioPairingStarted> {
    const now = this.clock();
    // Old pairings are useless after expiry; keep the table small.
    await this.db.studioPairing.deleteMany({
      where: { expiresAt: { lt: new Date(now.getTime() - 86_400_000) } },
    });
    const deviceCode = generateToken(32);
    for (let attempt = 0; attempt < 5; attempt++) {
      const userCode = newUserCode();
      try {
        await this.db.studioPairing.create({
          data: {
            id: uuidv7(),
            userCode,
            deviceCodeHash: hashToken(deviceCode),
            placeName: input.placeName || null,
            placeId: input.placeId ? BigInt(input.placeId) : null,
            universeId: input.universeId ? BigInt(input.universeId) : null,
            ipAddress: request.ipAddress ?? null,
            createdAt: now,
            expiresAt: new Date(now.getTime() + this.pairingTtlMs),
          },
        });
        const base = this.webBase;
        return {
          deviceCode,
          userCode,
          verifyUrl: `${base}/app/studio?code=${userCode}`,
          expiresInSeconds: Math.round(this.pairingTtlMs / 1000),
          intervalSeconds: POLL_INTERVAL_SECONDS,
        };
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
          throw error;
        }
      }
    }
    throw new Error('Could not allocate a unique Studio code');
  }

  /** Polled by the plugin. Hands out the token once, the first time it sees the approval. */
  async claimPairing(deviceCode: string): Promise<StudioPairingClaim> {
    const now = this.clock();
    const pairing = await this.db.studioPairing.findUnique({
      where: { deviceCodeHash: hashToken(deviceCode) },
    });
    if (!pairing || pairing.status === 'CLAIMED' || pairing.expiresAt <= now) {
      return { status: 'expired' };
    }
    if (pairing.status === 'PENDING') {
      return { status: 'pending' };
    }
    if (pairing.status === 'DENIED') {
      return { status: 'denied' };
    }
    const { orgId, projectId, approvedById } = pairing;
    if (!orgId || !projectId || !approvedById) {
      return { status: 'expired' };
    }
    const token = `${STUDIO_TOKEN_PREFIX}${generateToken(32)}`;
    const tokenId = uuidv7();
    const claimed = await this.db.$transaction(async (tx) => {
      const { count } = await tx.studioPairing.updateMany({
        where: { id: pairing.id, status: 'APPROVED' },
        data: { status: 'CLAIMED' },
      });
      if (count !== 1) {
        return false;
      }
      await tx.studioToken.create({
        data: {
          id: tokenId,
          orgId,
          projectId,
          userId: approvedById,
          tokenHash: hashToken(token),
          label: pairing.placeName ?? 'Roblox Studio',
          placeId: pairing.placeId,
          expiresAt: new Date(now.getTime() + this.tokenTtlMs),
        },
      });
      return true;
    });
    if (!claimed) {
      return { status: 'expired' };
    }
    const principal = await this.authenticate(token);
    return { status: 'approved', token, link: this.link(principal) };
  }

  /** Resolves `Authorization: Bearer lfs_...`. Throws `unauthenticated` for anything wrong. */
  async authenticate(
    token: string | undefined,
    reportedVersion?: string,
  ): Promise<StudioPrincipal> {
    if (!token?.startsWith(STUDIO_TOKEN_PREFIX) || token.length > 100) {
      throw new AppError('unauthenticated', SIGNED_OUT);
    }
    const now = this.clock();
    const row = await this.db.studioToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (
      !row ||
      row.revokedAt !== null ||
      row.expiresAt <= now ||
      row.user.deletedAt !== null ||
      row.user.status !== 'ACTIVE'
    ) {
      throw new AppError('unauthenticated', SIGNED_OUT);
    }
    let ctx: MembershipContext;
    try {
      ctx = await this.orgs.getMembershipContext(row.orgId, row.userId);
    } catch {
      // Removed from the workspace: the token dies with the membership.
      throw new AppError('unauthenticated', SIGNED_OUT);
    }
    const project = await withTenant(this.db, row.orgId, (tx) =>
      tx.project.findFirst({
        where: { id: row.projectId, orgId: row.orgId, deletedAt: null },
        select: { id: true, name: true },
      }),
    );
    // Taken off the game's team: the Studio is signed out of it like a removed member.
    if (!project || !canSeeGame(ctx, project.id)) {
      throw new AppError('unauthenticated', SIGNED_OUT);
    }
    const version = PLUGIN_VERSION_PATTERN.test(reportedVersion ?? '')
      ? reportedVersion
      : undefined;
    const versionChanged = version !== undefined && version !== row.pluginVersion;
    if (
      versionChanged ||
      !row.lastUsedAt ||
      now.getTime() - row.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS
    ) {
      await this.db.studioToken.update({
        where: { id: row.id },
        data: { lastUsedAt: now, ...(versionChanged ? { pluginVersion: version } : {}) },
      });
    }
    return {
      tokenId: row.id,
      label: row.label,
      ctx,
      project,
      displayName: row.user.displayName,
    };
  }

  link(principal: StudioPrincipal): StudioLinkDto {
    const { role } = principal.ctx.membership;
    return {
      org: { id: principal.ctx.org.id, name: principal.ctx.org.name },
      project: principal.project,
      user: { displayName: principal.displayName },
      role,
      canAudit: roleCan(role, 'audit.run'),
      canAsk: roleCan(role, 'assistant.run'),
      canReview: roleCan(role, 'audit.ai_review'),
      dashboardUrl: `${this.webBase}/app/${principal.ctx.org.slug}/experiences/${principal.project.id}`,
    };
  }

  /** Where a member adds experiences Studio noticed. */
  experiencesUrl(principal: StudioPrincipal): string {
    return `${this.webBase}/app/${principal.ctx.org.slug}/experiences`;
  }

  /**
   * Moves the plugin to another experience in the same studio when the member opens one of its
   * places and has auto-switch on. Returns false when it stays where it is.
   */
  async followPlace(
    principal: StudioPrincipal,
    project: { id: string; name: string },
    request: RequestMeta,
  ): Promise<boolean> {
    const { ctx } = principal;
    if (!roleCan(ctx.membership.role, 'studio.connect') || !canSeeGame(ctx, project.id)) {
      return false;
    }
    const { autoSwitch } = await this.getPreferences(ctx);
    if (!autoSwitch) return false;
    const orgId = ctx.org.id;
    const target = await withTenant(this.db, orgId, (tx) =>
      tx.project.findFirst({
        where: { id: project.id, orgId, deletedAt: null, status: 'ACTIVE' },
        select: { id: true },
      }),
    );
    if (!target) return false;
    await this.db.studioToken.update({
      where: { id: principal.tokenId },
      data: { projectId: target.id },
    });
    await this.audit.record({
      orgId,
      actor: { type: 'USER', userId: ctx.membership.userId },
      action: 'studio.switched',
      targetType: 'project',
      targetId: target.id,
      metadata: { from: principal.project.id, tokenId: principal.tokenId },
      request,
    });
    return true;
  }

  /** The plugin's own sign-out. */
  async signOut(principal: StudioPrincipal, request: RequestMeta): Promise<void> {
    await this.revoke(principal.ctx, principal.tokenId, 'studio', request);
  }

  // ───────────── From the website (session) ─────────────

  async getPairing(ctx: MembershipContext, userCode: string): Promise<StudioPairingInfo> {
    await this.orgs.assertAllowed(ctx, 'studio.connect');
    const pairing = await this.db.studioPairing.findUnique({ where: { userCode } });
    if (!pairing || pairing.status !== 'PENDING' || pairing.expiresAt <= this.clock()) {
      throw new AppError('not_found', EXPIRED_CODE);
    }
    const universeId = pairing.universeId?.toString() ?? null;
    const experiences = this.options.experiences;
    const [match, game] =
      universeId && experiences
        ? await Promise.all([
            experiences.projectForUniverse(ctx.org.id, universeId),
            experiences.game(universeId).catch(() => null),
          ])
        : [null, null];
    return {
      userCode: pairing.userCode,
      placeName: pairing.placeName,
      placeId: pairing.placeId?.toString() ?? null,
      universeId,
      game,
      match: match && canSeeGame(ctx, match.id) ? match : null,
      expiresAt: pairing.expiresAt.toISOString(),
    };
  }

  /**
   * Sign-ins started from this browser's public address in the last ten minutes, newest first, so
   * the website can ask "Is this you?" instead of making the member type the code. It only saves
   * typing: approving still needs the member to confirm the code Studio shows.
   */
  async nearbyPairings(
    ctx: MembershipContext,
    request: RequestMeta,
  ): Promise<NearbyStudioPairingDto[]> {
    if (!roleCan(ctx.membership.role, 'studio.connect')) return [];
    const ip = request.ipAddress;
    if (!ip || (!this.options.matchPrivateAddresses && isUnreliableClientAddress(ip))) return [];
    const now = this.clock();
    const rows = await this.db.studioPairing.findMany({
      where: {
        status: 'PENDING',
        ipAddress: ip,
        expiresAt: { gt: now },
        createdAt: { gt: new Date(now.getTime() - NEARBY_WINDOW_MS) },
      },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: { userCode: true, placeName: true, createdAt: true, expiresAt: true },
    });
    return rows.map((row) => ({
      userCode: row.userCode,
      placeName: row.placeName,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    }));
  }

  async approvePairing(
    ctx: MembershipContext,
    input: ApproveStudioPairing,
    request: RequestMeta,
  ): Promise<void> {
    await this.orgs.assertAllowed(ctx, 'studio.connect', {}, request);
    const orgId = ctx.org.id;
    const projectId = input.addExperience
      ? await this.addOpenGame(ctx, input.userCode, request)
      : input.projectId;
    const project = await withTenant(this.db, orgId, (tx) =>
      tx.project.findFirst({
        where: { id: projectId, orgId, deletedAt: null, status: 'ACTIVE' },
        select: { id: true },
      }),
    );
    if (!project) {
      throw new AppError('not_found', 'Experience not found.');
    }
    const now = this.clock();
    const { count } = await this.db.studioPairing.updateMany({
      where: { userCode: input.userCode, status: 'PENDING', expiresAt: { gt: now } },
      data: {
        status: 'APPROVED',
        orgId,
        projectId: project.id,
        approvedById: ctx.membership.userId,
        approvedAt: now,
      },
    });
    if (count !== 1) {
      throw new AppError('not_found', EXPIRED_CODE);
    }
    await this.audit.record({
      orgId,
      actor: { type: 'USER', userId: ctx.membership.userId },
      action: 'studio.pairing_approved',
      targetType: 'project',
      targetId: project.id,
      metadata: { userCode: input.userCode },
      request,
    });
  }

  /** Adds the game open in Studio as an experience (or finds it) and returns its id. */
  private async addOpenGame(
    ctx: MembershipContext,
    userCode: string,
    request: RequestMeta,
  ): Promise<string> {
    const experiences = this.options.experiences;
    const pairing = await this.db.studioPairing.findUnique({ where: { userCode } });
    if (!pairing || pairing.status !== 'PENDING' || pairing.expiresAt <= this.clock()) {
      throw new AppError('not_found', EXPIRED_CODE);
    }
    if (!experiences || !pairing.universeId) {
      throw new AppError(
        'conflict',
        'This place is not published yet. Publish it once in Studio, or choose an experience.',
      );
    }
    const universeId = pairing.universeId.toString();
    const existing = await experiences.projectForUniverse(ctx.org.id, universeId);
    if (existing) return existing.id;
    const game = await experiences.game(universeId).catch(() => null);
    const name = (game?.name ?? pairing.placeName ?? 'Untitled experience').slice(0, 100);
    const created = await experiences.create(ctx, { name, universeId }, request);
    return created.id;
  }

  async denyPairing(ctx: MembershipContext, userCode: string, request: RequestMeta): Promise<void> {
    await this.orgs.assertAllowed(ctx, 'studio.connect', {}, request);
    const { count } = await this.db.studioPairing.updateMany({
      where: { userCode, status: 'PENDING', expiresAt: { gt: this.clock() } },
      data: { status: 'DENIED' },
    });
    if (count !== 1) {
      throw new AppError('not_found', EXPIRED_CODE);
    }
    await this.audit.record({
      orgId: ctx.org.id,
      actor: { type: 'USER', userId: ctx.membership.userId },
      action: 'studio.pairing_denied',
      metadata: { userCode },
      request,
    });
  }

  async getPreferences(ctx: MembershipContext): Promise<StudioPreferencesDto> {
    const orgId = ctx.org.id;
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.studioPreference.findUnique({
        where: { orgId_userId: { orgId, userId: ctx.membership.userId } },
      }),
    );
    return { autoSwitch: row?.autoSwitch ?? true };
  }

  async setPreferences(
    ctx: MembershipContext,
    input: StudioPreferencesDto,
  ): Promise<StudioPreferencesDto> {
    await this.orgs.assertAllowed(ctx, 'studio.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.studioPreference.upsert({
        where: { orgId_userId: { orgId, userId } },
        create: { orgId, userId, autoSwitch: input.autoSwitch },
        update: { autoSwitch: input.autoSwitch },
      }),
    );
    return { autoSwitch: row.autoSwitch };
  }

  async listTokens(
    ctx: MembershipContext,
    options: { mine?: boolean } = {},
  ): Promise<StudioTokenDto[]> {
    await this.orgs.assertAllowed(ctx, 'studio.read');
    const orgId = ctx.org.id;
    const rows = await this.db.studioToken.findMany({
      where: {
        orgId,
        revokedAt: null,
        expiresAt: { gt: this.clock() },
        ...(options.mine ? { userId: ctx.membership.userId } : {}),
        ...gameWhere(ctx),
      },
      include: { user: { select: { id: true, displayName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const projects = await withTenant(this.db, orgId, (tx) =>
      tx.project.findMany({
        where: { orgId, id: { in: [...new Set(rows.map((r) => r.projectId))] } },
        select: { id: true, name: true },
      }),
    );
    const names = new Map(projects.map((p) => [p.id, p.name]));
    return rows.map((row) =>
      this.toDto(row, names.get(row.projectId) ?? 'Deleted experience', ctx),
    );
  }

  async revokeToken(ctx: MembershipContext, tokenId: string, request: RequestMeta): Promise<void> {
    await this.revoke(ctx, tokenId, 'website', request);
  }

  private async revoke(
    ctx: MembershipContext,
    tokenId: string,
    from: 'studio' | 'website',
    request: RequestMeta,
  ): Promise<void> {
    const orgId = ctx.org.id;
    const row = await this.db.studioToken.findFirst({
      where: { id: tokenId, orgId, revokedAt: null },
    });
    if (!row) {
      throw new AppError('not_found', 'That Studio connection was not found.');
    }
    if (row.userId !== ctx.membership.userId) {
      await this.orgs.assertAllowed(ctx, 'studio.manage', {}, request);
    }
    const revoked = await this.db.$transaction(async (tx) => {
      const { count } = await tx.studioToken.updateMany({
        where: { id: row.id, orgId, revokedAt: null },
        data: { revokedAt: this.clock() },
      });
      if (count !== 1) return false;
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'studio.token_revoked',
          targetType: 'studio_token',
          targetId: row.id,
          metadata: { from, ownToken: row.userId === ctx.membership.userId },
          request,
        },
        tx,
      );
      return true;
    });
    if (!revoked) {
      throw new AppError('not_found', 'That Studio connection was not found.');
    }
  }

  private toDto(
    row: StudioToken & { user: { id: string; displayName: string } },
    projectName: string,
    ctx: MembershipContext,
  ): StudioTokenDto {
    return {
      id: row.id,
      label: row.label,
      project: { id: row.projectId, name: projectName },
      user: row.user,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt.toISOString(),
      isMine: row.userId === ctx.membership.userId,
      pluginVersion: row.pluginVersion,
      latestPluginVersion: RELEASES.studioPlugin,
    };
  }
}
