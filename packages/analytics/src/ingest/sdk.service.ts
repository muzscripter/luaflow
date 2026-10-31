import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  EVENT_CATEGORIES,
  type CreateIngestKeyRequest,
  type CreatedIngestKeyDto,
  type EventCategory,
  type IngestKeyDto,
  type LiveEventDto,
  type LiveEventsQuery,
  type SdkStatusDto,
  type SdkUpdatesDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { projectWhere, type MembershipContext } from '@luaflow/orgs';
import type { Action } from '@luaflow/policy';
import { generateToken, hashToken, uuidv7 } from '@luaflow/security';

/** The SDK version the dashboard recommends; bump with each apps/roblox-sdk release. */
export const LATEST_SDK_VERSION = '0.2.0';
const PROJECT_NOT_FOUND = 'That experience was not found.';
const KEY_NOT_FOUND = 'That key was not found.';
const MAX_ACTIVE_KEYS = 10;
const DAY = 86_400_000;
/** No LIVE event for this long after events started arriving: the setup page says so. */
const STALE_AFTER_MS = 2 * DAY;

export interface AnalyticsAuthorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    target?: Record<string, never>,
    request?: RequestMeta,
  ): Promise<void>;
}

const toKey = (row: {
  id: string;
  label: string;
  environment: 'LIVE' | 'TEST';
  prefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}): IngestKeyDto => ({
  id: row.id,
  label: row.label,
  environment: row.environment,
  prefix: row.prefix,
  createdAt: row.createdAt.toISOString(),
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  revokedAt: row.revokedAt?.toISOString() ?? null,
});

/**
 * The experience's SDK setup as the dashboard sees it: ingest keys, whether events arrive, what
 * was refused and why, and a live feed of recent events for debugging. Player keys are cut to 8
 * characters in the feed: enough to follow one player, never a Roblox id.
 */
