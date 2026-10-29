import { randomUUID } from 'node:crypto';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { CreditsService } from './credits.js';
import { assertProjectRoom } from './plan-policy.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for integration tests');
const db = createPrismaClient({ databaseUrl: process.env.DATABASE_URL });
afterAll(() => db.$disconnect());

describe('plan limits across transactions', () => {
  it('allows only one of two concurrent Free funnel creations', async () => {
    const orgId = uuidv7();
    const userId = uuidv7();
    const projectId = uuidv7();
    await db.user.create({
      data: { id: userId, email: `${randomUUID()}@example.test`, displayName: 'Quota test' },
    });
    await db.organization.create({
      data: { id: orgId, slug: `limits-${randomUUID().slice(0, 12)}`, name: 'Limits' },
    });
    await withTenant(db, orgId, (tx) =>
      tx.project.create({ data: { id: projectId, orgId, name: 'Game', createdById: userId } }),
    );
    const create = () =>
      withTenant(db, orgId, async (tx) => {
        await assertProjectRoom(tx, orgId, projectId, 'funnel');
        return tx.savedAnalysis.create({
          data: {
            id: uuidv7(),
            orgId,
            projectId,
            kind: 'FUNNEL',
            name: 'Funnel',
            definition: {},
            visibility: 'STUDIO',
            createdById: userId,
          },
        });
      });
    const results = await Promise.allSettled([create(), create()]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (result) => result.status === 'rejected',
    ) as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ code: 'plan_limit_reached' });
  });

  it('counts successful messages even when the mock provider costs zero credits', async () => {
    const orgId = uuidv7();
    await db.organization.create({
      data: { id: orgId, slug: `messages-${randomUUID().slice(0, 10)}`, name: 'Messages' },
    });
    const meter = new CreditsService(db, { setupCredits: false });
    for (let i = 0; i < 30; i++) {
      await withTenant(db, orgId, async (tx) => {
        const refId = uuidv7();
        await meter.reserve(tx, orgId, { purpose: 'conversation', refId });
        await meter.settle(tx, orgId, {
          purpose: 'conversation',
          refId,
          usage: { provider: 'mock', model: 'mock', inputTokens: 0, outputTokens: 0 },
        });
      });
    }
    await expect(
      withTenant(db, orgId, (tx) =>
        meter.reserve(tx, orgId, { purpose: 'conversation', refId: uuidv7() }),
      ),
    ).rejects.toMatchObject({ code: 'plan_limit_reached' });
  });
});
