import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant, type User } from '@luaflow/db';
import { brokenShop, buildPlaceXml } from '@luaflow/guardian/testing';
import { OrgsService, type MembershipContext } from '@luaflow/orgs';
import { AuditsService, ProjectsService } from '@luaflow/projects';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { WorkService } from './work.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const auditLog = new AuditLogService(db);
const orgs = new OrgsService(db, auditLog, { send: () => Promise.resolve() });
const projects = new ProjectsService(db, auditLog, orgs);
const audits = new AuditsService(db, auditLog, orgs, projects);
const now = new Date('2026-10-26T12:00:00Z');
const work = new WorkService(db, auditLog, orgs, { clock: () => now });
const request = { requestId: 'test' };

afterAll(async () => {
  await db.$disconnect();
});

async function makeUser(name = 'Dev'): Promise<User> {
  return db.user.create({
    data: { id: uuidv7(), email: `w-${randomUUID()}@example.com`, displayName: name },
  });
}

async function workspace(): Promise<{ ctx: MembershipContext; user: User }> {
  const user = await makeUser('Owner');
  const { org } = await orgs.createOrg(
    user,
    { name: 'Studio', slug: `w-${randomUUID().slice(0, 12)}` },
    request,
  );
  return { ctx: await orgs.getMembershipContext(org.id, user.id), user };
}

type Role = 'VIEWER' | 'ANALYST' | 'DEVELOPER' | 'PROJECT_MANAGER';
async function member(ctx: MembershipContext, role: Role, name: string = role) {
  const user = await makeUser(name);
  await db.membership.create({ data: { id: uuidv7(), orgId: ctx.org.id, userId: user.id, role } });
  return orgs.getMembershipContext(ctx.org.id, user.id);
}

async function code(promise: Promise<unknown>): Promise<string | undefined> {
  return promise.then(
    () => undefined,
    (error: unknown) => (error instanceof AppError ? error.code : String(error)),
  );
}

