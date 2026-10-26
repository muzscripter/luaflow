import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import {
  AccessCredential,
  MockRobloxAdapter,
  RobloxApiError,
  type MetricQuery,
  type MetricSeries,
  type RobloxPort,
} from '@luaflow/connections';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { OrgsService } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { HealthService, HealthUnavailableError } from './health.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
const orgs = new OrgsService(db, audit, { send: () => Promise.resolve() });
const request = { ipAddress: '198.51.100.3', userAgent: 'vitest', requestId: 'health' };

const mock = new MockRobloxAdapter('http://localhost/cb', 'test');
let failWith: Error | null = null;
const queries: MetricQuery[] = [];
const roblox: RobloxPort = Object.assign(Object.create(mock) as RobloxPort, {
  isMock: false,
  queryMetric: (c: never, universeId: string, query: MetricQuery): Promise<MetricSeries[]> => {
    queries.push(query);
    if (failWith) {
      return Promise.reject(failWith);
    }
    return mock.queryMetric(c, universeId, query);
  },
});
const scheduled: string[] = [];
const service = new HealthService(db, orgs, {
  roblox,
  credentials: {
    getAccessCredential: (_orgId, connectionId) =>
      Promise.resolve(new AccessCredential({ kind: 'api_key', apiKey: 'k' }, connectionId)),
  },
  scheduler: {
    scheduleRefresh: (_o, _p, reportId) => {
      scheduled.push(reportId);
      return Promise.resolve();
    },
  },
});

afterAll(async () => {
  await db.$disconnect();
});

async function workspace({ universe = true, connected = true, analytics = true } = {}) {
  const user = await db.user.create({
    data: { id: uuidv7(), email: `h-${randomUUID()}@example.com`, displayName: 'Owner' },
  });
  const created = await orgs.createOrg(
    user,
    { name: 'Health', slug: `h-${randomUUID().slice(0, 12)}` },
    request,
  );
  const ctx = await orgs.getMembershipContext(created.org.id, user.id);
  const orgId = ctx.org.id;
  const projectId = uuidv7();
  await withTenant(db, orgId, async (tx) => {
    await tx.project.create({
      data: {
        id: projectId,
        orgId,
        name: 'Tycoon',
        createdById: user.id,
        robloxUniverseId: universe ? BigInt(Math.floor(Math.random() * 1e9)) : null,
      },
    });
    if (!connected) return;
    const connectionId = uuidv7();
    await tx.connection.create({
      data: {
        id: connectionId,
        orgId,
        method: 'ROBLOX_API_KEY',
        label: 'Key',
        createdById: user.id,
        isMock: true,
      },
    });
    await tx.projectConnection.create({ data: { orgId, projectId, connectionId } });
    await tx.capabilityStatus.create({
      data: {
        id: uuidv7(),
        orgId,
        projectId,
        connectionId,
        capability: 'ANALYTICS_READ',
        state: analytics ? 'AVAILABLE' : 'MISSING_SCOPE',
        checkedAt: new Date(),
      },
    });
  });
  return { ctx, projectId };
}

const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'resolved',
    (error: unknown) => (error instanceof AppError ? error.code : String(error)),
  );

describe('game health', () => {
  it('says what is missing before it can read analytics', async () => {
    const a = await workspace({ universe: false });
    expect((await service.overview(a.ctx, a.projectId)).availability.state).toBe('needs_universe');
    const b = await workspace({ connected: false });
    expect((await service.overview(b.ctx, b.projectId)).availability.state).toBe(
      'needs_connection',
    );
    const c = await workspace({ analytics: false });
    expect((await service.overview(c.ctx, c.projectId)).availability.state).toBe('needs_scope');
    expect(await code(service.refresh(c.ctx, c.projectId, request))).toBe('conflict');
  });

  it('reads analytics in the worker, raises alerts and labels demo data', async () => {
    const { ctx, projectId } = await workspace();
    const report = await service.refresh(ctx, projectId, request);
    expect(report.status).toBe('QUEUED');
    expect(scheduled).toContain(report.id);
    // A second click while it runs reuses the same report.
    expect((await service.refresh(ctx, projectId, request)).id).toBe(report.id);

    await service.execute(ctx.org.id, report.id, { lastAttempt: false });
    const { report: done } = await service.overview(ctx, projectId);
    expect(done?.status).toBe('SUCCEEDED');
    expect(done?.isMock).toBe(true); // the connection is a mock one
    expect(done?.alerts.map((a) => a.check)).toEqual(
      expect.arrayContaining(['crash-rate-new-version', 'server-memory-grows', 'oom-exits-rising']),
    );
    expect(done?.charts.map((c) => c.id)).toContain('memory-by-age');
    expect(
      queries.some((q) => q.metric === 'MemoryUsageAvg' && q.breakdown?.[0] === 'ServerAgeBucket'),
    ).toBe(true);
  });

  it('retries when Roblox is busy, and fails clearly when access is refused', async () => {
    const { ctx, projectId } = await workspace();
    const report = await service.refresh(ctx, projectId, request);
    failWith = new RobloxApiError(429, 'http_429', 'busy');
    await expect(
      service.execute(ctx.org.id, report.id, { lastAttempt: false }),
    ).rejects.toBeInstanceOf(HealthUnavailableError);
    expect((await service.overview(ctx, projectId)).report?.status).toBe('QUEUED');
    failWith = new RobloxApiError(403, 'http_403', 'no');
    await service.execute(ctx.org.id, report.id, { lastAttempt: false });
    const failed = (await service.overview(ctx, projectId)).report;
    expect(failed?.status).toBe('FAILED');
    expect(failed?.errorMessage).toContain('universe.analytics:read');
    failWith = null;
  });

  it('keeps reports inside their workspace and checks roles', async () => {
    const a = await workspace();
    const b = await workspace();
    expect(await code(service.overview(b.ctx, a.projectId))).toBe('not_found');
    const viewer = await db.user.create({
      data: { id: uuidv7(), email: `v-${randomUUID()}@example.com`, displayName: 'Viewer' },
    });
    await db.membership.create({
      data: { id: uuidv7(), orgId: a.ctx.org.id, userId: viewer.id, role: 'VIEWER' },
    });
    const vctx = await orgs.getMembershipContext(a.ctx.org.id, viewer.id);
    expect((await service.overview(vctx, a.projectId)).availability.state).toBe('ready');
    expect(await code(service.refresh(vctx, a.projectId, request))).toBe('forbidden');
  });
});
