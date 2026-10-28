import type { AuditAction, AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type RemoteConfigDto,
  type RemoteConfigVersionDto,
  type SaveRemoteConfigRequest,
} from '@luaflow/contracts';
import {
  isUniqueViolation,
  Prisma,
  withTenant,
  type DatabaseClient,
  type TransactionClient,
} from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import {
  requireProject,
  requireUsableSegment,
  userActor,
  userNames,
  type ExperimentationAuthorizer,
  type ServiceOptions,
} from './access.js';
import {
  ConfigSnapshotSchema,
  checkConfig,
  ruleActive,
  snapshotOf,
  type ConfigConstraints,
  type ConfigSnapshot,
} from './config-values.js';

type ConfigRow = Prisma.RemoteConfigGetPayload<{
  include: { rules: { include: { segment: { select: { id: true; name: true } } } } };
}>;

const NOT_FOUND = 'Config not found.';
const INCLUDE = {
  rules: {
    include: { segment: { select: { id: true, name: true } } },
    orderBy: { priority: 'asc' },
  },
} satisfies Prisma.RemoteConfigInclude;

/** For nullable JSON columns: null is stored as SQL NULL. */
const json = (value: unknown) =>
  value === null || value === undefined ? Prisma.DbNull : (value as Prisma.InputJsonValue);
/** For required JSON columns (values were validated as non-null). */
const value = (v: unknown) => v as Prisma.InputJsonValue;

/**
 * Values the game reads at runtime through the shipLua SDK. Every published state is a numbered
 * version with a snapshot, written in the same transaction as the change and its audit row, so
 * any change can be reviewed and rolled back. Publishing is human-only in policy.
 *
 * Later: when an experience opts into Roblox Configs sync, publishing would also PATCH the
 * Roblox draft and POST .../publish behind this same approval (Roblox Configs API, Beta).
 */
