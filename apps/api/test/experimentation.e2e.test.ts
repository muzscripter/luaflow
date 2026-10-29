import { randomBytes } from 'node:crypto';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  createOrg,
  lastMailToken,
  signup,
  startTestApp,
  type Client,
  type TestApp,
} from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function invite(owner: Client, orgId: string, role: string) {
  const member = await signup(t);
  await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, { email: member.email, role });
  const token = lastMailToken(t, 'invitation', member.email);
  const accepted = await call(t, member, 'POST', '/v1/invitations/accept', { token });
  expect(accepted.statusCode, accepted.body).toBe(200);
  return member;
}

async function studio() {
  const owner = await signup(t);
  const orgId = await createOrg(t, owner);
  const project = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Pet Sim' });
  expect(project.statusCode, project.body).toBe(201);
  const projectId = project.json<{ project: { id: string } }>().project.id;
  await withTenant(t.db, orgId, (tx) =>
    tx.billingAccount.upsert({
      where: { orgId },
      update: { plan: 'STUDIO', status: 'ACTIVE' },
      create: {
        orgId,
        plan: 'STUDIO',
        status: 'ACTIVE',
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 30 * 86400000),
      },
    }),
  );
  return { owner, orgId, projectId, base: `/v1/orgs/${orgId}/projects/${projectId}` };
}

const payers = {
  type: 'group',
  op: 'and',
  conditions: [{ type: 'condition', field: 'is_payer', operator: 'eq', value: true }],
};

const experiment = {
  key: 'tutorial_length',
  name: 'Shorter tutorial',
  primaryMetric: 'd1_retention',
  variants: [
    { key: 'control', name: 'Control', isControl: true, allocation: 50, value: 10 },
    { key: 'short', name: 'Short', isControl: false, allocation: 50, value: 5 },
  ],
};

