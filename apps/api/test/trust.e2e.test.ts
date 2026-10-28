import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

const ADMIN_EMAIL = `e2e-admin-${randomUUID()}@example.com`;

let t: TestApp;
let admin: Client;
beforeAll(async () => {
  t = await startTestApp({ PLATFORM_ADMIN_EMAILS: ADMIN_EMAIL });
  admin = await signup(t, ADMIN_EMAIL);
  await t.db.user.update({ where: { id: admin.userId }, data: { emailVerifiedAt: new Date() } });
  // Trust triage needs the same two-step session as /admin (S-02).
  await t.db.session.updateMany({
    where: { userId: admin.userId, revokedAt: null },
    data: { mfaVerifiedAt: new Date() },
  });
});
afterAll(async () => {
  await t.close();
});

const report = (overrides: Record<string, unknown> = {}) => ({
  kind: 'BUG',
  title: 'Releases page is blank',
  details: 'Opening Releases shows an empty page after the last update.',
  page: '/app/my-studio/releases',
  ...overrides,
});

describe('bug reports', () => {
  it('lets a signed-in person send a report and see only their own', async () => {
    const alice = await signup(t);
    const bob = await signup(t);
    const sent = await call(t, alice, 'POST', '/v1/reports', report());
    expect(sent.statusCode, sent.body).toBe(201);
    expect(sent.json()).toMatchObject({ kind: 'BUG', status: 'NEW', reply: null });

    const mine = await call(t, alice, 'GET', '/v1/reports');
    expect(mine.json<{ items: unknown[] }>().items).toHaveLength(1);
    const theirs = await call(t, bob, 'GET', '/v1/reports');
    expect(theirs.json<{ items: unknown[] }>().items).toHaveLength(0);
  });

  it('requires a session, and validates input', async () => {
    expect((await call(t, null, 'POST', '/v1/reports', report())).statusCode).toBe(401);
    const alice = await signup(t);
    const short = await call(t, alice, 'POST', '/v1/reports', report({ details: 'hm' }));
    expect(short.statusCode).toBe(400);
    const url = await call(t, alice, 'POST', '/v1/reports', report({ page: 'https://evil.test' }));
    expect(url.statusCode).toBe(400);
    const extra = await call(t, alice, 'POST', '/v1/reports', report({ status: 'FIXED' }));
    expect(extra.statusCode).toBe(400);
  });

  it('keeps the studio only when the reporter is a member of it', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const outsider = await signup(t);
    await call(t, owner, 'POST', '/v1/reports', report({ orgId, title: 'Member report' }));
    await call(t, outsider, 'POST', '/v1/reports', report({ orgId, title: 'Outsider report' }));
    const rows = await t.db.productReport.findMany({
      where: { userId: { in: [owner.userId, outsider.userId] } },
    });
    expect(rows.find((row) => row.title === 'Member report')?.studioId).toBe(orgId);
    expect(rows.find((row) => row.title === 'Outsider report')?.studioId).toBeNull();
  });
});

