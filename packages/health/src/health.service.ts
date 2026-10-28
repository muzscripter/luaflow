import type { RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type HealthAlertDto,
  type HealthAvailabilityDto,
  type HealthChartDto,
  type HealthOverviewDto,
  type HealthReportDto,
} from '@luaflow/contracts';
import {
  RobloxApiError,
  type AccessCredential,
  type MetricQuery,
  type MetricSeries,
  type RobloxPort,
} from '@luaflow/connections';
import {
  withTenant,
  type DatabaseClient,
  type HealthReport,
  type TransactionClient,
} from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import type { Action, AuthorizationRequest } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import { analyzeHealth, type HealthData } from './analyze.js';

export interface HealthAuthorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

export interface HealthCredentials {
  getAccessCredential(orgId: string, connectionId: string): Promise<AccessCredential>;
}

export interface HealthScheduler {
  scheduleRefresh(
    orgId: string,
    projectId: string,
    reportId: string,
    requestedById: string | null,
  ): Promise<void>;
}

export interface HealthServiceOptions {
  roblox: RobloxPort | null;
  credentials: HealthCredentials | null;
  scheduler: HealthScheduler;
  clock?: () => Date;
}

/** Roblox is busy or unreachable; the job runner should try again later. */
export class HealthUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'HealthUnavailableError';
  }
}

const DAY = 86_400_000;
/** A fresh report is reused instead of asking Roblox again. */
const REUSE_WINDOW_MS = 10 * 60_000;