export class RemoteConfigsService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: ExperimentationAuthorizer,
    private readonly audit: AuditLogService,
    private readonly options: ServiceOptions = {},
  ) {}

  private now() {
    return this.options.clock?.() ?? new Date();
  }

  async list(
    ctx: MembershipContext,
    projectId: string,
    options: { includeArchived?: boolean } = {},
  ): Promise<RemoteConfigDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await requireProject(tx, orgId, projectId);
      const rows = await tx.remoteConfig.findMany({
        where: { orgId, projectId, ...(options.includeArchived ? {} : { status: 'ACTIVE' }) },
        include: INCLUDE,
        orderBy: { key: 'asc' },
        take: 500,
      });
      return this.toDtos(tx, orgId, projectId, rows);
    });
  }

  async get(ctx: MembershipContext, projectId: string, configId: string): Promise<RemoteConfigDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const row = await this.find(tx, orgId, projectId, configId);
      const [dto] = await this.toDtos(tx, orgId, projectId, [row]);
      return dto as RemoteConfigDto;
    });
  }

  async create(
    ctx: MembershipContext,
    projectId: string,
    input: SaveRemoteConfigRequest,
    request: RequestMeta,
  ): Promise<RemoteConfigDto> {
    await this.authorizer.assertAllowed(ctx, 'remote_config.publish', {}, request);
    const snapshot = snapshotOf(input);
    checkConfig(snapshot);
    const orgId = ctx.org.id;
    try {
      return await withTenant(this.db, orgId, async (tx) => {
        await requireProject(tx, orgId, projectId);
        await this.checkSegments(tx, orgId, projectId, snapshot, new Set());
        const id = uuidv7();
        await tx.remoteConfig.create({
          data: {
            id,
            orgId,
            projectId,
            key: snapshot.key,
            description: snapshot.description,
            valueType: snapshot.valueType,
            defaultValue: value(snapshot.defaultValue),
            constraints: json(snapshot.constraints),
            testValue: json(snapshot.testValue),
            version: 1,
            updatedById: ctx.membership.userId,
          },
        });
        await this.publish(tx, ctx, id, 1, snapshot, input.note, 'remote_config.created', request, {
          projectId,
          key: snapshot.key,
        });
        return this.load(tx, orgId, projectId, id);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('conflict', 'This experience already has a config with that key.');
      }
      throw error;
    }
  }

  async update(
    ctx: MembershipContext,
    projectId: string,
    configId: string,
    input: SaveRemoteConfigRequest,
    request: RequestMeta,
  ): Promise<RemoteConfigDto> {
    await this.authorizer.assertAllowed(ctx, 'remote_config.publish', {}, request);
    const snapshot = snapshotOf(input);
    checkConfig(snapshot);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, orgId, projectId, configId);
      if (existing.key !== snapshot.key) {
        throw new AppError(
          'validation_failed',
          'Games read configs by key, so the key cannot change. Create a new config instead.',
          [{ path: 'key', message: 'Cannot change' }],
        );
      }
      const version = await this.apply(tx, ctx, existing, snapshot);
      await this.publish(
        tx,
        ctx,
        existing.id,
        version,
        snapshot,
        input.note,
        'remote_config.updated',
        request,
        { projectId, key: existing.key, version },
      );
      return this.load(tx, orgId, projectId, existing.id);
    });
  }

  /** Publishes an earlier version's snapshot again, as a new version. */
  async rollback(
    ctx: MembershipContext,
    projectId: string,
    configId: string,
    targetVersion: number,
    request: RequestMeta,
  ): Promise<RemoteConfigDto> {
    await this.authorizer.assertAllowed(ctx, 'remote_config.publish', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, orgId, projectId, configId);
      const stored = await tx.remoteConfigVersion.findFirst({
        where: { orgId, configId: existing.id, version: targetVersion },
      });
      if (!stored) throw new AppError('not_found', 'That version does not exist.');
      const parsed = ConfigSnapshotSchema.safeParse(stored.snapshot);
      if (!parsed.success) throw new AppError('internal', 'That version could not be read.');
      const snapshot = { ...parsed.data, key: existing.key };
      checkConfig(snapshot);
      const version = await this.apply(tx, ctx, existing, snapshot);
      await this.publish(
        tx,
        ctx,
        existing.id,
        version,
        snapshot,
        `Rolled back to version ${targetVersion}`,
        'remote_config.rolled_back',
        request,
        { projectId, key: existing.key, version, restoredVersion: targetVersion },
      );
      return this.load(tx, orgId, projectId, existing.id);
    });
  }

  /** Stops serving the config: games fall back to the default in their own code. */
  async archive(
    ctx: MembershipContext,
    projectId: string,
    configId: string,
    request: RequestMeta,
  ): Promise<RemoteConfigDto> {
    await this.authorizer.assertAllowed(ctx, 'remote_config.publish', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await this.find(tx, orgId, projectId, configId);
      if (existing.status !== 'ARCHIVED') {
        await tx.remoteConfig.update({
          where: { id: existing.id },
          data: { status: 'ARCHIVED', updatedById: ctx.membership.userId },
        });
        await this.audit.record(
          {
            orgId,
            actor: userActor(ctx),
            action: 'remote_config.archived',
            targetType: 'remote_config',
            targetId: existing.id,
            metadata: { projectId, key: existing.key, version: existing.version },
            request,
          },
          tx,
        );
      }
      return this.load(tx, orgId, projectId, existing.id);
    });
  }

  async versions(
    ctx: MembershipContext,
    projectId: string,
    configId: string,
  ): Promise<RemoteConfigVersionDto[]> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const config = await this.find(tx, orgId, projectId, configId);
      const rows = await tx.remoteConfigVersion.findMany({
        where: { orgId, configId: config.id },
        orderBy: { version: 'desc' },
        take: 200,
      });
      const names = await userNames(
        tx,
        rows.map((r) => r.changedById),
      );
      return rows.map((r) => ({
        version: r.version,
        snapshot: r.snapshot,
        note: r.note,
        changedBy: names.get(r.changedById) ?? null,
        changedAt: r.changedAt.toISOString(),
      }));
    });
  }

  /** Writes the new state and rules, bumping the version only if nobody else did meanwhile. */
  private async apply(
    tx: TransactionClient,
    ctx: MembershipContext,
    existing: ConfigRow,
    snapshot: ConfigSnapshot,
  ): Promise<number> {
    const orgId = ctx.org.id;
    if (existing.status === 'ARCHIVED') {
      throw new AppError('conflict', 'Archived configs cannot be changed.');
    }
    // Segments already on this config stay usable even if archived since; new ones must be active.
    const kept = new Set(
      existing.rules.map((r) => r.segmentId).filter((id): id is string => id !== null),
    );
    await this.checkSegments(tx, orgId, existing.projectId, snapshot, kept);
    const version = existing.version + 1;
    const updated = await tx.remoteConfig.updateMany({
      where: { orgId, id: existing.id, version: existing.version },
      data: {
        description: snapshot.description,
        valueType: snapshot.valueType,
        defaultValue: value(snapshot.defaultValue),
        constraints: json(snapshot.constraints),
        testValue: json(snapshot.testValue),
        version,
        updatedById: ctx.membership.userId,
      },
    });
    if (updated.count !== 1) {
      throw new AppError('conflict', 'Someone else published this config meanwhile. Reload it.');
    }
    await tx.remoteConfigRule.deleteMany({ where: { orgId, configId: existing.id } });
    return version;
  }

  /** Rules (priority 0..n), the version snapshot and the audit row, in the caller's transaction. */
  private async publish(
    tx: TransactionClient,
    ctx: MembershipContext,
    configId: string,
    version: number,
    snapshot: ConfigSnapshot,
    note: string | null,
    action: AuditAction,
    request: RequestMeta,
    metadata: Record<string, string | number | boolean | null>,
  ) {
    const orgId = ctx.org.id;
    if (snapshot.rules.length > 0) {
      await tx.remoteConfigRule.createMany({
        data: snapshot.rules.map((rule, priority) => ({
          id: uuidv7(),
          orgId,
          configId,
          priority,
          segmentId: rule.segmentId,
          rolloutPercent: rule.rolloutPercent,
          value: value(rule.value),
          startsAt: rule.startsAt ? new Date(rule.startsAt) : null,
          endsAt: rule.endsAt ? new Date(rule.endsAt) : null,
          enabled: rule.enabled,
        })),
      });
    }
    await tx.remoteConfigVersion.create({
      data: {
        id: uuidv7(),
        orgId,
        configId,
        version,
        snapshot: snapshot as Prisma.InputJsonValue,
        note,
        changedById: ctx.membership.userId,
        changedAt: this.now(),
      },
    });
    await this.audit.record(
      {
        orgId,
        actor: userActor(ctx),
        action,
        targetType: 'remote_config',
        targetId: configId,
        metadata: { ...metadata, rules: snapshot.rules.length },
        request,
      },
      tx,
    );
  }

  private async checkSegments(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    snapshot: ConfigSnapshot,
    alreadyUsed: Set<string>,
  ) {
    for (const [i, rule] of snapshot.rules.entries()) {
      if (!rule.segmentId) continue;
      if (alreadyUsed.has(rule.segmentId)) {
        const exists = await tx.segment.findFirst({
          where: { orgId, projectId, id: rule.segmentId },
          select: { id: true },
        });
        if (exists) continue;
      }
      await requireUsableSegment(tx, orgId, projectId, rule.segmentId, `rules.${i}.segmentId`);
    }
  }

  private async find(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    configId: string,
  ): Promise<ConfigRow> {
    await requireProject(tx, orgId, projectId);
    const row = await tx.remoteConfig.findFirst({
      where: { orgId, projectId, id: configId },
      include: INCLUDE,
    });
    if (!row) throw new AppError('not_found', NOT_FOUND);
    return row;
  }

  private async load(tx: TransactionClient, orgId: string, projectId: string, id: string) {
    const row = await this.find(tx, orgId, projectId, id);
    const [dto] = await this.toDtos(tx, orgId, projectId, [row]);
    return dto as RemoteConfigDto;
  }

  private async toDtos(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    rows: ConfigRow[],
  ): Promise<RemoteConfigDto[]> {
    if (rows.length === 0) return [];
    const now = this.now();
    const running = await tx.experiment.findMany({
      where: { orgId, projectId, status: 'RUNNING', key: { in: rows.map((r) => r.key) } },
      select: { id: true, name: true, key: true },
    });
    const overrides = new Map(running.map((e) => [e.key, { id: e.id, name: e.name }]));
    return rows.map((row) => ({
      id: row.id,
      key: row.key,
      description: row.description,
      valueType: row.valueType,
      defaultValue: row.defaultValue,
      constraints: (row.constraints ?? null) as ConfigConstraints | null,
      testValue: row.testValue ?? null,
      status: row.status,
      version: row.version,
      rules: row.rules.map((rule) => ({
        id: rule.id,
        priority: rule.priority,
        segment: rule.segment,
        rolloutPercent: rule.rolloutPercent,
        value: rule.value,
        startsAt: rule.startsAt?.toISOString() ?? null,
        endsAt: rule.endsAt?.toISOString() ?? null,
        enabled: rule.enabled,
        active: row.status === 'ACTIVE' && ruleActive(rule, now),
      })),
      overriddenBy: overrides.get(row.key) ?? null,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }
}