export class SdkService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: AnalyticsAuthorizer,
    private readonly audit: AuditLogService,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  /** Visible games whose last SDK batch came from an older SDK, for the "Update available" notice. */
  async updates(ctx: MembershipContext): Promise<SdkUpdatesDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.project.findMany({
        where: {
          orgId,
          deletedAt: null,
          status: 'ACTIVE',
          ...projectWhere(ctx),
          analyticsSettings: { sdkVersion: { not: null } },
        },
        select: { id: true, name: true, analyticsSettings: { select: { sdkVersion: true } } },
        orderBy: { name: 'asc' },
      }),
    );
    return {
      latestSdkVersion: LATEST_SDK_VERSION,
      items: rows.flatMap((row) => {
        const version = row.analyticsSettings?.sdkVersion ?? null;
        return version && olderThan(version, LATEST_SDK_VERSION)
          ? [{ projectId: row.id, projectName: row.name, sdkVersion: version }]
          : [];
      }),
    };
  }

  async status(ctx: MembershipContext, projectId: string): Promise<SdkStatusDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const now = this.clock();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const yesterday = new Date(today.getTime() - DAY);
    const since = new Date(now.getTime() - DAY);
    return withTenant(this.db, orgId, async (tx) => {
      await this.assertProject(tx, orgId, projectId);
      const [settings, keys, counts, categories, rejections] = await Promise.all([
        tx.analyticsSettings.findUnique({ where: { orgId_projectId: { orgId, projectId } } }),
        tx.analyticsIngestKey.findMany({
          where: { orgId, projectId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.$queryRaw<{ today: bigint; yesterday: bigint }[]>`
          SELECT count(*) FILTER (WHERE received_at >= ${today}) AS today,
                 count(*) FILTER (WHERE received_at >= ${yesterday} AND received_at < ${today}) AS yesterday
          FROM analytics_events
          WHERE org_id = ${orgId}::uuid AND project_id = ${projectId}::uuid
            AND environment = 'LIVE' AND received_at >= ${yesterday}`,
        tx.$queryRaw<{ category: EventCategory; count: bigint; last_at: Date }[]>`
          SELECT category, count(*) AS count, max(occurred_at) AS last_at
          FROM analytics_events
          WHERE org_id = ${orgId}::uuid AND project_id = ${projectId}::uuid
            AND environment = 'LIVE' AND occurred_at >= ${since}
          GROUP BY category`,
        tx.analyticsIngestRejection.findMany({
          where: { orgId, projectId, hour: { gte: new Date(now.getTime() - 7 * DAY) } },
          orderBy: { lastAt: 'desc' },
          take: 100,
        }),
      ]);
      const activeKeys = keys.filter((k) => k.revokedAt === null);
      const lastEventAt = settings?.lastEventAt ?? null;
      const stage: SdkStatusDto['stage'] =
        activeKeys.length === 0 && !lastEventAt
          ? 'no_key'
          : lastEventAt
            ? now.getTime() - lastEventAt.getTime() > STALE_AFTER_MS
              ? 'stale'
              : 'receiving_events'
            : settings?.lastTestEventAt
              ? 'receiving_test_events'
              : 'waiting_for_first_event';
      const byCategory = new Map(categories.map((c) => [c.category, c]));
      const byReason = new Map<string, { count: number; lastAt: Date; sample: unknown }>();
      for (const r of rejections) {
        const entry = byReason.get(r.reason);
        if (entry) entry.count += r.count;
        else byReason.set(r.reason, { count: r.count, lastAt: r.lastAt, sample: r.sample });
      }
      return {
        stage,
        sdkVersion: settings?.sdkVersion ?? null,
        latestSdkVersion: LATEST_SDK_VERSION,
        firstEventAt: settings?.firstEventAt?.toISOString() ?? null,
        lastEventAt: lastEventAt?.toISOString() ?? null,
        lastTestEventAt: settings?.lastTestEventAt?.toISOString() ?? null,
        eventsToday: Number(counts[0]?.today ?? 0),
        eventsYesterday: Number(counts[0]?.yesterday ?? 0),
        categories: EVENT_CATEGORIES.map((category) => {
          const row = byCategory.get(category);
          return {
            category,
            count: Number(row?.count ?? 0),
            lastAt: row?.last_at.toISOString() ?? null,
          };
        }),
        rejections: [...byReason].map(([reason, r]) => ({
          reason,
          count: r.count,
          lastAt: r.lastAt.toISOString(),
          sample: r.sample ?? null,
        })),
        keys: keys.map(toKey),
      };
    });
  }

  async liveEvents(
    ctx: MembershipContext,
    projectId: string,
    query: LiveEventsQuery,
  ): Promise<LiveEventDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.assertProject(tx, orgId, projectId);
      const rows = await tx.analyticsEvent.findMany({
        where: {
          orgId,
          projectId,
          environment: query.environment,
          receivedAt: { gte: new Date(this.clock().getTime() - DAY) },
          ...(query.category ? { category: query.category } : {}),
          ...(query.name ? { name: { startsWith: query.name } } : {}),
          ...(query.build ? { build: query.build } : {}),
          ...(query.after ? { id: { gt: query.after } } : {}),
        },
        orderBy: { id: 'desc' },
        take: query.limit,
      });
      return rows.map((row) => ({
        id: row.id,
        category: row.category as EventCategory,
        name: row.name,
        player: row.playerKey?.slice(0, 8) ?? null,
        value: row.value,
        currency: row.currency,
        build: row.build,
        placeVersion: row.placeVersion,
        platform: row.platform,
        properties: (row.properties as Record<string, unknown> | null) ?? null,
        occurredAt: row.occurredAt.toISOString(),
        receivedAt: row.receivedAt.toISOString(),
      }));
    });
  }

  async createKey(
    ctx: MembershipContext,
    projectId: string,
    input: CreateIngestKeyRequest,
    request: RequestMeta,
  ): Promise<CreatedIngestKeyDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.sdk.manage', {}, request);
    const orgId = ctx.org.id;
    const secret = `slk_${input.environment.toLowerCase()}_${generateToken(32)}`;
    return withTenant(this.db, orgId, async (tx) => {
      await this.assertProject(tx, orgId, projectId);
      const active = await tx.analyticsIngestKey.count({
        where: { orgId, projectId, revokedAt: null },
      });
      if (active >= MAX_ACTIVE_KEYS) {
        throw new AppError(
          'conflict',
          `An experience can have at most ${MAX_ACTIVE_KEYS} active keys.`,
        );
      }
      const row = await tx.analyticsIngestKey.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          label: input.label,
          environment: input.environment,
          prefix: secret.slice(0, 13),
          secretHash: hashToken(secret),
          createdById: ctx.membership.userId,
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'analytics.ingest_key.created',
          targetType: 'analytics_ingest_key',
          targetId: row.id,
          metadata: { projectId, environment: input.environment, label: input.label },
          request,
        },
        tx,
      );
      return { key: toKey(row), secret };
    });
  }

  async revokeKey(
    ctx: MembershipContext,
    projectId: string,
    keyId: string,
    request: RequestMeta,
  ): Promise<IngestKeyDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.sdk.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const row = await tx.analyticsIngestKey.findFirst({ where: { orgId, projectId, id: keyId } });
      if (!row) throw new AppError('not_found', KEY_NOT_FOUND);
      if (row.revokedAt) return toKey(row);
      const updated = await tx.analyticsIngestKey.update({
        where: { id: row.id },
        data: { revokedAt: this.clock() },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'analytics.ingest_key.revoked',
          targetType: 'analytics_ingest_key',
          targetId: row.id,
          metadata: { projectId },
          request,
        },
        tx,
      );
      return toKey(updated);
    });
  }

  private async assertProject(tx: TransactionClient, orgId: string, projectId: string) {
    const project = await tx.project.findFirst({
      where: { orgId, id: projectId, deletedAt: null },
      select: { id: true },
    });
    if (!project) throw new AppError('not_found', PROJECT_NOT_FOUND);
  }
}

/** True when plain x.y.z `version` is older than `latest`. */
export function olderThan(version: string, latest: string): boolean {
  const a = version.split('.').map(Number);
  const b = latest.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (Number.isNaN(x) || Number.isNaN(y)) return false;
    if (x !== y) return x < y;
  }
  return false;
}