export class HealthService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: HealthAuthorizer,
    private readonly options: HealthServiceOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async overview(ctx: MembershipContext, projectId: string): Promise<HealthOverviewDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const { availability } = await analyticsAvailability(tx, orgId, projectId);
      const latest = await tx.healthReport.findFirst({
        where: { orgId, projectId },
        orderBy: { createdAt: 'desc' },
      });
      return { availability, report: latest ? toDto(latest) : null };
    });
  }

  async refresh(
    ctx: MembershipContext,
    projectId: string,
    request: RequestMeta,
  ): Promise<HealthReportDto> {
    await this.authorizer.assertAllowed(ctx, 'health.refresh', {}, request);
    const orgId = ctx.org.id;
    const now = this.clock();
    const created = await withTenant(this.db, orgId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`health:${projectId}`}, 0))`;
      const { availability, connectionId } = await analyticsAvailability(tx, orgId, projectId);
      if (availability.state !== 'ready' || !connectionId) {
        throw new AppError('conflict', availability.detail);
      }
      const latest = await tx.healthReport.findFirst({
        where: { orgId, projectId },
        orderBy: { createdAt: 'desc' },
      });
      if (
        latest &&
        (latest.status === 'QUEUED' ||
          latest.status === 'RUNNING' ||
          (latest.status === 'SUCCEEDED' &&
            now.getTime() - latest.createdAt.getTime() < REUSE_WINDOW_MS))
      ) {
        return { report: latest, isNew: false };
      }
      const report = await tx.healthReport.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          connectionId,
          requestedById: ctx.membership.userId,
          createdAt: now,
        },
      });
      return { report, isNew: true };
    });
    if (created.isNew) {
      await this.options.scheduler.scheduleRefresh(
        orgId,
        projectId,
        created.report.id,
        ctx.membership.userId,
      );
    }
    return toDto(created.report);
  }

  /** Worker entry point. Reads Roblox analytics and stores the checks' results. */
  async execute(orgId: string, reportId: string, { lastAttempt }: { lastAttempt: boolean }) {
    const { roblox, credentials } = this.options;
    const claimed = await withTenant(this.db, orgId, async (tx) => {
      const report = await tx.healthReport.findFirst({ where: { orgId, id: reportId } });
      if (!report || report.status === 'SUCCEEDED' || report.status === 'CANCELLED') {
        return null;
      }
      const project = await tx.project.findFirst({
        where: { orgId, id: report.projectId, deletedAt: null },
      });
      await tx.healthReport.update({ where: { id: report.id }, data: { status: 'RUNNING' } });
      return { report, universeId: project?.robloxUniverseId?.toString() ?? null };
    });
    if (!claimed) {
      return;
    }
    const fail = (message: string) =>
      this.finish(orgId, reportId, { status: 'FAILED', errorMessage: message });
    if (!roblox || !credentials) {
      await fail('Roblox is not configured on this server.');
      return;
    }
    if (!claimed.universeId || !claimed.report.connectionId) {
      await fail('Link this experience to its Roblox universe and connect Roblox first.');
      return;
    }
    const universeId = claimed.universeId;
    let connectionIsMock: boolean;
    let data: HealthData;
    const gaps: string[] = [];
    try {
      const connection = await withTenant(this.db, orgId, (tx) =>
        tx.connection.findFirst({ where: { orgId, id: claimed.report.connectionId ?? '' } }),
      );
      connectionIsMock = connection?.isMock ?? false;
      const credential = await credentials.getAccessCredential(orgId, claimed.report.connectionId);
      const end = this.clock();
      const since = (days: number) => new Date(end.getTime() - days * DAY);
      const read = async (label: string, query: MetricQuery): Promise<MetricSeries[] | null> => {
        try {
          return await credential.use((c) => roblox.queryMetric(c, universeId, query));
        } catch (error) {
          if (error instanceof RobloxApiError && (error.status === 401 || error.status === 403)) {
            throw new AppError(
              'conflict',
              'Roblox refused the analytics request. Reconnect Roblox with the universe.analytics:read permission for this experience.',
            );
          }
          if (error instanceof RobloxApiError && (error.status === 429 || error.status >= 500)) {
            throw new HealthUnavailableError(error.message, { cause: error });
          }
          gaps.push(`${label} could not be read from Roblox.`);
          return null;
        }
      };
      data = {
        crashByVersion: await read('Crash rate by place version', {
          metric: 'ClientCrashRate15m',
          granularity: 'OneHour',
          startTime: since(7),
          endTime: end,
          breakdown: ['PlaceVersion'],
        }),
        crashDaily: await read('Daily crash rate', {
          metric: 'ClientCrashRate15m',
          granularity: 'OneDay',
          startTime: since(14),
          endTime: end,
        }),
        memoryByAge: await read('Server memory by server age', {
          metric: 'MemoryUsageAvg',
          granularity: 'None',
          startTime: since(7),
          endTime: end,
          breakdown: ['ServerAgeBucket'],
        }),
        oomDaily: await read('Out-of-memory exits', {
          metric: 'OomUnexpectedExits',
          granularity: 'OneDay',
          startTime: since(14),
          endTime: end,
        }),
        serverCrashDaily: await read('Server crashes', {
          metric: 'ServerCrashCount',
          granularity: 'OneDay',
          startTime: since(14),
          endTime: end,
        }),
        fpsDaily: await read('Server frame rate', {
          metric: 'ServerFrameRateAvg',
          granularity: 'OneDay',
          startTime: since(14),
          endTime: end,
        }),
        playersDaily: await read('Peak concurrent players', {
          metric: 'PeakConcurrentPlayers',
          granularity: 'OneDay',
          startTime: since(14),
          endTime: end,
        }),
      };
    } catch (error) {
      if (error instanceof HealthUnavailableError && !lastAttempt) {
        await withTenant(this.db, orgId, (tx) =>
          tx.healthReport.update({ where: { id: reportId }, data: { status: 'QUEUED' } }),
        );
        throw error;
      }
      const message =
        error instanceof AppError || error instanceof HealthUnavailableError
          ? error.message
          : 'Roblox analytics could not be read. Try again later.';
      await fail(message);
      if (error instanceof AppError || error instanceof HealthUnavailableError) {
        return;
      }
      throw error;
    }
    const result = analyzeHealth(data);
    await this.finish(orgId, reportId, {
      status: 'SUCCEEDED',
      isMock: connectionIsMock || roblox.isMock,
      alerts: result.alerts,
      charts: result.charts,
      gaps: [...gaps, ...result.gaps],
    });
  }

  private async finish(
    orgId: string,
    reportId: string,
    outcome: {
      status: 'SUCCEEDED' | 'FAILED';
      isMock?: boolean;
      alerts?: HealthAlertDto[];
      charts?: HealthChartDto[];
      gaps?: string[];
      errorMessage?: string;
    },
  ) {
    await withTenant(this.db, orgId, (tx) =>
      tx.healthReport.update({
        where: { id: reportId },
        data: {
          status: outcome.status,
          isMock: outcome.isMock ?? false,
          alerts: outcome.alerts ?? [],
          charts: outcome.charts ?? [],
          gaps: (outcome.gaps ?? []).map((g) => g.slice(0, 300)),
          errorMessage: outcome.errorMessage?.slice(0, 500) ?? null,
          finishedAt: this.clock(),
        },
      }),
    );
  }
}

/** Whether an experience can read Roblox analytics, and through which connection. */
export async function analyticsAvailability(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
): Promise<{ availability: HealthAvailabilityDto; connectionId: string | null }> {
  const project = await tx.project.findFirst({
    where: { orgId, id: projectId, deletedAt: null },
  });
  if (!project) {
    throw new AppError('not_found', 'Experience not found.');
  }
  if (project.robloxUniverseId === null) {
    return {
      connectionId: null,
      availability: {
        state: 'needs_universe',
        detail: 'Add the Roblox universe ID in this experience’s settings to read its analytics.',
      },
    };
  }
  const capability = await tx.capabilityStatus.findFirst({
    where: { orgId, projectId, capability: 'ANALYTICS_READ', state: 'AVAILABLE' },
    orderBy: { checkedAt: 'desc' },
  });
  if (capability) {
    return {
      connectionId: capability.connectionId,
      availability: {
        state: 'ready',
        detail: 'shipLua can read this experience’s analytics from Roblox.',
      },
    };
  }
  const linked = await tx.projectConnection.count({ where: { orgId, projectId } });
  return {
    connectionId: null,
    availability:
      linked > 0
        ? {
            state: 'needs_scope',
            detail:
              'The linked Roblox connection cannot read analytics. Reconnect it with the analytics permission.',
          }
        : {
            state: 'needs_connection',
            detail: 'Connect Roblox in Integrations and link it to this experience.',
          },
  };
}

function toDto(row: HealthReport): HealthReportDto {
  return {
    id: row.id,
    projectId: row.projectId,
    status: row.status,
    isMock: row.isMock,
    alerts: (row.alerts as HealthAlertDto[] | null) ?? [],
    charts: (row.charts as HealthChartDto[] | null) ?? [],
    gaps: row.gaps,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}