describe('WorkService tasks', () => {
  it('numbers tasks per studio and records their history', async () => {
    const { ctx } = await workspace();
    const dev = await member(ctx, 'DEVELOPER', 'Yuta');
    const a = await work.createTask(ctx, { title: 'Finish Yuta animations' }, request);
    const b = await work.createTask(
      ctx,
      { title: 'Resolve inventory replication bug', priority: 'HIGH', labels: ['bug'] },
      request,
    );
    expect([a.number, b.number]).toEqual([1, 2]);
    expect(b.labels).toEqual(['bug']);

    const updated = await work.updateTask(
      dev,
      a.id,
      { status: 'IN_PROGRESS', assigneeId: dev.membership.userId, dueDate: '2026-10-30' },
      request,
    );
    expect(updated).toMatchObject({
      status: 'IN_PROGRESS',
      dueDate: '2026-10-30',
      assignee: { displayName: 'Yuta' },
    });
    expect(updated.events.map((e) => e.kind)).toEqual([
      'created',
      'status',
      'assignee',
      'due_date',
    ]);

    const done = await work.updateTask(dev, a.id, { status: 'DONE' }, request);
    expect(done.completedAt).toBe(now.toISOString());
    const reopened = await work.updateTask(dev, a.id, { status: 'TODO' }, request);
    expect(reopened.completedAt).toBeNull();

    // Another studio's numbering starts again at 1 and cannot see these tasks.
    const other = await workspace();
    expect((await work.createTask(other.ctx, { title: 'Other' }, request)).number).toBe(1);
    expect(await code(work.getTask(other.ctx, a.id))).toBe('not_found');
    expect((await work.listTasks(other.ctx, {})).map((t) => t.title)).toEqual(['Other']);
  });

  it('enforces roles and refuses links outside the studio', async () => {
    const { ctx } = await workspace();
    const viewer = await member(ctx, 'VIEWER');
    const analyst = await member(ctx, 'ANALYST');
    const dev = await member(ctx, 'DEVELOPER');
    const task = await work.createTask(ctx, { title: 'Run regression tests' }, request);

    expect(await code(work.createTask(viewer, { title: 'No' }, request))).toBe('forbidden');
    expect(await code(work.createTask(analyst, { title: 'No' }, request))).toBe('forbidden');
    expect(
      (await work.addComment(analyst, task.id, { body: 'Seen on mobile too' }, request)).body,
    ).toBe('Seen on mobile too');
    expect(await code(work.addComment(viewer, task.id, { body: 'Hi' }, request))).toBe('forbidden');
    expect(await code(work.deleteTask(dev, task.id, request))).toBe('forbidden');
    expect(await code(work.createRelease(dev, { name: 'Combat Update' }, request))).toBe(
      'forbidden',
    );

    const stranger = await makeUser();
    expect(await code(work.updateTask(ctx, task.id, { assigneeId: stranger.id }, request))).toBe(
      'validation_failed',
    );
    const other = await workspace();
    const otherRelease = await work.createRelease(other.ctx, { name: 'Theirs' }, request);
    expect(await code(work.updateTask(ctx, task.id, { releaseId: otherRelease.id }, request))).toBe(
      'validation_failed',
    );

    const pm = await member(ctx, 'PROJECT_MANAGER');
    await work.deleteTask(pm, task.id, request);
    expect(await code(work.getTask(ctx, task.id))).toBe('not_found');
  });

  it('links dependencies and refuses cycles', async () => {
    const { ctx } = await workspace();
    const ui = await work.createTask(ctx, { title: 'Complete UI integration' }, request);
    const fx = await work.createTask(ctx, { title: 'Optimize combat effects' }, request);
    const qa = await work.createTask(ctx, { title: 'Run gameplay regression tests' }, request);

    await work.addDependency(ctx, qa.id, ui.id, request);
    const linked = await work.addDependency(ctx, ui.id, fx.id, request);
    expect(linked.blockedBy.map((t) => t.number)).toEqual([fx.number]);
    expect(linked.blocking.map((t) => t.number)).toEqual([qa.number]);
    expect(linked.openBlockers).toBe(1);

    expect(await code(work.addDependency(ctx, fx.id, qa.id, request))).toBe('conflict');
    expect(await code(work.addDependency(ctx, ui.id, fx.id, request))).toBe('conflict');
    expect(await code(work.addDependency(ctx, ui.id, ui.id, request))).toBe('validation_failed');

    await work.updateTask(ctx, fx.id, { status: 'DONE' }, request);
    expect((await work.getTask(ctx, ui.id)).openBlockers).toBe(0);
    const unlinked = await work.removeDependency(ctx, ui.id, fx.id, request);
    expect(unlinked.blockedBy).toEqual([]);
  });

  it('turns a Guardian finding into one task', async () => {
    const { ctx } = await workspace();
    const project = await projects.create(ctx, { name: 'Yugen' }, request);
    const report = await audits.runUpload(
      ctx,
      project.id,
      { format: 'rbxlx', fileName: 'shop.rbxlx', body: Buffer.from(buildPlaceXml(brokenShop)) },
      request,
    );
    const critical = report.findings.find((f) => f.severity === 'CRITICAL');
    expect(critical).toBeDefined();
    const first = await work.createTaskFromFinding(ctx, project.id, critical!.id, request);
    expect(first.created).toBe(true);
    expect(first.task).toMatchObject({
      priority: 'URGENT',
      projectId: project.id,
      findingId: critical!.id,
      finding: { severity: 'CRITICAL' },
    });
    expect(first.task.labels).toContain('guardian');
    const second = await work.createTaskFromFinding(ctx, project.id, critical!.id, request);
    expect(second).toMatchObject({ created: false, task: { id: first.task.id } });

    const viewer = await member(ctx, 'VIEWER');
    expect(await code(work.createTaskFromFinding(viewer, project.id, critical!.id, request))).toBe(
      'forbidden',
    );
  });

  it('keeps task history append-only for the application role', async () => {
    const { ctx } = await workspace();
    const task = await work.createTask(ctx, { title: 'History' }, request);
    const attempt = withTenant(
      db,
      ctx.org.id,
      (tx) =>
        tx.$executeRaw`UPDATE task_events SET kind = 'title' WHERE task_id = ${task.id}::uuid`,
    );
    expect(await code(attempt)).toMatch(/permission denied/);
  });
});

describe('WorkService releases and command center', () => {
  it('reports readiness and what needs attention', async () => {
    const { ctx, user } = await workspace();
    const dev = await member(ctx, 'DEVELOPER', 'Kai');
    const release = await work.createRelease(
      ctx,
      { name: 'Combat Update', targetDate: '2026-10-30' },
      request,
    );
    const anims = await work.createTask(
      ctx,
      {
        title: 'Finish Yuta animations',
        releaseId: release.id,
        assigneeId: user.id,
        dueDate: '2026-10-25',
        priority: 'HIGH',
      },
      request,
    );
    const fx = await work.createTask(
      ctx,
      {
        title: 'Optimize combat effects',
        releaseId: release.id,
        assigneeId: dev.membership.userId,
      },
      request,
    );
    await work.createTask(
      ctx,
      { title: 'Update changelog', releaseId: release.id, status: 'DONE' },
      request,
    );
    await work.addDependency(ctx, fx.id, anims.id, request);

    const detail = await work.getRelease(ctx, release.id, '2026-10-26');
    expect(detail.readiness).toMatchObject({
      total: 3,
      done: 1,
      open: 2,
      blocked: 1,
      overdue: 1,
      percent: 33,
    });
    expect(detail.tasks).toHaveLength(3);

    const center = await work.commandCenter(ctx, '2026-10-26');
    expect(center.today).toBe('2026-10-26');
    expect(center.counts).toMatchObject({ open: 2, overdue: 1, doneLast7Days: 1 });
    expect(center.myTasks.map((t) => t.title)).toEqual(['Finish Yuta animations']);
    // The overdue high-priority task is critical, so it leads; the release follows as a warning.
    expect(center.attention[0]).toMatchObject({ kind: 'overdue_task', level: 'critical' });
    expect(center.attention.find((a) => a.kind === 'release_at_risk')?.level).toBe('warning');
    expect(center.attention.map((a) => a.title)).toContain('Finish Yuta animations');
    expect(center.releases[0]?.name).toBe('Combat Update');
    expect(center.activity[0]?.task.title).toBeTruthy();
    expect(center.workload.map((w) => w.displayName).sort()).toEqual(['Kai', 'Owner']);

    const shipped = await work.updateRelease(ctx, release.id, { status: 'RELEASED' }, request);
    expect(shipped.releasedAt).toBe(now.toISOString());
    expect((await work.commandCenter(ctx, '2026-10-26')).releases).toEqual([]);
  });
});

