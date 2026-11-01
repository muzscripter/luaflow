import { randomBytes, randomUUID } from 'node:crypto';
import { ModelUnavailableError } from '@luaflow/assistant';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { parseLuauFiles, runAudit } from '@luaflow/guardian';
import { OrgsService } from '@luaflow/orgs';
import { EnvelopeEncryptor, LocalDevKms, uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { MockReviewModel, type ReviewModel, type ReviewRequest } from './model.js';
import { ReviewService, SOURCE_TTL_MS } from './review.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
const orgs = new OrgsService(db, audit, { send: () => Promise.resolve() });
const request = { ipAddress: '198.51.100.4', userAgent: 'vitest', requestId: 'review' };
const encryptor = new EnvelopeEncryptor(
  new LocalDevKms(randomBytes(32).toString('base64'), 'test'),
);

const SECRET_LINE = 'local MARKER = "only-in-the-source-7f3a"';
const SHOP = `local Remote = game.ReplicatedStorage.Buy
${SECRET_LINE}
Remote.OnServerEvent:Connect(function(player, price)
	player.leaderstats.Coins.Value -= price
end)
`;
const snapshot = parseLuauFiles([{ path: 'src/server/Shop.server.luau', content: SHOP }]);
const report = runAudit(snapshot);

let busy = false;
const mock = new MockReviewModel();
const model: ReviewModel = {
  isMock: true,
  model: 'demo',
  review: (r: ReviewRequest) =>
    busy ? Promise.reject(new ModelUnavailableError()) : mock.review(r),
  suggestFixes: (r: ReviewRequest) => mock.suggestFixes(r),
};
const scheduled: string[] = [];
let now = new Date();
const service = new ReviewService(db, audit, orgs, {
  model,
  encryptor,
  monthlyLimit: 3,
  clock: () => now,
  scheduler: {
    scheduleReview: (_o, _p, id) => {
      scheduled.push(id);
      return Promise.resolve();
    },
  },
});

afterAll(async () => {
  await db.$disconnect();
});

async function workspace() {
  const user = await db.user.create({
    data: { id: uuidv7(), email: `r-${randomUUID()}@example.com`, displayName: 'Owner' },
  });
  const created = await orgs.createOrg(
    user,
    { name: 'Review', slug: `r-${randomUUID().slice(0, 12)}` },
    request,
  );
  const ctx = await orgs.getMembershipContext(created.org.id, user.id);
  const orgId = ctx.org.id;
  const projectId = uuidv7();
  await withTenant(db, orgId, (tx) =>
    tx.project.create({ data: { id: projectId, orgId, name: 'Shop', createdById: user.id } }),
  );
  return { ctx, user, orgId, projectId };
}

async function auditRun(orgId: string, projectId: string) {
  const id = uuidv7();
  await withTenant(db, orgId, (tx) =>
    tx.auditRun.create({
      data: {
        id,
        orgId,
        projectId,
        trigger: 'MANUAL',
        status: 'SUCCEEDED',
        ruleSetVersion: 'test',
      },
    }),
  );
  return id;
}

const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'resolved',
    (error: unknown) => (error instanceof AppError ? error.code : String(error)),
  );

