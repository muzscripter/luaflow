import { createHash } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type AddApiKeyRequest,
  type CapabilityStatusDto,
  type CheckApiKeyResponse,
  type ConnectionDto,
  type ConnectionOptionsDto,
  type StartOAuthRequest,
} from '@luaflow/contracts';
import {
  withErasureScope,
  withTenant,
  type CapabilityStatus,
  type Connection,
  type ConnectionScope,
  type DatabaseClient,
  type TransactionClient,
} from '@luaflow/db';
import { canSeeGame, type MembershipContext } from '@luaflow/orgs';
import type { Action, AuthorizationRequest } from '@luaflow/policy';
import {
  generateToken,
  hashToken,
  openSealedEnvelope,
  sealEnvelope,
  timingSafeEqualBuffers,
  uuidv7,
  type EnvelopeEncryptor,
} from '@luaflow/security';
import { AccessCredential } from './access-credential.js';
import { evaluateCapabilities, OAUTH_SCOPES, parseScopeString } from './capabilities.js';
import {
  RobloxApiError,
  type ApiKeyInfo,
  type GrantedScope,
  type RobloxPort,
} from './roblox-port.js';
import { summarizeApiKey } from './api-key-check.js';
import { destroySecrets, readSecret, storeSecret } from './secrets.js';

export interface ConnectionsAuthorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
  getMembershipContext(orgId: string, userId: string): Promise<MembershipContext>;
}

/** Queues capability discovery; implemented with the job system by the host app. */
export interface DiscoveryScheduler {
  scheduleDiscovery(
    orgId: string,
    connectionId: string,
    requestedById: string | null,
  ): Promise<void>;
}

export interface ConnectionsServiceOptions {
  /** Null when Roblox OAuth is not configured on this server. */
  roblox: RobloxPort | null;
  /** Null without a key service: no secret can be stored, so connecting is unavailable. */
  encryptor: EnvelopeEncryptor | null;
  scheduler: DiscoveryScheduler;
  oauthFlowTtlMs?: number;
  clock?: () => Date;
  /** Warnings and counts without tokens or secrets. */
  logger?: {
    warn(fields: Record<string, unknown>, message: string): void;
    info?(fields: Record<string, unknown>, message: string): void;
  };
}

/** Why a Roblox connection did not complete; shown on the page the flow started from. */
export type OAuthErrorCode = 'state_expired' | 'denied' | 'exchange_failed' | 'no_universes';

export interface OAuthCallbackResult {
  /** Relative app path to send the browser to. */
  redirectTo: string;
  /** Set when the flow failed or picked no games, for the controller's log. Never a token. */
  error?: { code: OAuthErrorCode; flowId: string | null };
}

const NOT_FOUND = 'Connection not found.';
/** Scope-row name for a universe picked on Roblox's OAuth consent screen. */
const GRANTED_UNIVERSE_SCOPE = 'oauth:granted-universe';
/** Roblox names fetched per connect; more picked games are added as "Experience". */
const MAX_NEW_GAMES = 25;
/** Same default as ProjectsService's maxProjectsPerOrg. */
const MAX_PROJECTS = 50;
/** Marker row: Roblox said the grant covers every experience the account can reach. */
export const GRANTED_ALL_SCOPE = 'oauth:granted-universe:all';

/** What Roblox said was picked: a list, "all", or nothing usable (the stored rows are kept). */
type Granted =
  { kind: 'list'; ids: string[] } | { kind: 'all' } | { kind: 'unknown'; code: string };
const REFRESH_MARGIN_MS = 60_000;
const ACCESS_LOCK_TIMEOUT_MS = 45_000;

type ConnectionWithRelations = Connection & {
  scopes: ConnectionScope[];
  projectLinks: { projectId: string }[];
};

function verifierChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

function toDto(connection: ConnectionWithRelations): ConnectionDto {
  return {
    id: connection.id,
    method: connection.method,
    status: connection.status,
    label: connection.label,
    isMock: connection.isMock,
    robloxOwner:
      connection.robloxOwnerUserId === null
        ? null
        : { userId: connection.robloxOwnerUserId.toString(), name: connection.robloxOwnerName },
    scopes: connection.scopes.map((scope) => ({
      scope: scope.scope,
      universeId: scope.robloxUniverseId?.toString() ?? null,
    })),
    projectIds: connection.projectLinks.map((link) => link.projectId),
    createdAt: connection.createdAt.toISOString(),
    lastVerifiedAt: connection.lastVerifiedAt?.toISOString() ?? null,
    expiresAt: connection.expiresAt?.toISOString() ?? null,
    lastError: connection.lastError,
  };
}

function toCapabilityDto(status: CapabilityStatus): CapabilityStatusDto {
  return {
    projectId: status.projectId,
    connectionId: status.connectionId,
    capability: status.capability,
    state: status.state,
    detail: status.detail,
    checkedAt: status.checkedAt.toISOString(),
  };
}

const include = { scopes: true, projectLinks: { select: { projectId: true } } } as const;

/**
 * Roblox connections: OAuth 2.0 (PKCE, state, nonce, ID token) and API keys, with secrets
 * envelope-encrypted, refreshes serialized per connection, and capability discovery.
 */