describe('team triage', () => {
  it('hides the team tools from everyone else, including unverified allow-listed emails', async () => {
    const someone = await signup(t);
    expect((await call(t, someone, 'GET', '/v1/trust-admin/overview')).statusCode).toBe(404);
    expect(
      (
        await call(t, someone, 'POST', '/v1/trust-admin/announcements', {
          title: 'Hi',
          body: 'Hello',
          level: 'INFO',
          audience: 'PUBLIC',
        })
      ).statusCode,
    ).toBe(404);
    await t.db.user.update({ where: { id: admin.userId }, data: { emailVerifiedAt: null } });
    try {
      expect((await call(t, admin, 'GET', '/v1/trust-admin/me')).statusCode).toBe(404);
    } finally {
      await t.db.user.update({
        where: { id: admin.userId },
        data: { emailVerifiedAt: new Date() },
      });
    }
    expect((await call(t, admin, 'GET', '/v1/trust-admin/me')).statusCode).toBe(200);

    await t.db.session.updateMany({
      where: { userId: admin.userId, revokedAt: null },
      data: { mfaVerifiedAt: null },
    });
    try {
      const noMfa = await call(t, admin, 'GET', '/v1/trust-admin/me');
      expect(noMfa.statusCode).toBe(403);
      expect(noMfa.json()).toMatchObject({
        error: { code: 'forbidden', message: expect.stringMatching(/two-step/i) },
      });
    } finally {
      await t.db.session.updateMany({
        where: { userId: admin.userId, revokedAt: null },
        data: { mfaVerifiedAt: new Date() },
      });
    }
  });

  it('turns a report into a public known issue, and the reporter sees the reply', async () => {
    const reporter = await signup(t);
    const sent = (
      await call(t, reporter, 'POST', '/v1/reports', report({ allowContact: true }))
    ).json<{ id: string }>();

    const overview = await call(t, admin, 'GET', '/v1/trust-admin/overview?view=open');
    expect(overview.statusCode, overview.body).toBe(200);
    const listed = overview
      .json<{ reports: { id: string; reporter: { email: string | null } }[] }>()
      .reports.find((item) => item.id === sent.id);
    expect(listed?.reporter.email).toBe(reporter.email);

    const issue = await call(t, admin, 'POST', '/v1/trust-admin/known-issues', {
      title: `Releases blank ${randomUUID().slice(0, 6)}`,
      summary: 'Some studios see an empty Releases page.',
      workaround: 'Reload the page.',
      status: 'IDENTIFIED',
      area: 'DASHBOARD',
    });
    expect(issue.statusCode, issue.body).toBe(201);
    const issueId = issue.json<{ id: string }>().id;

    const triaged = await call(t, admin, 'PATCH', `/v1/trust-admin/reports/${sent.id}`, {
      status: 'PLANNED',
      reply: 'Thanks, we found it.',
      teamNote: 'Regression from the nav change',
      knownIssueId: issueId,
    });
    expect(triaged.statusCode, triaged.body).toBe(200);

    const mine = (await call(t, reporter, 'GET', '/v1/reports')).json<{
      items: { status: string; reply: string; knownIssue: { id: string } | null }[];
    }>();
    expect(mine.items[0]).toMatchObject({
      status: 'PLANNED',
      reply: 'Thanks, we found it.',
      knownIssue: { id: issueId },
    });
    expect(JSON.stringify(mine)).not.toContain('Regression from the nav change');

    const status = (await call(t, null, 'GET', '/v1/public/status')).json<{
      open: { id: string; affectedCount: number; workaround: string | null }[];
    }>();
    const publicIssue = status.open.find((item) => item.id === issueId);
    expect(publicIssue).toMatchObject({ affectedCount: 1, workaround: 'Reload the page.' });
  });

  it('keeps hidden issues off the public page', async () => {
    const hidden = await call(t, admin, 'POST', '/v1/trust-admin/known-issues', {
      title: 'Internal only',
      summary: 'Not ready to talk about yet.',
      status: 'INVESTIGATING',
      area: 'OTHER',
      published: false,
    });
    const id = hidden.json<{ id: string }>().id;
    const body = (await call(t, null, 'GET', '/v1/public/status')).body;
    expect(body).not.toContain(id);
    const someone = await signup(t);
    const affected = await call(t, someone, 'PUT', `/v1/known-issues/${id}/affected`, {
      affected: true,
    });
    expect(affected.statusCode).toBe(404);
  });

  it('counts "affected too" once per person and stops once resolved', async () => {
    const created = await call(t, admin, 'POST', '/v1/trust-admin/known-issues', {
      title: 'Plugin sign-in loops',
      summary: 'The Studio plugin asks to sign in again.',
      status: 'INVESTIGATING',
      area: 'STUDIO_PLUGIN',
    });
    const id = created.json<{ id: string }>().id;
    const a = await signup(t);
    for (let i = 0; i < 2; i++) {
      const res = await call(t, a, 'PUT', `/v1/known-issues/${id}/affected`, { affected: true });
      expect(res.json<{ affectedCount: number }>().affectedCount).toBe(1);
    }
    const listed = (await call(t, a, 'GET', '/v1/known-issues')).json<{
      open: { id: string; affectedByMe: boolean }[];
    }>();
    expect(listed.open.find((item) => item.id === id)?.affectedByMe).toBe(true);

    const resolved = await call(t, admin, 'PATCH', `/v1/trust-admin/known-issues/${id}`, {
      title: 'Plugin sign-in loops',
      summary: 'The Studio plugin asks to sign in again.',
      status: 'RESOLVED',
      area: 'STUDIO_PLUGIN',
    });
    expect(resolved.json<{ resolvedAt: string | null }>().resolvedAt).not.toBeNull();
    const b = await signup(t);
    const late = await call(t, b, 'PUT', `/v1/known-issues/${id}/affected`, { affected: true });
    expect(late.statusCode).toBe(409);
  });
});

describe('announcements', () => {
  it('shows public ones on the website and signed-in ones only in the dashboard', async () => {
    const tag = randomUUID().slice(0, 8);
    const pub = await call(t, admin, 'POST', '/v1/trust-admin/announcements', {
      title: `Public ${tag}`,
      body: 'Insights is live.',
      level: 'NEW',
      audience: 'PUBLIC',
      linkUrl: 'https://example.com/changelog',
      linkLabel: 'Read more',
    });
    expect(pub.statusCode, pub.body).toBe(201);
    const inside = await call(t, admin, 'POST', '/v1/trust-admin/announcements', {
      title: `Members ${tag}`,
      body: 'Maintenance tonight.',
      level: 'MAINTENANCE',
      audience: 'SIGNED_IN',
    });
    expect(inside.statusCode).toBe(201);

    const site = (await call(t, null, 'GET', '/v1/public/status')).body;
    expect(site).toContain(`Public ${tag}`);
    expect(site).not.toContain(`Members ${tag}`);

    const member = await signup(t);
    const dash = (await call(t, member, 'GET', '/v1/announcements')).body;
    expect(dash).toContain(`Public ${tag}`);
    expect(dash).toContain(`Members ${tag}`);

    const ended = await call(
      t,
      admin,
      'POST',
      `/v1/trust-admin/announcements/${inside.json<{ id: string }>().id}/end`,
    );
    expect(ended.statusCode).toBe(200);
    expect((await call(t, member, 'GET', '/v1/announcements')).body).not.toContain(
      `Members ${tag}`,
    );
  });

  it('refuses unsafe links and a link without text', async () => {
    const js = await call(t, admin, 'POST', '/v1/trust-admin/announcements', {
      title: 'Bad',
      body: 'Bad link',
      level: 'INFO',
      audience: 'PUBLIC',
      linkUrl: 'javascript:alert(1)',
      linkLabel: 'Click',
    });
    expect(js.statusCode).toBe(400);
    const noLabel = await call(t, admin, 'POST', '/v1/trust-admin/announcements', {
      title: 'Bad',
      body: 'No label',
      level: 'INFO',
      audience: 'PUBLIC',
      linkUrl: 'https://example.com',
    });
    expect(noLabel.statusCode).toBe(400);
  });
});
