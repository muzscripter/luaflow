import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant, type User } from '@luaflow/db';
import { brokenShop, buildPlaceXml, healthyShop } from '@luaflow/guardian/testing';
import { OrgsService, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { AuditsService } from './audits.service.js';
import { ProjectsService } from './projects.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const auditLog = new AuditLogService(db);
const orgs = new OrgsService(db, auditLog, { send: () => Promise.resolve() });
const projects = new ProjectsService(db, auditLog, orgs, { maxProjectsPerOrg: 3 });
const audits = new AuditsService(db, auditLog, orgs, projects);
const request = { requestId: 'test' };

afterAll(async () => {
  await db.$disconnect();
});

async function makeUser(): Promise<User> {
  return db.user.create({
    data: { id: uuidv7(), email: `p-${randomUUID()}@example.com`, displayName: 'Dev' },
  });
}

async function workspace(): Promise<{ ctx: MembershipContext; user: User }> {
  const user = await makeUser();
  const { org } = await orgs.createOrg(
    user,
    { name: 'Studio', slug: `p-${randomUUID().slice(0, 12)}` },
    request,
  );
  return { ctx: await orgs.getMembershipContext(org.id, user.id), user };
}

async function member(ctx: MembershipContext, role: 'VIEWER' | 'ANALYST' | 'DEVELOPER') {
  const user = await makeUser();
  await db.membership.create({ data: { id: uuidv7(), orgId: ctx.org.id, userId: user.id, role } });
  return orgs.getMembershipContext(ctx.org.id, user.id);
}

const place = (scripts = brokenShop) => ({
  format: 'rbxlx' as const,
  fileName: 'shop.rbxlx',
  body: Buffer.from(buildPlaceXml(scripts)),
});

async function code(promise: Promise<unknown>): Promise<string | undefined> {
  return promise.then(
    () => undefined,
    (error: unknown) => (error instanceof AppError ? error.code : String(error)),
  );
}

describe('ProjectsService', () => {
  it('creates, lists and updates projects with plan limits and unique universe ids', async () => {
    const { ctx } = await workspace();
    const created = await projects.create(
      ctx,
      { name: 'Tycoon', robloxUniverseId: '1234567' },
      request,
    );
    expect(created).toMatchObject({ name: 'Tycoon', robloxUniverseId: '1234567', lastAudit: null });
    expect(
      await code(projects.create(ctx, { name: 'Dup', robloxUniverseId: '1234567' }, request)),
    ).toBe('conflict');
    await projects.create(ctx, { name: 'Two' }, request);
    await projects.create(ctx, { name: 'Three' }, request);
    expect(await code(projects.create(ctx, { name: 'Four' }, request))).toBe('plan_limit_reached');
    const updated = await projects.update(
      ctx,
      created.id,
      { name: 'Tycoon 2', status: 'ARCHIVED' },
      request,
    );
    expect(updated).toMatchObject({ name: 'Tycoon 2', status: 'ARCHIVED' });
    expect((await projects.list(ctx)).map((p) => p.name)).toContain('Tycoon 2');
  });

  it('hides projects from other organizations and enforces roles', async () => {
    const a = await workspace();
    const b = await workspace();
    const project = await projects.create(a.ctx, { name: 'Private' }, request);
    expect(await code(projects.get(b.ctx, project.id))).toBe('not_found');
    expect(await code(audits.runUpload(b.ctx, project.id, place(), request))).toBe('not_found');
    const viewer = await member(a.ctx, 'VIEWER');
    expect(await code(projects.create(viewer, { name: 'Nope' }, request))).toBe('forbidden');
    expect(await code(audits.runUpload(viewer, project.id, place(), request))).toBe('forbidden');
    expect((await projects.get(viewer, project.id)).name).toBe('Private');
  });
});

describe('AuditsService', () => {
  it('runs an audit, stores findings and returns the report', async () => {
    const { ctx, user } = await workspace();
    const project = await projects.create(ctx, { name: 'Shop' }, request);
    const report = await audits.runUpload(ctx, project.id, place(), request);
    expect(report.run).toMatchObject({
      status: 'SUCCEEDED',
      findingsTotal: report.findings.length,
      findingsOpened: report.findings.length,
      findingsResolved: 0,
      requestedBy: { id: user.id, displayName: 'Dev' },
    });
    expect(report.run.source).toMatchObject({
      kind: 'RBXLX_UPLOAD',
      fileName: 'shop.rbxlx',
      scriptCount: 6,
    });
    expect(report.findings[0]?.severity).toBe('CRITICAL');
    expect(report.findings.every((f) => f.status === 'OPEN')).toBe(true);
    expect(report.inventory?.monetization.developerProductIds).toEqual(['1180042']);
    const secret = report.findings.find((f) => f.ruleId === 'security.hardcoded-secret');
    expect(secret?.evidence?.excerpt).toContain('••••••');
    expect(JSON.stringify(report)).not.toContain('abcdefghijklmnopqrstuvwxyz');
    const summary = await projects.get(ctx, project.id);
    expect(summary.openFindings.CRITICAL).toBeGreaterThan(0);
    expect(summary.lastAudit?.id).toBe(report.run.id);
  });

  it('dedupes across runs, resolves fixed issues and reopens regressions', async () => {
    const { ctx } = await workspace();
    const project = await projects.create(ctx, { name: 'Lifecycle' }, request);
    const first = await audits.runUpload(ctx, project.id, place(), request);
    const again = await audits.runUpload(ctx, project.id, place(), request);
    expect(again.run.findingsOpened).toBe(0);
    expect(again.findings.map((f) => f.id).sort()).toEqual(first.findings.map((f) => f.id).sort());

    const fixed = await audits.runUpload(ctx, project.id, place(healthyShop), request);
    expect(fixed.findings).toEqual([]);
    expect(fixed.run.findingsResolved).toBe(first.findings.length);
    expect(await audits.listFindings(ctx, project.id, { status: 'active' })).toEqual([]);
    expect((await audits.listFindings(ctx, project.id, { status: 'RESOLVED' })).length).toBe(
      first.findings.length,
    );

    const regressed = await audits.runUpload(ctx, project.id, place(), request);
    expect(regressed.run.findingsOpened).toBe(first.findings.length);
    const history = await withTenant(db, ctx.org.id, (tx) =>
      tx.findingStatusChange.findMany({
        where: { findingId: first.findings[0]?.id },
        orderBy: { createdAt: 'asc' },
      }),
    );
    expect(history.map((h) => `${h.fromStatus}->${h.toStatus}`)).toEqual([
      'OPEN->RESOLVED',
      'RESOLVED->OPEN',
    ]);
    expect((await audits.listRuns(ctx, project.id)).length).toBe(4);
  });

  it('keeps false positives dismissed when they are seen again', async () => {
    const { ctx } = await workspace();
    const project = await projects.create(ctx, { name: 'Triage' }, request);
    const report = await audits.runUpload(ctx, project.id, place(), request);
    const target = report.findings[0];
    if (!target) {
      throw new Error('expected findings');
    }
    const analyst = await member(ctx, 'ANALYST');
    expect(
      await code(
        audits.transitionFinding(analyst, target.id, { toStatus: 'FALSE_POSITIVE' }, request),
      ),
    ).toBe('forbidden');
    const changed = await audits.transitionFinding(
      ctx,
      target.id,
      { toStatus: 'FALSE_POSITIVE', note: 'Vendor code' },
      request,
    );
    expect(changed.status).toBe('FALSE_POSITIVE');
    expect(
      await code(audits.transitionFinding(ctx, target.id, { toStatus: 'FALSE_POSITIVE' }, request)),
    ).toBe('conflict');
    const next = await audits.runUpload(ctx, project.id, place(), request);
    expect(next.findings.find((f) => f.id === target.id)?.status).toBe('FALSE_POSITIVE');
    const other = await workspace();
    expect(
      await code(audits.transitionFinding(other.ctx, target.id, { toStatus: 'OPEN' }, request)),
    ).toBe('not_found');
  });

  it('records failed runs for unsupported uploads', async () => {
    const { ctx } = await workspace();
    const project = await projects.create(ctx, { name: 'Binary' }, request);
    const binary = {
      format: 'rbxlx' as const,
      fileName: 'place.rbxl',
      body: Buffer.from('<roblox!\u0089ÿ'),
    };
    expect(await code(audits.runUpload(ctx, project.id, binary, request))).toBe(
      'unsupported_format',
    );
    const bundle = {
      format: 'luau-bundle' as const,
      fileName: 'src',
      body: Buffer.from('{"files": "nope"}'),
    };
    expect(await code(audits.runUpload(ctx, project.id, bundle, request))).toBe(
      'unsupported_format',
    );
    const runs = await audits.listRuns(ctx, project.id);
    expect(runs.map((r) => r.status)).toEqual(['FAILED', 'FAILED']);
    expect(runs[1]?.errorCode).toBe('binary_place_file');
  });

  it('audits a Luau folder upload', async () => {
    const { ctx } = await workspace();
    const project = await projects.create(ctx, { name: 'Rojo' }, request);
    const body = Buffer.from(
      JSON.stringify({
        files: [{ path: 'src/server/Main.server.luau', content: 'require(123456)' }],
      }),
    );
    const report = await audits.runUpload(
      ctx,
      project.id,
      { format: 'luau-bundle', fileName: 'src', body },
      request,
    );
    expect(report.run.source?.kind).toBe('ROJO_UPLOAD');
    expect(report.findings.map((f) => f.ruleId)).toEqual(['security.require-by-asset-id']);
    expect(report.findings[0]?.scriptPath).toBe('ServerScriptService.Main');
  });

  it('serializes concurrent runs on one project without duplicate findings', async () => {
    const { ctx } = await workspace();
    const project = await projects.create(ctx, { name: 'Race' }, request);
    const results = await Promise.all(
      [1, 2, 3].map(() => audits.runUpload(ctx, project.id, place(), request)),
    );
    expect(results.every((r) => r.run.status === 'SUCCEEDED')).toBe(true);
    const total = await withTenant(db, ctx.org.id, (tx) =>
      tx.finding.count({ where: { projectId: project.id } }),
    );
    expect(total).toBe(results[0]?.findings.length);
    expect(results.reduce((sum, r) => sum + r.run.findingsOpened, 0)).toBe(total);
  });
});
