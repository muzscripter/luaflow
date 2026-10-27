import { randomBytes, randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { OrgsService } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { AnalyticsMaintenance } from './maintenance.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required for integration tests');
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
const orgs = new OrgsService(db, audit, { send: () => Promise.resolve() });
const request = { ipAddress: '198.51.100.7', userAgent: 'vitest', requestId: 'maintenance' };
const NOW = new Date();
const DAY = 86_400_000;
const maintenance = new AnalyticsMaintenance(db, audit, { clock: () => NOW });

afterAll(async () => {
  await db.$disconnect();
});

async function workspace() {
  const owner = await db.user.create({
    data: { id: uuidv7(), email: `m-${randomUUID()}@example.com`, displayName: 'Owner' },
  });
  const created = await orgs.createOrg(
    owner,
    { name: 'Upkeep', slug: `m-${randomUUID().slice(0, 12)}` },
    request,
  );
  const orgId = created.org.id;
  const projectId = uuidv7();
  await withTenant(db, orgId, (tx) =>
    tx.project.create({ data: { id: projectId, orgId, name: 'Obby', createdById: owner.id } }),
  );
  return { orgId, projectId, ownerId: owner.id };
}

function experiment(orgId: string, projectId: string, ownerId: string, fields: object) {
  const id = uuidv7();
  return withTenant(db, orgId, async (tx) => {
    await tx.experiment.create({
      data: {
        id,
        orgId,
        projectId,
        key: `k_${randomUUID().slice(0, 8)}`,
        name: 'Test',
        primaryMetric: 'd1_retention',
        createdById: ownerId,
        ...fields,
      },
    });
    for (const [i, key] of ['control', 'b'].entries()) {
      await tx.experimentVariant.create({
        data: {
          id: uuidv7(),
          orgId,
          experimentId: id,
          key,
          name: key,
          isControl: i === 0,
          allocation: 50,
          value: i,
        },
      });
    }
    return id;
  });
}

describe('analytics maintenance', () => {
  it('starts approved schedules, completes ended tests and purges old raw events', async () => {
    const { orgId, projectId, ownerId } = await workspace();
    const due = await experiment(orgId, projectId, ownerId, {
      status: 'SCHEDULED',
      plannedStartAt: new Date(NOW.getTime() - 60_000),
      plannedEndAt: new Date(NOW.getTime() + 14 * DAY),
      approvedById: ownerId,
      approvedAt: new Date(NOW.getTime() - DAY),
    });
    const later = await experiment(orgId, projectId, ownerId, {
      status: 'SCHEDULED',
      plannedStartAt: new Date(NOW.getTime() + DAY),
      approvedById: ownerId,
    });
    const ended = await experiment(orgId, projectId, ownerId, {
      status: 'RUNNING',
      startedAt: new Date(NOW.getTime() - 20 * DAY),
      plannedEndAt: new Date(NOW.getTime() - DAY),
    });
    await withTenant(db, orgId, async (tx) => {
      await tx.analyticsSettings.create({
        data: {
          orgId,
          projectId,
          playerSalt: randomBytes(32),
          rawRetentionDays: 30,
          firstEventAt: new Date(NOW.getTime() - 60 * DAY),
        },
      });
      await tx.analyticsEvent.createMany({
        data: [45, 31, 2].map((days) => ({
          id: uuidv7(),
          orgId,
          projectId,
          environment: 'LIVE' as const,
          eventKey: randomUUID(),
          category: 'design',
          name: 'Quest:Done',
          occurredAt: new Date(NOW.getTime() - days * DAY),
        })),
      });
    });

    const result = await maintenance.run({ orgIds: [orgId] });
    expect(result).toMatchObject({
      experimentsStarted: 1,
      experimentsCompleted: 1,
      eventsPurged: 2,
      feedbackPurged: 0,
    });
    const rows = await withTenant(db, orgId, (tx) =>
      tx.experiment.findMany({
        where: { orgId },
        select: { id: true, status: true, endedAt: true },
      }),
    );
    const status = Object.fromEntries(rows.map((r) => [r.id, r.status]));
    expect(status).toEqual({ [due]: 'RUNNING', [later]: 'SCHEDULED', [ended]: 'COMPLETED' });
    const remaining = await withTenant(db, orgId, (tx) =>
      tx.analyticsEvent.count({ where: { orgId, projectId } }),
    );
    expect(remaining).toBe(1);
    const audits = await withTenant(db, orgId, (tx) =>
      tx.auditLog.findMany({
        where: { orgId, action: { in: ['experiment.started', 'experiment.stopped'] } },
        select: { action: true, actorType: true },
      }),
    );
    expect(audits).toHaveLength(2);
    expect(audits.every((a) => a.actorType === 'SYSTEM')).toBe(true);

    expect(await maintenance.run({ orgIds: [orgId] })).toMatchObject({
      experimentsStarted: 0,
      experimentsCompleted: 0,
      eventsPurged: 0,
      feedbackPurged: 0,
    });
  });
});