export class ConnectionsService {
  private readonly roblox: RobloxPort | null;
  private readonly encryptor: EnvelopeEncryptor | null;
  private readonly scheduler: DiscoveryScheduler;
  private readonly flowTtlMs: number;
  private readonly clock: () => Date;
  private readonly logger: ConnectionsServiceOptions['logger'] | null;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: ConnectionsAuthorizer,
    options: ConnectionsServiceOptions,
  ) {
    this.roblox = options.roblox;
    this.encryptor = options.encryptor;
    this.scheduler = options.scheduler;
    this.flowTtlMs = options.oauthFlowTtlMs ?? 10 * 60_000;
    this.clock = options.clock ?? (() => new Date());
    this.logger = options.logger ?? null;
  }

  options(): ConnectionOptionsDto {
    const secretsAvailable = this.encryptor !== null;
    return {
      oauth: secretsAvailable && this.roblox !== null,
      apiKey: secretsAvailable && this.roblox !== null,
      mock: this.roblox?.isMock ?? false,
      secretsAvailable,
      scopes: [...OAUTH_SCOPES],
    };
  }

  async list(ctx: MembershipContext): Promise<ConnectionDto[]> {
    await this.authorizer.assertAllowed(ctx, 'connection.read');
    const rows = await withTenant(this.db, ctx.org.id, (tx) =>
      tx.connection.findMany({
        where: { orgId: ctx.org.id },
        include,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 100,
      }),
    );
    return rows.map(toDto).map((dto) => ({
      ...dto,
      projectIds: dto.projectIds.filter((id) => canSeeGame(ctx, id)),
    }));
  }

  async capabilitiesForProject(
    ctx: MembershipContext,
    projectId: string,
  ): Promise<CapabilityStatusDto[]> {
    await this.authorizer.assertAllowed(ctx, 'connection.read');
    const rows = await withTenant(this.db, ctx.org.id, (tx) =>
      tx.capabilityStatus.findMany({
        where: { orgId: ctx.org.id, projectId, connection: { status: { not: 'REVOKED' } } },
        orderBy: { capability: 'asc' },
      }),
    );
    return rows.map(toCapabilityDto);
  }

  // ───────────── OAuth ─────────────

  async startOAuth(
    ctx: MembershipContext,
    sessionId: string,
    input: StartOAuthRequest,
    request: RequestMeta,
    callbackUri?: string,
  ): Promise<{ authorizationUrl: string }> {
    await this.authorizer.assertAllowed(ctx, 'connection.create', {}, request);
    const { roblox, encryptor } = this.requireConnecting();
    const base = `/app/${ctx.org.slug}`;
    if (input.returnTo !== base && !input.returnTo.startsWith(`${base}/`)) {
      throw new AppError('validation_failed', 'Return path must stay in this workspace.');
    }
    if (input.projectId) {
      await this.assertProject(ctx.org.id, input.projectId);
    }
    // One open flow per member and studio: a new start replaces an older, unfinished one.
    await this.db.oAuthFlow.deleteMany({
      where: { orgId: ctx.org.id, userId: ctx.membership.userId, consumedAt: null },
    });
    const id = uuidv7();
    const state = generateToken(32);
    const nonce = generateToken(32);
    const verifier = generateToken(48);
    const sealed = sealEnvelope(
      await encryptor.encrypt(Buffer.from(verifier), Buffer.from(`lf:v1:oauth:${id}`)),
    );
    await this.db.oAuthFlow.create({
      data: {
        id,
        stateHash: hashToken(state),
        nonceHash: hashToken(nonce),
        codeVerifier: new Uint8Array(sealed),
        userId: ctx.membership.userId,
        sessionId,
        orgId: ctx.org.id,
        projectId: input.projectId ?? null,
        redirectAfter: input.returnTo,
        callbackUri: callbackUri ?? null,
        expiresAt: new Date(this.clock().getTime() + this.flowTtlMs),
      },
    });
    return {
      authorizationUrl: roblox.authorizationUrl({
        redirectUri: callbackUri,
        state,
        nonce,
        codeChallenge: verifierChallenge(verifier),
        scopes: OAUTH_SCOPES,
        ...(input.prompt ? { prompt: input.prompt } : {}),
      }),
    };
  }

  /**
   * Handles Roblox's redirect. The flow must exist, be unexpired and unused, and belong to the
   * same user and session that started it. Errors become a redirect with a short code.
   */
  async completeOAuth(
    userId: string,
    sessionId: string,
    query: { code?: string | undefined; state?: string | undefined; error?: string | undefined },
    request: RequestMeta,
  ): Promise<OAuthCallbackResult> {
    const now = this.clock();
    const flow = query.state
      ? await this.db.oAuthFlow.findUnique({ where: { stateHash: hashToken(query.state) } })
      : null;
    if (
      !flow ||
      flow.consumedAt !== null ||
      flow.expiresAt <= now ||
      flow.userId !== userId ||
      flow.sessionId !== sessionId
    ) {
      await this.audit.record({
        actor: { type: 'USER', userId },
        action: 'connection.oauth_failed',
        outcome: 'denied',
        metadata: { reason: flow ? 'state_mismatch' : 'unknown_state' },
        request,
      });
      // Back to the page the flow started on when it is known; the app root otherwise.
      return {
        redirectTo: withQuery(flow?.redirectAfter ?? '/app', 'connection_error', 'state_expired'),
        error: { code: 'state_expired', flowId: flow?.id ?? null },
      };
    }
    const consumed = await this.db.oAuthFlow.updateMany({
      where: { id: flow.id, consumedAt: null },
      data: { consumedAt: now },
    });
    const back = (code: OAuthErrorCode): OAuthCallbackResult => ({
      redirectTo: withQuery(flow.redirectAfter, 'connection_error', code),
      error: { code, flowId: flow.id },
    });
    if (consumed.count !== 1) {
      return back('state_expired');
    }
    if (query.error || !query.code) {
      return back(query.error === 'access_denied' ? 'denied' : 'exchange_failed');
    }

    const { roblox, encryptor } = this.requireConnecting();
    const ctx = await this.authorizer.getMembershipContext(flow.orgId, userId);
    await this.authorizer.assertAllowed(ctx, 'connection.create', {}, request);

    let tokens;
    let identity;
    try {
      const verifier = (
        await encryptor.decrypt(
          openSealedEnvelope(flow.codeVerifier),
          Buffer.from(`lf:v1:oauth:${flow.id}`),
        )
      ).toString('utf8');
      tokens = await roblox.exchangeCode(query.code, verifier, flow.callbackUri ?? undefined);
      if (!tokens.idToken) {
        throw new RobloxApiError(400, 'invalid_id_token', 'Roblox did not return an ID token.');
      }
      identity = await roblox.verifyIdToken(tokens.idToken);
      const nonceOk =
        identity.nonce !== null &&
        timingSafeEqualBuffers(hashToken(identity.nonce), new Uint8Array(flow.nonceHash));
      if (!nonceOk) {
        throw new RobloxApiError(400, 'invalid_id_token', 'ID token nonce does not match.');
      }
    } catch (error) {
      const code = error instanceof RobloxApiError ? error.code : 'oauth_error';
      await this.audit.record({
        orgId: flow.orgId,
        actor: { type: 'USER', userId },
        action: 'connection.oauth_failed',
        outcome: 'failure',
        metadata: { reason: code },
        request,
      });
      return back('exchange_failed');
    }

    const orgId = flow.orgId;
    const ownerId = BigInt(identity.userId);
    const scopes = parseScopeString(tokens.scope);
    // The experiences picked on Roblox's consent screen. Best effort: discovery asks again.
    const accessToken = tokens.accessToken;
    const granted = await readGranted(roblox.grantedUniverses(accessToken));
    const pickedIds = granted.kind === 'list' ? granted.ids : [];
    // Roblox's names for new games, best effort; a game is added as "Experience" otherwise.
    const names = new Map<string, string>();
    for (const universeId of pickedIds.slice(0, MAX_NEW_GAMES)) {
      const info = await roblox
        .getUniverse({ kind: 'oauth', accessToken }, universeId)
        .catch(() => null);
      if (info?.displayName) names.set(universeId, info.displayName.slice(0, 100));
    }
    const connectionId = await withTenant(this.db, orgId, async (tx) => {
      // Reconnecting the same Roblox account refreshes the existing connection.
      const existing = await tx.connection.findFirst({
        where: {
          orgId,
          method: 'ROBLOX_OAUTH',
          robloxOwnerUserId: ownerId,
          isMock: roblox.isMock,
          status: { not: 'REVOKED' },
        },
      });
      const id = existing?.id ?? uuidv7();
      if (existing) {
        await destroySecrets(tx, orgId, id);
        // Scopes are replaced below; what was picked on Roblox stays unless Roblox says otherwise.
        await tx.connectionScope.deleteMany({
          where: {
            orgId,
            connectionId: id,
            scope: { notIn: [GRANTED_UNIVERSE_SCOPE, GRANTED_ALL_SCOPE] },
          },
        });
        await tx.connection.update({
          where: { id },
          data: {
            status: 'ACTIVE',
            lastError: null,
            lastVerifiedAt: now,
            robloxOwnerName: identity.name,
          },
        });
      } else {
        await tx.connection.create({
          data: {
            id,
            orgId,
            method: 'ROBLOX_OAUTH',
            label: identity.name ? `${identity.name} (Roblox)` : 'Roblox account',
            isMock: roblox.isMock,
            robloxOwnerUserId: ownerId,
            robloxOwnerName: identity.name,
            createdById: userId,
            lastVerifiedAt: now,
          },
        });
      }
      await this.writeScopes(tx, orgId, id, scopes);
      await this.writeGrantedUniverses(tx, orgId, id, granted);
      await storeSecret(tx, encryptor, {
        orgId,
        connectionId: id,
        kind: 'ROBLOX_REFRESH_TOKEN',
        value: tokens.refreshToken,
        expiresAt: new Date(now.getTime() + 90 * 86_400_000),
      });
      await storeSecret(tx, encryptor, {
        orgId,
        connectionId: id,
        kind: 'ROBLOX_ACCESS_TOKEN',
        value: tokens.accessToken,
        expiresAt: new Date(now.getTime() + tokens.expiresIn * 1000),
      });
      // Every game picked on Roblox's screen ends up active and linked: linked when active,
      // restored when archived, added when missing. Plus the game the member started from,
      // even when the scopes are partial.
      const linkIds = new Set<string>();
      if (flow.projectId) linkIds.add(flow.projectId);
      for (const universeId of pickedIds) {
        const projectId = await this.ensurePickedGame(tx, {
          orgId,
          userId,
          universeId,
          name: names.get(universeId) ?? null,
          via: identity.name ? `@${identity.name}` : null,
          request,
        });
        if (projectId) linkIds.add(projectId);
      }
      for (const projectId of linkIds) {
        await tx.projectConnection.upsert({
          where: { projectId_connectionId: { projectId, connectionId: id } },
          create: { orgId, projectId, connectionId: id },
          update: {},
        });
      }
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId },
          action: existing ? 'connection.updated' : 'connection.created',
          targetType: 'connection',
          targetId: id,
          metadata: {
            method: 'ROBLOX_OAUTH',
            mock: roblox.isMock,
            scopes: scopes.map((s) => s.scope).join(' '),
          },
          request,
        },
        tx,
      );
      return id;
    });
    await this.logGrant('Roblox connection saved', orgId, connectionId, granted);
    await this.scheduler.scheduleDiscovery(orgId, connectionId, userId);
    if (granted.kind === 'list' && granted.ids.length === 0 && !flow.projectId) {
      // Connected, but no game was ticked on Roblox's screen.
      return {
        redirectTo: withQuery(
          withQuery(flow.redirectAfter, 'connected', connectionId),
          'connection_error',
          'no_universes',
        ),
        error: { code: 'no_universes', flowId: flow.id },
      };
    }
    return { redirectTo: withQuery(flow.redirectAfter, 'connected', connectionId) };
  }

  /**
   * A game picked on Roblox's screen: the active project, the archived one restored (audited as
   * project.restored_by_connect), or a new one. Null when it was deleted or the studio is full.
   */
  private async ensurePickedGame(
    tx: TransactionClient,
    input: {
      orgId: string;
      userId: string;
      universeId: string;
      name: string | null;
      via: string | null;
      request: RequestMeta;
    },
  ): Promise<string | null> {
    if (!/^\d{1,19}$/.test(input.universeId)) return null;
    const { orgId, userId, request } = input;
    const robloxUniverseId = BigInt(input.universeId);
    const found = await tx.project.findFirst({ where: { orgId, robloxUniverseId } });
    if (found?.deletedAt) return null;
    if (found?.status === 'ACTIVE') return found.id;
    if (found) {
      await tx.project.update({ where: { id: found.id }, data: { status: 'ACTIVE' } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId },
          action: 'project.restored_by_connect',
          targetType: 'project',
          targetId: found.id,
          request,
        },
        tx,
      );
      return found.id;
    }
    if ((await tx.project.count({ where: { orgId, deletedAt: null } })) >= MAX_PROJECTS) {
      return null;
    }
    const id = uuidv7();
    await tx.project.create({
      data: {
        id,
        orgId,
        name: input.name ?? 'Experience',
        robloxUniverseId,
        createdById: userId,
        discoveredVia: 'CONNECTION',
        discoveredLabel: input.via,
        discoveredAt: this.clock(),
      },
    });
    await this.audit.record(
      {
        orgId,
        actor: { type: 'USER', userId },
        action: 'project.created',
        targetType: 'project',
        targetId: id,
        metadata: { source: 'roblox_connect' },
        request,
      },
      tx,
    );
    return id;
  }

  // ───────────── API keys ─────────────

  /** Checks a pasted key with Roblox before it is saved. Nothing is stored. */
  async checkApiKey(
    ctx: MembershipContext,
    apiKey: string,
    request: RequestMeta,
  ): Promise<CheckApiKeyResponse> {
    await this.authorizer.assertAllowed(ctx, 'connection.create', {}, request);
    const { roblox } = this.requireConnecting();
    return summarizeApiKey(await introspect(roblox, apiKey));
  }

  async addApiKey(
    ctx: MembershipContext,
    input: AddApiKeyRequest,
    request: RequestMeta,
  ): Promise<ConnectionDto> {
    await this.authorizer.assertAllowed(ctx, 'connection.create', {}, request);
    const { roblox, encryptor } = this.requireConnecting();
    if (input.projectId) {
      await this.assertProject(ctx.org.id, input.projectId);
    }
    const info = await introspect(roblox, input.apiKey);
    const orgId = ctx.org.id;
    const now = this.clock();
    const row = await withTenant(this.db, orgId, async (tx) => {
      const id = uuidv7();
      await tx.connection.create({
        data: {
          id,
          orgId,
          method: 'ROBLOX_API_KEY',
          label: input.label,
          isMock: roblox.isMock,
          createdById: ctx.membership.userId,
          lastVerifiedAt: now,
          expiresAt: info.expiresAt,
        },
      });
      await this.writeScopes(tx, orgId, id, info.scopes);
      await storeSecret(tx, encryptor, {
        orgId,
        connectionId: id,
        kind: 'ROBLOX_API_KEY',
        value: input.apiKey,
        expiresAt: info.expiresAt,
      });
      if (input.projectId) {
        await tx.projectConnection.create({
          data: { orgId, projectId: input.projectId, connectionId: id },
        });
      }
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'connection.created',
          targetType: 'connection',
          targetId: id,
          metadata: { method: 'ROBLOX_API_KEY', mock: roblox.isMock },
          request,
        },
        tx,
      );
      return tx.connection.findUniqueOrThrow({ where: { id }, include });
    });
    await this.scheduler.scheduleDiscovery(orgId, row.id, ctx.membership.userId);
    return toDto(row);
  }

  // ───────────── Project links ─────────────

  async linkProject(
    ctx: MembershipContext,
    connectionId: string,
    projectId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'connection.create', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      await this.findLive(tx, orgId, connectionId);
      await this.assertProject(orgId, projectId, tx);
      await tx.projectConnection.upsert({
        where: { projectId_connectionId: { projectId, connectionId } },
        create: { orgId, projectId, connectionId },
        update: {},
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'connection.project_linked',
          targetType: 'connection',
          targetId: connectionId,
          metadata: { projectId },
          request,
        },
        tx,
      );
    });
    await this.scheduler.scheduleDiscovery(orgId, connectionId, ctx.membership.userId);
  }

  async unlinkProject(
    ctx: MembershipContext,
    connectionId: string,
    projectId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'connection.revoke', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const removed = await tx.projectConnection.deleteMany({
        where: { orgId, projectId, connectionId },
      });
      if (removed.count === 0) {
        throw new AppError('not_found', 'That experience is not linked to this connection.');
      }
      await tx.capabilityStatus.deleteMany({ where: { orgId, projectId, connectionId } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'connection.project_unlinked',
          targetType: 'connection',
          targetId: connectionId,
          metadata: { projectId },
          request,
        },
        tx,
      );
    });
  }

  /** Queues a fresh capability check (the "Check again" button). */
  async requestDiscovery(ctx: MembershipContext, connectionId: string): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'connection.read');
    await withTenant(this.db, ctx.org.id, (tx) => this.findLive(tx, ctx.org.id, connectionId));
    await this.scheduler.scheduleDiscovery(ctx.org.id, connectionId, ctx.membership.userId);
  }

  // ───────────── Revoke ─────────────

  /** Disconnects: revokes at Roblox when possible, then crypto-shreds every stored secret. */
  async revoke(ctx: MembershipContext, connectionId: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'connection.revoke', {}, request);
    await this.disconnect(ctx.org.id, connectionId, ctx.membership.userId, {}, request);
  }

  /**
   * The ShipLua team disconnecting a studio's connection (abuse, a support request, an account
   * being closed). The caller has already checked platform-admin access; the audit row says a
   * platform admin did it and why, and the studio sees it in its own log.
   */
  async revokeByAdmin(
    orgId: string,
    connectionId: string,
    adminUserId: string,
    reason: string,
    request: RequestMeta,
  ): Promise<{ remoteRevoked: boolean; secretsDestroyed: number }> {
    return this.disconnect(orgId, connectionId, adminUserId, { byAdmin: true, reason }, request);
  }

  private async disconnect(
    orgId: string,
    connectionId: string,
    actorUserId: string,
    extra: { byAdmin?: boolean; reason?: string },
    request: RequestMeta,
  ): Promise<{ remoteRevoked: boolean; secretsDestroyed: number }> {
    const connection = await withTenant(this.db, orgId, (tx) =>
      tx.connection.findFirst({ where: { orgId, id: connectionId } }),
    );
    if (!connection) {
      throw new AppError('not_found', NOT_FOUND);
    }
    let remoteRevoked = connection.method !== 'ROBLOX_OAUTH';
    if (connection.method === 'ROBLOX_OAUTH' && this.encryptor && this.roblox) {
      const refresh = await withTenant(this.db, orgId, (tx) =>
        readSecret(tx, this.encryptor!, orgId, connectionId, 'ROBLOX_REFRESH_TOKEN'),
      );
      if (refresh) {
        // Best effort: the local secret is destroyed either way.
        remoteRevoked = await this.roblox
          .revoke(refresh.value)
          .then(() => true)
          .catch(() => false);
      }
    }
    return withTenant(this.db, orgId, async (tx) => {
      const destroyed = await destroySecrets(tx, orgId, connectionId);
      await tx.connection.update({
        where: { id: connectionId },
        data: { status: 'REVOKED', revokedAt: this.clock() },
      });
      await tx.capabilityStatus.deleteMany({ where: { orgId, connectionId } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: actorUserId },
          action: 'connection.revoked',
          targetType: 'connection',
          targetId: connectionId,
          metadata: { secretsDestroyed: destroyed, remoteRevoked, ...extra },
          request,
        },
        tx,
      );
      return { remoteRevoked, secretsDestroyed: destroyed };
    });
  }

  /**
   * Account erasure. Revokes at Roblox when a refresh token can still be read, crypto-shreds
   * every secret, then deletes the connection so the OAuth app's user slot is not held by a
   * tombstone. Covers grants in studios the person has already left.
   */
  async revokeGrantedBy(input: {
    userId: string;
    robloxUserId: bigint | null;
    soleOrgIds: readonly string[];
    actorUserId: string;
    request: RequestMeta;
  }): Promise<{ revoked: number; remoteFailed: number }> {
    const robloxUserId = input.robloxUserId?.toString() ?? '';
    const granted = await withErasureScope(this.db, { userId: input.userId, robloxUserId }, (tx) =>
      tx.connection.findMany({
        where: {
          status: { not: 'REVOKED' },
          OR: [
            { createdById: input.userId },
            ...(input.robloxUserId === null ? [] : [{ robloxOwnerUserId: input.robloxUserId }]),
          ],
        },
        select: { id: true, orgId: true, method: true },
      }),
    );
    const extra: { id: string; orgId: string; method: (typeof granted)[number]['method'] }[] = [];
    for (const orgId of input.soleOrgIds) {
      const rows = await withTenant(this.db, orgId, (tx) =>
        tx.connection.findMany({
          where: { orgId, status: { not: 'REVOKED' } },
          select: { id: true, orgId: true, method: true },
        }),
      );
      extra.push(...rows);
    }
    const connections = new Map<string, (typeof granted)[number]>();
    for (const row of [...granted, ...extra]) connections.set(row.id, row);

    let revoked = 0;
    let remoteFailed = 0;
    for (const connection of connections.values()) {
      const remoteOk = await this.revokeRemote(connection.orgId, connection.id, connection.method);
      if (!remoteOk) remoteFailed += 1;
      await withTenant(this.db, connection.orgId, async (tx) => {
        const destroyed = await destroySecrets(tx, connection.orgId, connection.id);
        await tx.connection.deleteMany({ where: { orgId: connection.orgId, id: connection.id } });
        await this.audit.record(
          {
            orgId: connection.orgId,
            actor: { type: 'USER', userId: input.actorUserId },
            action: 'connection.revoked',
            targetType: 'connection',
            targetId: connection.id,
            metadata: { secretsDestroyed: destroyed, remoteRevoked: remoteOk, erasure: true },
            request: input.request,
          },
          tx,
        );
      });
      revoked += 1;
    }
    return { revoked, remoteFailed };
  }

  /** Best-effort Roblox revoke. Local secrets are removed either way by the caller. */
  private async revokeRemote(
    orgId: string,
    connectionId: string,
    method: 'ROBLOX_OAUTH' | 'ROBLOX_API_KEY',
  ): Promise<boolean> {
    if (method !== 'ROBLOX_OAUTH') return true;
    if (!this.encryptor || !this.roblox) return false;
    const refresh = await withTenant(this.db, orgId, (tx) =>
      readSecret(tx, this.encryptor!, orgId, connectionId, 'ROBLOX_REFRESH_TOKEN'),
    );
    if (!refresh) return false;
    return this.roblox
      .revoke(refresh.value)
      .then(() => true)
      .catch(() => false);
  }

  // ───────────── Worker side ─────────────

  /**
   * Returns a usable credential, refreshing OAuth tokens when needed. Refresh tokens are single
   * use, so refreshes are serialized per connection with a transaction-scoped advisory lock;
   * a second caller waits and then reads the token the first one stored.
   */
  async getAccessCredential(orgId: string, connectionId: string): Promise<AccessCredential> {
    const { roblox, encryptor } = this.requireConnecting();
    // Set when a refresh happened. Bookkeeping for it runs after the rotated tokens are
    // committed: Roblox has already spent the old refresh token, so nothing optional may
    // roll back the transaction that stores the new one.
    let refreshedScope: string | undefined;
    const outcome = await withTenant(
      this.db,
      orgId,
      async (tx): Promise<{ credential?: AccessCredential; expired?: string }> => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${connectionId}, 0))`;
        const connection = await this.findLive(tx, orgId, connectionId);
        if (connection.method === 'ROBLOX_API_KEY') {
          const key = await readSecret(tx, encryptor, orgId, connectionId, 'ROBLOX_API_KEY');
          if (!key) {
            throw new AppError('conflict', 'This connection has no key stored.');
          }
          return {
            credential: new AccessCredential({ kind: 'api_key', apiKey: key.value }, connectionId),
          };
        }
        const now = this.clock();
        const access = await readSecret(tx, encryptor, orgId, connectionId, 'ROBLOX_ACCESS_TOKEN');
        if (access?.expiresAt && access.expiresAt.getTime() - REFRESH_MARGIN_MS > now.getTime()) {
          return {
            credential: new AccessCredential(
              { kind: 'oauth', accessToken: access.value },
              connectionId,
            ),
          };
        }
        const refresh = await readSecret(
          tx,
          encryptor,
          orgId,
          connectionId,
          'ROBLOX_REFRESH_TOKEN',
        );
        if (!refresh) {
          return { expired: 'No refresh token is stored. Reconnect Roblox.' };
        }
        let tokens;
        try {
          tokens = await roblox.refresh(refresh.value);
        } catch (error) {
          if (error instanceof RobloxApiError && error.isInvalidGrant) {
            return {
              expired:
                'Roblox no longer accepts this connection. Access was removed on Roblox, or replaced by a newer Roblox approval for shipLua (signing in with Roblox can do this). Reconnect to continue.',
            };
          }
          throw error;
        }
        await destroySecrets(tx, orgId, connectionId, [
          'ROBLOX_ACCESS_TOKEN',
          'ROBLOX_REFRESH_TOKEN',
        ]);
        await storeSecret(tx, encryptor, {
          orgId,
          connectionId,
          kind: 'ROBLOX_REFRESH_TOKEN',
          value: tokens.refreshToken,
          expiresAt: new Date(now.getTime() + 90 * 86_400_000),
        });
        await storeSecret(tx, encryptor, {
          orgId,
          connectionId,
          kind: 'ROBLOX_ACCESS_TOKEN',
          value: tokens.accessToken,
          expiresAt: new Date(now.getTime() + tokens.expiresIn * 1000),
        });
        refreshedScope = tokens.scope;
        return {
          credential: new AccessCredential(
            { kind: 'oauth', accessToken: tokens.accessToken },
            connectionId,
          ),
        };
      },
      { timeoutMs: ACCESS_LOCK_TIMEOUT_MS },
    );
    if (refreshedScope !== undefined) {
      const scope = refreshedScope;
      await withTenant(this.db, orgId, async (tx) => {
        await this.writeScopes(tx, orgId, connectionId, parseScopeString(scope), true);
        await tx.connection.update({
          where: { id: connectionId },
          data: { lastVerifiedAt: this.clock(), lastError: null },
        });
      }).catch(() => undefined);
    }
    if (!outcome.credential) {
      const reason = outcome.expired ?? 'Reconnect Roblox.';
      await this.markExpired(orgId, connectionId, reason);
      throw new AppError('conflict', reason);
    }
    return outcome.credential;
  }

  /** Re-evaluates capabilities for every experience linked to the connection. */
  async discover(orgId: string, connectionId: string): Promise<CapabilityStatusDto[]> {
    const { roblox } = this.requireConnecting();
    const { connection, projects } = await withTenant(this.db, orgId, async (tx) => {
      const found = await this.findLive(tx, orgId, connectionId);
      const links = await tx.projectConnection.findMany({
        where: { orgId, connectionId },
        include: { project: true },
      });
      return { connection: found, projects: links.map((link) => link.project) };
    });
    const credential = await this.getAccessCredential(orgId, connectionId);
    let grantedUniverses: string[] | 'all' | null = null;
    if (connection.method === 'ROBLOX_OAUTH') {
      const granted = await readGranted(
        credential.use((c) =>
          c.kind === 'oauth' ? roblox.grantedUniverses(c.accessToken) : Promise.resolve([]),
        ),
      );
      await withTenant(this.db, orgId, (tx) =>
        this.writeGrantedUniverses(tx, orgId, connectionId, granted),
      );
      await this.logGrant('Roblox grant checked', orgId, connectionId, granted);
      // Roblox did not answer: judge with what was stored from the last answer.
      grantedUniverses =
        granted.kind === 'all'
          ? 'all'
          : granted.kind === 'list'
            ? granted.ids
            : connection.scopes.some((s) => s.scope === GRANTED_ALL_SCOPE)
              ? 'all'
              : connection.scopes.flatMap((s) =>
                  s.scope === GRANTED_UNIVERSE_SCOPE && s.robloxUniverseId !== null
                    ? [s.robloxUniverseId.toString()]
                    : [],
                );
    }
    const now = this.clock();
    const results: CapabilityStatusDto[] = [];
    for (const project of projects) {
      if (project.robloxUniverseId === null || project.deletedAt !== null) {
        continue;
      }
      const universeId = project.robloxUniverseId.toString();
      let owner = ownerKind(project.robloxOwnerKind);
      const universe = await credential
        .use((c) => roblox.getUniverse(c, universeId))
        .then(
          async (info) => {
            if (info.owner) {
              const found = info.owner;
              owner = found.kind;
              await withTenant(this.db, orgId, (tx) =>
                tx.project.update({
                  where: { id: project.id },
                  data: { robloxOwnerKind: found.kind, robloxOwnerId: BigInt(found.id) },
                }),
              );
            }
            return { ok: true as const, displayName: info.displayName };
          },
          (error: unknown) => ({
            ok: false as const,
            detail:
              error instanceof RobloxApiError ? error.message : 'Could not read this experience.',
          }),
        );
      const evaluated = evaluateCapabilities({
        method: connection.method,
        universeId,
        scopes: connection.scopes.map((s) => ({
          scope: s.scope,
          universeId: s.robloxUniverseId?.toString() ?? null,
        })),
        grantedUniverses,
        universe,
        ownerKind: owner,
      });
      const rows = await withTenant(this.db, orgId, async (tx) =>
        Promise.all(
          evaluated.map((result) =>
            tx.capabilityStatus.upsert({
              where: {
                projectId_connectionId_capability: {
                  projectId: project.id,
                  connectionId,
                  capability: result.capability,
                },
              },
              create: {
                id: uuidv7(),
                orgId,
                projectId: project.id,
                connectionId,
                capability: result.capability,
                state: result.state,
                detail: result.detail?.slice(0, 500) ?? null,
                checkedAt: now,
              },
              update: {
                state: result.state,
                detail: result.detail?.slice(0, 500) ?? null,
                checkedAt: now,
              },
            }),
          ),
        ),
      );
      results.push(...rows.map(toCapabilityDto));
    }
    await withTenant(this.db, orgId, (tx) =>
      tx.connection.update({ where: { id: connectionId }, data: { lastVerifiedAt: now } }),
    );
    return results;
  }

  // ───────────── helpers ─────────────

  private requireConnecting(): { roblox: RobloxPort; encryptor: EnvelopeEncryptor } {
    if (!this.encryptor) {
      throw new AppError(
        'provider_unavailable',
        'Connections are not available on this server yet: no key service is configured.',
      );
    }
    if (!this.roblox) {
      throw new AppError(
        'provider_unavailable',
        'Roblox connections are not configured on this server.',
      );
    }
    return { roblox: this.roblox, encryptor: this.encryptor };
  }

  private async findLive(tx: TransactionClient, orgId: string, connectionId: string) {
    const connection = await tx.connection.findFirst({
      where: { orgId, id: connectionId },
      include: { scopes: true },
    });
    if (!connection) {
      throw new AppError('not_found', NOT_FOUND);
    }
    if (connection.status === 'REVOKED' || connection.status === 'EXPIRED') {
      throw new AppError('conflict', 'This connection is no longer active. Reconnect Roblox.');
    }
    return connection;
  }

  private async assertProject(orgId: string, projectId: string, tx?: TransactionClient) {
    const find = (client: TransactionClient) =>
      client.project.findFirst({ where: { orgId, id: projectId, deletedAt: null } });
    const project = tx ? await find(tx) : await withTenant(this.db, orgId, find);
    if (!project) {
      throw new AppError('not_found', 'Experience not found.');
    }
  }

  /**
   * Stores what was picked on Roblox's consent screen as scope rows (no capability rule uses
   * these names); they list games ready to add. A list adds to the rows; "all" adds a marker
   * and keeps them; an unusable answer changes nothing.
   */
  private async writeGrantedUniverses(
    tx: TransactionClient,
    orgId: string,
    connectionId: string,
    granted: Granted,
  ) {
    if (granted.kind === 'unknown') return;
    if (granted.kind === 'all') {
      await tx.connectionScope.deleteMany({
        where: { orgId, connectionId, scope: GRANTED_ALL_SCOPE },
      });
      await this.writeScopes(tx, orgId, connectionId, [
        { scope: GRANTED_ALL_SCOPE, universeId: null },
      ]);
      return;
    }
    // A list is added to what was picked before (reconnecting with game B keeps game A), and
    // ends an earlier "all" answer.
    await tx.connectionScope.deleteMany({
      where: { orgId, connectionId, scope: GRANTED_ALL_SCOPE },
    });
    await this.writeScopes(
      tx,
      orgId,
      connectionId,
      granted.ids.map((universeId) => ({ scope: GRANTED_UNIVERSE_SCOPE, universeId })),
    );
  }

  private logInfo(fields: Record<string, unknown>, message: string) {
    if (this.logger?.info) this.logger.info(fields, message);
    else this.logger?.warn(fields, message);
  }

  /** Counts only: never tokens, codes or game names. */
  private async logGrant(message: string, orgId: string, connectionId: string, granted: Granted) {
    if (!this.logger) return;
    const linked = await withTenant(this.db, orgId, (tx) =>
      tx.projectConnection.findMany({
        where: { orgId, connectionId },
        select: { project: { select: { robloxOwnerKind: true } } },
      }),
    );
    const ownerTypes = [
      ...new Set(linked.map((l) => l.project.robloxOwnerKind ?? 'unknown')),
    ].sort();
    const fields = {
      connectionId,
      grantedCount: granted.kind === 'list' ? granted.ids.length : null,
      all: granted.kind === 'all',
      ownerTypes,
    };
    if (granted.kind === 'unknown') {
      this.logger.warn(
        { ...fields, robloxError: granted.code },
        `${message}; Roblox did not list the picked games, kept the stored list`,
      );
    } else {
      this.logInfo(fields, message);
    }
  }

  /**
   * Games an "all" grant covers, for Found on Roblox: the Roblox account's own games and those
   * of groups that own games already in the studio. Empty when Roblox can't list them.
   */
  async universesForAllGrant(orgId: string, connectionId: string): Promise<string[]> {
    const roblox = this.roblox;
    if (!roblox?.ownerUniverses) return [];
    const { connection, groups } = await withTenant(this.db, orgId, async (tx) => ({
      connection: await tx.connection.findFirst({ where: { id: connectionId, orgId } }),
      groups: await tx.project.findMany({
        where: { orgId, deletedAt: null, robloxOwnerKind: 'group', robloxOwnerId: { not: null } },
        select: { robloxOwnerId: true },
        distinct: ['robloxOwnerId'],
      }),
    }));
    if (!connection?.robloxOwnerUserId) return [];
    const owners = [
      { kind: 'user' as const, id: connection.robloxOwnerUserId.toString() },
      ...groups.map((g) => ({ kind: 'group' as const, id: String(g.robloxOwnerId) })),
    ];
    const lists = await Promise.all(
      owners.map((owner) => roblox.ownerUniverses!(owner).catch(() => [] as string[])),
    );
    const ids = [...new Set(lists.flat())];
    this.logInfo(
      {
        connectionId,
        grantedCount: ids.length,
        all: true,
        ownerTypes: [...new Set(owners.map((o) => o.kind))],
      },
      'Roblox "all" grant listed',
    );
    return ids;
  }

  private async writeScopes(
    tx: TransactionClient,
    orgId: string,
    connectionId: string,
    scopes: readonly GrantedScope[],
    replace = false,
  ) {
    if (replace) {
      // Granted universes come from a different Roblox call and are kept.
      await tx.connectionScope.deleteMany({
        where: {
          orgId,
          connectionId,
          scope: { notIn: [GRANTED_UNIVERSE_SCOPE, GRANTED_ALL_SCOPE] },
        },
      });
    }
    if (scopes.length === 0) {
      return;
    }
    await tx.connectionScope.createMany({
      data: scopes.map((scope) => ({
        id: uuidv7(),
        orgId,
        connectionId,
        scope: scope.scope.slice(0, 96),
        robloxUniverseId:
          scope.universeId && /^\d{1,19}$/.test(scope.universeId) ? BigInt(scope.universeId) : null,
      })),
      skipDuplicates: true,
    });
  }

  private async markExpired(orgId: string, connectionId: string, reason: string) {
    await withTenant(this.db, orgId, async (tx) => {
      await destroySecrets(tx, orgId, connectionId, [
        'ROBLOX_ACCESS_TOKEN',
        'ROBLOX_REFRESH_TOKEN',
      ]);
      const updated = await tx.connection.update({
        where: { id: connectionId },
        data: { status: 'EXPIRED', lastError: reason.slice(0, 500) },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'SYSTEM' },
          action: 'connection.expired',
          targetType: 'connection',
          targetId: connectionId,
          // Shown on the Logs page so the person sees which connection and why.
          metadata: { reason: reason.slice(0, 300), label: updated.label.slice(0, 120) },
        },
        tx,
      );
    });
  }
}

async function introspect(roblox: RobloxPort, apiKey: string): Promise<ApiKeyInfo> {
  let info;
  try {
    info = await roblox.introspectApiKey(apiKey);
  } catch (error) {
    if (error instanceof RobloxApiError && error.status < 500) {
      throw new AppError('validation_failed', 'Roblox did not accept this API key.', [
        {
          path: 'apiKey',
          message:
            'Roblox did not accept this key. Check you copied all of it, or create a new one.',
        },
      ]);
    }
    throw new AppError('provider_unavailable', 'Roblox could not check the key. Try again.');
  }
  if (!info.enabled || info.expired) {
    throw new AppError(
      'validation_failed',
      info.expired ? 'This API key has expired.' : 'This API key is disabled.',
      [{ path: 'apiKey', message: 'Enable or renew the key in Creator Hub.' }],
    );
  }
  return info;
}

/** Roblox's answer about picked games; an error keeps what was stored. */
async function readGranted(answer: Promise<string[] | 'all'>): Promise<Granted> {
  try {
    const ids = await answer;
    return ids === 'all' ? { kind: 'all' } : { kind: 'list', ids };
  } catch (error) {
    return { kind: 'unknown', code: error instanceof RobloxApiError ? error.code : 'unavailable' };
  }
}

/** Adds one query parameter to a relative path that may already have some. */
function withQuery(path: string, key: string, value: string): string {
  return `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;
}

function ownerKind(kind: string | null): 'user' | 'group' | null {
  return kind === 'group' || kind === 'user' ? kind : null;
}
