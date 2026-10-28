import { randomUUID } from 'node:crypto';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

const ADMIN_EMAIL = `e2e-inbox-admin-${randomUUID()}@example.com`;

let t: TestApp;
let admin: Client;
beforeAll(async () => {
  t = await startTestApp({ PLATFORM_ADMIN_EMAILS: ADMIN_EMAIL });
  admin = await signup(t, ADMIN_EMAIL);
  await t.db.user.update({ where: { id: admin.userId }, data: { emailVerifiedAt: new Date() } });
  await t.db.session.updateMany({
    where: { userId: admin.userId, revokedAt: null },
    data: { mfaVerifiedAt: new Date() },
  });
});
afterAll(async () => {
  await t.close();
});

interface Inbox {
  items: { key: string; kind: string; title: string; read: boolean; archived: boolean }[];
  unread: number;
}
const inbox = async (client: Client) => (await call(t, client, 'GET', '/v1/inbox')).json<Inbox>();

describe('inbox', () => {
  it('starts with a welcome message and keeps release notes out of the unread count', async () => {
    const someone = await signup(t);
    const box = await inbox(someone);
    expect(box.items.map((item) => item.kind)).toContain('WELCOME');
    expect(box.items.some((item) => item.kind === 'CHANGELOG')).toBe(false);
    expect(box.unread).toBe(box.items.length);
    const notes = await call(t, someone, 'GET', '/v1/inbox/whats-new');
    expect(notes.statusCode).toBe(200);
    const whatsNew = notes.json<{ items: { id: string; read: boolean }[]; unread: number }>();
    expect(whatsNew.items.length).toBeGreaterThan(0);
    expect(whatsNew.unread).toBeGreaterThan(0);
    const count = await call(t, someone, 'GET', '/v1/inbox/unread-count');
    expect(count.json()).toEqual({ unread: box.unread });
  });

  it('marks items read and archived, per person', async () => {
    const a = await signup(t);
    const b = await signup(t);
    const before = await inbox(a);
    expect(
      (await call(t, a, 'POST', '/v1/inbox/mark', { keys: ['welcome'], read: true })).statusCode,
    ).toBe(204);
    const after = await inbox(a);
    expect(after.unread).toBe(before.unread - 1);
    expect(after.items.find((item) => item.key === 'welcome')?.read).toBe(true);
    expect((await inbox(b)).items.find((item) => item.key === 'welcome')?.read).toBe(false);

    await call(t, a, 'POST', '/v1/inbox/mark', { keys: ['welcome'], archived: true });
    const archived = (await inbox(a)).items.find((item) => item.key === 'welcome');
    expect(archived).toMatchObject({ archived: true, read: true });

    expect((await call(t, a, 'POST', '/v1/inbox/read-all')).statusCode).toBe(204);
    expect((await inbox(a)).unread).toBe(0);
  });

  it('shows tasks someone else assigned to you, with a link to the task', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const dev = await signup(t);
    await t.db.membership.create({
      data: { id: randomUUID(), orgId, userId: dev.userId, role: 'DEVELOPER' },
    });
    const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, {
      title: 'Fix the lava respawn',
      assigneeId: dev.userId,
    });
    expect(created.statusCode, created.body).toBe(201);
    const mine = await call(t, owner, 'POST', `/v1/orgs/${orgId}/tasks`, {
      title: 'Note to self',
      assigneeId: owner.userId,
    });
    expect(mine.statusCode).toBe(201);

    const assigned = (await inbox(dev)).items.filter((item) => item.kind === 'ASSIGNED');
    expect(assigned.map((item) => item.title)).toEqual(['Fix the lava respawn']);
    expect((assigned[0] as { path?: string }).path).toMatch(/^\/app\/.+\/tasks\?task=\d+$/);
    expect((await inbox(owner)).items.some((item) => item.kind === 'ASSIGNED')).toBe(false);
  });

  it('alerts members when a game number moves far from usual, with a question for the AI', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, {
      name: 'Garden Rush',
    });
    const projectId = project.json<{ project: { id: string } }>().project.id;
    const day = new Date(Date.now() - 86_400_000);
    day.setUTCHours(0, 0, 0, 0);
    await withTenant(t.db, orgId, (tx) =>
      tx.analyticsAnomaly.create({
        data: {
          id: randomUUID(),
          orgId,
          projectId,
          source: 'roblox',
          metric: 'DailyActiveUsers',
          day,
          value: 600,
          expected: 1000,
          score: -5,
          direction: 'down',
        },
      }),
    );
    const alerts = (await inbox(owner)).items.filter((item) => item.kind === 'ALERT');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      key: `alert:${projectId}:${day.toISOString().slice(0, 10)}`,
      title: 'Daily active users dropped in Garden Rush',
      read: false,
      ask: { orgId, projectId },
    });
    expect((alerts[0] as { path?: string }).path).toMatch(/\/experiences\/.+\/anomalies$/);

    const stranger = await signup(t);
    await createOrg(t, stranger);
    expect((await inbox(stranger)).items.some((item) => item.kind === 'ALERT')).toBe(false);
  });

  it('rejects malformed keys and requires a session', async () => {
    const a = await signup(t);
    const bad = await call(t, a, 'POST', '/v1/inbox/mark', { keys: ['<script>'], read: true });
    expect(bad.statusCode).toBe(400);
    const empty = await call(t, a, 'POST', '/v1/inbox/mark', { keys: ['welcome'] });
    expect(empty.statusCode).toBe(400);
    expect((await call(t, null, 'GET', '/v1/inbox')).statusCode).toBe(401);
  });

  it('delivers announcements, report replies (unread again on a new reply) and invitations', async () => {
    const tag = randomUUID().slice(0, 8);
    await call(t, admin, 'POST', '/v1/trust-admin/announcements', {
      title: `Maintenance ${tag}`,
      body: 'Short downtime tonight.',
      level: 'MAINTENANCE',
      audience: 'SIGNED_IN',
    });
    const reporter = await signup(t);
    const report = (
      await call(t, reporter, 'POST', '/v1/reports', {
        kind: 'BUG',
        title: `Broken ${tag}`,
        details: 'Something is broken on the board.',
      })
    ).json<{ id: string }>();
    expect((await inbox(reporter)).items.some((item) => item.kind === 'REPORT')).toBe(false);

    await call(t, admin, 'PATCH', `/v1/trust-admin/reports/${report.id}`, {
      status: 'TRIAGED',
      reply: 'Looking into it.',
    });
    let box = await inbox(reporter);
    expect(box.items.some((item) => item.title === `Maintenance ${tag}`)).toBe(true);
    const first = box.items.find((item) => item.kind === 'REPORT');
    expect(first?.title).toContain(`Broken ${tag}`);
    await call(t, reporter, 'POST', '/v1/inbox/mark', { keys: [first?.key], read: true });

    await new Promise((resolve) => setTimeout(resolve, 5));
    await call(t, admin, 'PATCH', `/v1/trust-admin/reports/${report.id}`, {
      status: 'FIXED',
      reply: 'Fixed in today’s release.',
    });
    box = await inbox(reporter);
    const second = box.items.find((item) => item.kind === 'REPORT');
    expect(second?.key).not.toBe(first?.key);
    expect(second?.read).toBe(false);

    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const invitee = await signup(t);
    await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, {
      email: invitee.email,
      role: 'DEVELOPER',
    });
    const invite = (await inbox(invitee)).items.find((item) => item.kind === 'INVITATION');
    expect(invite?.title).toBe('You are invited to E2E Studio');
  });
});