describe('experimentation API', () => {
  it('runs segments, an experiment and a remote config end to end', async () => {
    const { owner, orgId, projectId, base } = await studio();
    const whale = randomBytes(16).toString('hex');
    await withTenant(t.db, orgId, (tx) =>
      tx.analyticsPlayer.createMany({
        data: [
          {
            orgId,
            projectId,
            playerKey: whale,
            firstSeenAt: new Date(),
            lastSeenAt: new Date(),
            robuxSpent: 40,
          },
          {
            orgId,
            projectId,
            playerKey: randomBytes(16).toString('hex'),
            firstSeenAt: new Date(),
            lastSeenAt: new Date(),
          },
        ],
      }),
    );

    const estimate = await call(t, owner, 'POST', `${base}/segments/estimate`, {
      definition: payers,
    });
    expect(estimate.statusCode, estimate.body).toBe(201);
    expect(estimate.json()).toMatchObject({ size: 1, activePlayers: 2, share: 0.5 });

    const created = await call(t, owner, 'POST', `${base}/segments`, {
      name: 'Payers',
      definition: payers,
    });
    expect(created.statusCode, created.body).toBe(201);
    const segmentId = created.json<{ segment: { id: string } }>().segment.id;
    const snapshot = await call(t, owner, 'POST', `${base}/segments/${segmentId}/snapshots`);
    expect(snapshot.json<{ snapshot: { size: number } }>().snapshot.size).toBe(1);
    const list = await call(t, owner, 'GET', `${base}/segments`);
    expect(list.json<{ items: { id: string; lastSize: number }[] }>().items).toEqual([
      expect.objectContaining({ id: segmentId, lastSize: 1 }),
    ]);
    const unknownKey = await call(t, owner, 'POST', `${base}/segments`, {
      name: 'Bad',
      definition: { ...payers, extra: true },
    });
    expect(unknownKey.statusCode).toBe(400);

    const exp = await call(t, owner, 'POST', `${base}/experiments`, { ...experiment, segmentId });
    expect(exp.statusCode, exp.body).toBe(201);
    const experimentId = exp.json<{ experiment: { id: string } }>().experiment.id;
    const dup = await call(t, owner, 'POST', `${base}/experiments`, experiment);
    expect(dup.statusCode).toBe(409);
    const started = await call(t, owner, 'POST', `${base}/experiments/${experimentId}/transition`, {
      action: 'start',
    });
    expect(started.statusCode, started.body).toBe(200);
    expect(started.json<{ experiment: { status: string } }>().experiment.status).toBe('RUNNING');
    const editRunning = await call(
      t,
      owner,
      'PUT',
      `${base}/experiments/${experimentId}`,
      experiment,
    );
    expect(editRunning.statusCode).toBe(409);
    const results = await call(t, owner, 'GET', `${base}/experiments/${experimentId}/results`);
    expect(results.statusCode, results.body).toBe(200);
    expect(results.json<{ verdict: string }>().verdict).toBe('collecting');
    const filtered = await call(t, owner, 'GET', `${base}/experiments?status=RUNNING&q=short`);
    expect(filtered.json<{ items: unknown[] }>().items).toHaveLength(1);

    const config = await call(t, owner, 'POST', `${base}/configs`, {
      key: 'max_pets',
      valueType: 'NUMBER',
      defaultValue: 3,
      constraints: { min: 1, max: 10 },
      rules: [{ segmentId, value: 8 }],
    });
    expect(config.statusCode, config.body).toBe(201);
    const configId = config.json<{ config: { id: string } }>().config.id;
    const badValue = await call(t, owner, 'PUT', `${base}/configs/${configId}`, {
      key: 'max_pets',
      valueType: 'NUMBER',
      defaultValue: 30,
      constraints: { min: 1, max: 10 },
    });
    expect(badValue.statusCode).toBe(400);
    const v2 = await call(t, owner, 'PUT', `${base}/configs/${configId}`, {
      key: 'max_pets',
      valueType: 'NUMBER',
      defaultValue: 4,
    });
    expect(v2.json<{ config: { version: number } }>().config.version).toBe(2);
    const rolled = await call(t, owner, 'POST', `${base}/configs/${configId}/rollback`, {
      version: 1,
    });
    expect(rolled.statusCode, rolled.body).toBe(200);
    expect(
      rolled.json<{ config: { version: number; defaultValue: number } }>().config,
    ).toMatchObject({ version: 3, defaultValue: 3 });
    const versions = await call(t, owner, 'GET', `${base}/configs/${configId}/versions`);
    expect(versions.json<{ items: { version: number }[] }>().items.map((v) => v.version)).toEqual([
      3, 2, 1,
    ]);
    const archived = await call(t, owner, 'DELETE', `${base}/configs/${configId}`);
    expect(archived.json<{ config: { status: string } }>().config.status).toBe('ARCHIVED');

    const audit = await withTenant(t.db, orgId, (tx) =>
      tx.auditLog.count({ where: { orgId, action: { startsWith: 'remote_config.' } } }),
    );
    expect(audit).toBe(4);
  });

  it('checks roles: viewers read, analysts draft, only release roles launch or publish', async () => {
    const { owner, orgId, base } = await studio();
    const viewer = await invite(owner, orgId, 'VIEWER');
    const analyst = await invite(owner, orgId, 'ANALYST');

    expect((await call(t, viewer, 'GET', `${base}/segments`)).statusCode).toBe(200);
    expect(
      (await call(t, viewer, 'POST', `${base}/segments`, { name: 'X', definition: payers }))
        .statusCode,
    ).toBe(403);
    expect((await call(t, viewer, 'POST', `${base}/experiments`, experiment)).statusCode).toBe(403);

    const drafted = await call(t, analyst, 'POST', `${base}/experiments`, experiment);
    expect(drafted.statusCode, drafted.body).toBe(201);
    const id = drafted.json<{ experiment: { id: string } }>().experiment.id;
    const launch = await call(t, analyst, 'POST', `${base}/experiments/${id}/transition`, {
      action: 'start',
    });
    expect(launch.statusCode).toBe(403);
    const publish = await call(t, analyst, 'POST', `${base}/configs`, {
      key: 'max_pets',
      valueType: 'NUMBER',
      defaultValue: 3,
    });
    expect(publish.statusCode).toBe(403);
    expect((await call(t, analyst, 'GET', `${base}/experiments/${id}/results`)).statusCode).toBe(
      200,
    );
    // Forbidden transitions are conflicts, not silent no-ops.
    const stop = await call(t, owner, 'POST', `${base}/experiments/${id}/transition`, {
      action: 'stop',
    });
    expect(stop.statusCode).toBe(409);
  });

  it('hides another studio’s experiences and objects (404)', async () => {
    const a = await studio();
    const b = await studio();
    const seg = await call(t, a.owner, 'POST', `${a.base}/segments`, {
      name: 'Payers',
      definition: payers,
    });
    const segmentId = seg.json<{ segment: { id: string } }>().segment.id;
    const exp = await call(t, a.owner, 'POST', `${a.base}/experiments`, experiment);
    const experimentId = exp.json<{ experiment: { id: string } }>().experiment.id;
    const cfg = await call(t, a.owner, 'POST', `${a.base}/configs`, {
      key: 'max_pets',
      valueType: 'NUMBER',
      defaultValue: 3,
    });
    const configId = cfg.json<{ config: { id: string } }>().config.id;

    // B is not a member of A's studio.
    for (const [method, url] of [
      ['GET', `${a.base}/segments`],
      ['GET', `${a.base}/segments/${segmentId}`],
      ['GET', `${a.base}/experiments/${experimentId}/results`],
      ['GET', `${a.base}/configs/${configId}`],
    ] as const) {
      expect((await call(t, b.owner, method, url)).statusCode, url).toBe(404);
    }
    const transition = await call(
      t,
      b.owner,
      'POST',
      `${a.base}/experiments/${experimentId}/transition`,
      { action: 'start' },
    );
    expect(transition.statusCode).toBe(404);
    for (const path of ['accept', 'dismiss']) {
      const res = await call(
        t,
        b.owner,
        'POST',
        `${a.base}/experiments/${experimentId}/${path}`,
        {},
      );
      expect(res.statusCode, path).toBe(404);
    }
    const plan = await call(t, b.owner, 'POST', `${a.base}/experiments/plan`, {
      primaryMetric: 'd1_retention',
      plannedMde: 0.1,
    });
    expect(plan.statusCode).toBe(404);
    // A's own: a person's draft is not a proposal, and sizing works without data.
    expect(
      (await call(t, a.owner, 'POST', `${a.base}/experiments/${experimentId}/accept`, {}))
        .statusCode,
    ).toBe(409);
    const own = await call(t, a.owner, 'POST', `${a.base}/experiments/plan`, {
      primaryMetric: 'd1_retention',
      plannedMde: 0.1,
    });
    expect(own.statusCode).toBe(200);
    expect(own.json<{ estimatedDays: number | null }>().estimatedDays).toBeNull();
    // B's own experience with A's ids.
    await withTenant(t.db, b.orgId, (tx) =>
      tx.billingAccount.update({
        where: { orgId: b.orgId },
        data: { plan: 'FREE', status: 'NONE' },
      }),
    );
    const foreignDecision = await call(
      t,
      b.owner,
      'POST',
      `${b.base}/experiments/${experimentId}/decision`,
      { decision: 'INCONCLUSIVE', variantKey: null, note: null },
    );
    expect(foreignDecision.statusCode, foreignDecision.body).toBe(404);
    expect((await call(t, b.owner, 'GET', `${b.base}/segments/${segmentId}`)).statusCode).toBe(404);
    expect(
      (await call(t, b.owner, 'GET', `${b.base}/experiments/${experimentId}`)).statusCode,
    ).toBe(404);
    expect(
      (await call(t, b.owner, 'POST', `${b.base}/configs/${configId}/rollback`, { version: 1 }))
        .statusCode,
    ).toBe(404);
    // A's experience under B's studio path.
    expect(
      (await call(t, b.owner, 'GET', `/v1/orgs/${b.orgId}/projects/${a.projectId}/configs`))
        .statusCode,
    ).toBe(404);
    // Without a session.
    expect((await call(t, null, 'GET', `${a.base}/segments`)).statusCode).toBe(401);
  });
});