describe('AI review', () => {
  it('refuses a plan without hosted AI before using a free review, and stores nothing', async () => {
    const w = await workspace();
    const runId = await auditRun(w.orgId, w.projectId);
    let consumed = 0;
    const refusing = new ReviewService(db, audit, orgs, {
      model,
      encryptor,
      clock: () => now,
      scheduler: { scheduleReview: () => Promise.resolve() },
      meter: {
        assertHostedAi: () =>
          Promise.reject(new AppError('plan_limit_reached', 'Individual has no hosted AI.')),
        reserve: () => Promise.resolve(),
        settle: () => Promise.resolve({ credits: 0 }),
        release: () => Promise.resolve(),
      },
      freeAudit: {
        tryConsume: () => {
          consumed += 1;
          return Promise.resolve(true);
        },
        refund: () => Promise.resolve(),
        balance: () => Promise.resolve({ remaining: 2, granted: 2 }),
      },
    });
    const input = {
      projectId: w.projectId,
      auditRunId: runId,
      scripts: snapshot.scripts,
      findings: report.findings,
    };
    expect(await code(refusing.request(w.ctx, input, request))).toBe('plan_limit_reached');
    expect(consumed).toBe(0);
    expect(
      await withTenant(db, w.orgId, (tx) => tx.aiReview.count({ where: { orgId: w.orgId } })),
    ).toBe(0);
  });

  it('seals the scripts, reviews them, then erases them', async () => {
    const w = await workspace();
    const runId = await auditRun(w.orgId, w.projectId);
    await service.assertCanRequest(w.ctx, request);
    const queued = await service.request(
      w.ctx,
      {
        projectId: w.projectId,
        auditRunId: runId,
        scripts: snapshot.scripts,
        findings: report.findings,
      },
      request,
    );
    expect(queued.status).toBe('QUEUED');
    expect(scheduled).toContain(queued.id);
    const stored = await withTenant(db, w.orgId, (tx) =>
      tx.aiReview.findFirstOrThrow({ where: { id: queued.id } }),
    );
    expect(stored.sealedSource).not.toBeNull();
    expect(Buffer.from(stored.sealedSource ?? []).toString('latin1')).not.toContain(
      'only-in-the-source',
    );

    await service.execute(w.orgId, queued.id, { lastAttempt: false });
    const done = await service.overview(w.ctx, w.projectId, runId);
    expect(done.review?.status).toBe('SUCCEEDED');
    expect(done.review?.isMock).toBe(true);
    expect(done.review?.findings[0]?.scriptPath).toBe(snapshot.scripts[0]?.path);
    const erased = await withTenant(db, w.orgId, (tx) =>
      tx.aiReview.findFirstOrThrow({ where: { id: queued.id } }),
    );
    expect(erased.sealedSource).toBeNull();
    expect(erased.sourceErasedAt).not.toBeNull();
  });

  it('puts a busy review back in the queue and gives up on the last try', async () => {
    const w = await workspace();
    const runId = await auditRun(w.orgId, w.projectId);
    const queued = await service.request(
      w.ctx,
      { projectId: w.projectId, auditRunId: runId, scripts: snapshot.scripts, findings: [] },
      request,
    );
    busy = true;
    try {
      await expect(
        service.execute(w.orgId, queued.id, { lastAttempt: false }),
      ).rejects.toBeInstanceOf(ModelUnavailableError);
      expect((await service.overview(w.ctx, w.projectId, runId)).review?.status).toBe('QUEUED');
      await service.execute(w.orgId, queued.id, { lastAttempt: true });
    } finally {
      busy = false;
    }
    const failed = await withTenant(db, w.orgId, (tx) =>
      tx.aiReview.findFirstOrThrow({ where: { id: queued.id } }),
    );
    expect(failed.status).toBe('FAILED');
    expect(failed.sealedSource).toBeNull();
  });

  it('enforces the monthly limit, roles and workspace walls', async () => {
    const w = await workspace();
    for (let i = 0; i < 3; i++) {
      const runId = await auditRun(w.orgId, w.projectId);
      await service.request(
        w.ctx,
        { projectId: w.projectId, auditRunId: runId, scripts: snapshot.scripts, findings: [] },
        request,
      );
    }
    expect(await code(service.assertCanRequest(w.ctx, request))).toBe('plan_limit_reached');

    const other = await workspace();
    const runId = await auditRun(w.orgId, w.projectId);
    expect((await service.overview(other.ctx, w.projectId, runId)).review).toBeNull();
    await db.membership.updateMany({ where: { orgId: other.orgId }, data: { role: 'VIEWER' } });
    const viewer = await orgs.getMembershipContext(other.orgId, other.user.id);
    expect(await code(service.assertCanRequest(viewer, request))).toBe('forbidden');
  });

  it('erases scripts of reviews that never ran', async () => {
    const w = await workspace();
    const runId = await auditRun(w.orgId, w.projectId);
    const queued = await service.request(
      w.ctx,
      { projectId: w.projectId, auditRunId: runId, scripts: snapshot.scripts, findings: [] },
      request,
    );
    expect(
      await service.eraseExpired(w.orgId, new Date(now.getTime() + SOURCE_TTL_MS + 1000)),
    ).toBe(1);
    const row = await withTenant(db, w.orgId, (tx) =>
      tx.aiReview.findFirstOrThrow({ where: { id: queued.id } }),
    );
    expect(row.status).toBe('FAILED');
    expect(row.sealedSource).toBeNull();
    now = new Date();
  });

  it('refuses a finished review that still holds scripts', async () => {
    const w = await workspace();
    const runId = await auditRun(w.orgId, w.projectId);
    await expect(
      withTenant(db, w.orgId, (tx) =>
        tx.aiReview.create({
          data: {
            id: uuidv7(),
            orgId: w.orgId,
            projectId: w.projectId,
            auditRunId: runId,
            status: 'SUCCEEDED',
            scriptCount: 1,
            sealedSource: new Uint8Array([1, 2, 3]),
          },
        }),
      ),
    ).rejects.toThrow();
  });
});