describe('WorkService plans with docs', () => {
  const origin = { source: 'Claude Code', tokenId: null };

  it('saves the docs a person kept and links the tasks to them', async () => {
    const { ctx } = await workspace();
    const dev = await member(ctx, 'DEVELOPER', 'Mia');
    const draft = await work.draftReleasePlan(
      ctx,
      {
        name: 'Update 12',
        tasks: [
          { title: 'Build the new map', assigneeId: dev.membership.userId },
          { title: 'Write patch notes', assigneeId: dev.membership.userId, dependsOn: [1] },
          { title: 'Playtest', dependsOn: [1] },
        ],
        docs: [
          { kind: 'SPEC', title: 'Update 12 spec', body: '# Changes\n- New map' },
          { kind: 'NOTES', title: 'Open questions', body: '- Codes?' },
        ],
      },
      origin,
    );
    expect(draft.payload?.kind === 'RELEASE_PLAN' && draft.payload.plan.docs).toHaveLength(2);

    const { draft: accepted } = await work.acceptDraft(
      ctx,
      draft.id,
      {
        steps: [1, 2],
        docs: [1],
        assign: 'NONE',
        assignees: [{ step: 2, assigneeId: dev.membership.userId }],
        titles: [{ step: 2, title: '  Build the pet trading UI  ' }],
      },
      request,
    );
    expect(accepted.createdTasks[1]?.title).toBe('Build the pet trading UI');
    expect(accepted.createdDocs.map((doc) => doc.title)).toEqual(['Update 12 spec']);
    const [first, second, skipped] = accepted.createdTasks;
    expect(skipped).toBeNull();
    const firstTask = await work.getTaskByNumber(ctx, first!.number);
    const secondTask = await work.getTaskByNumber(ctx, second!.number);
    expect(firstTask.assignee).toBeNull();
    expect(secondTask.assignee?.userId).toBe(dev.membership.userId);
    expect(firstTask.doc?.title).toBe('Update 12 spec');
    expect(secondTask.blockedBy.map((task) => task.id)).toEqual([firstTask.id]);
    const doc = await withTenant(db, ctx.org.id, (tx) =>
      tx.doc.findFirst({ where: { orgId: ctx.org.id, id: accepted.createdDocs[0]!.id } }),
    );
    expect(doc?.releaseId).toBe(firstTask.releaseId);
  });

  it('follows the member plan settings when the AI drafts', async () => {
    const { ctx } = await workspace();
    const dev = await member(ctx, 'DEVELOPER', 'Ken');
    await work.setPlanSettings(ctx, { docs: false, assign: 'NONE', autoAccept: false }, request);
    expect(await work.planSettings(ctx)).toEqual({
      docs: false,
      assign: 'NONE',
      autoAccept: false,
    });
    const draft = await work.draftWorkPlan(
      ctx,
      {
        name: 'Fix crashes',
        objective: 'Stop the shop crash',
        tasks: [{ title: 'Repro the crash', assigneeId: dev.membership.userId }],
        docs: [{ kind: 'REPORT', title: 'Crash report', body: 'Crashes on open' }],
      },
      origin,
    );
    const plan = draft.payload?.kind === 'WORK_PLAN' ? draft.payload.plan : null;
    expect(plan?.docs).toBeUndefined();
    expect(plan?.tasks[0]?.assigneeId).toBeUndefined();
    // Viewers cannot turn on "always allow".
    const viewer = await member(ctx, 'VIEWER', 'Vic');
    expect(
      await code(
        work.setPlanSettings(viewer, { docs: true, assign: 'SUGGEST', autoAccept: true }, request),
      ),
    ).toBe('forbidden');
  });

  it('links a task to a doc only from the same studio', async () => {
    const { ctx } = await workspace();
    const other = await workspace();
    const doc = await withTenant(db, other.ctx.org.id, (tx) =>
      tx.doc.create({
        data: {
          id: uuidv7(),
          orgId: other.ctx.org.id,
          kind: 'NOTES',
          title: 'Elsewhere',
          createdById: other.user.id,
          updatedById: other.user.id,
        },
      }),
    );
    expect(await code(work.createTask(ctx, { title: 'Spy', docId: doc.id }, request))).toBe(
      'validation_failed',
    );
  });
});
