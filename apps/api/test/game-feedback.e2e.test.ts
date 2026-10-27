import { randomUUID } from 'node:crypto';
import { AnalyticsMaintenance } from '@luaflow/analytics';
import { AuditLogService } from '@luaflow/audit-log';
import type { GameFeedbackListDto } from '@luaflow/contracts';
import { withTenant } from '@luaflow/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type Client, type TestApp } from './helpers.js';

/** A Roblox user id long enough that random UUIDs and timestamps in stored rows never contain it. */
const PLAYER = '7319468250';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null });
});
afterAll(async () => {
  await t.close();
});

async function experience(owner: Client) {
  const orgId = await createOrg(t, owner);
  const created = await call(t, owner, 'POST', `/v1/orgs/${orgId}/projects`, { name: 'Obby Run' });
  expect(created.statusCode, created.body).toBe(201);
  const projectId = created.json<{ project: { id: string } }>().project.id;
  const key = await call(
    t,
    owner,
    'POST',
    `/v1/orgs/${orgId}/projects/${projectId}/analytics/sdk/keys`,
    {
      label: 'Live servers',
      environment: 'LIVE',
    },
  );
  expect(key.statusCode, key.body).toBe(201);
  return { orgId, projectId, secret: key.json<{ secret: string }>().secret };
}

function send(secret: string, feedback: unknown[], events: unknown[] = []) {
  return t.http.inject({
    method: 'POST',
    url: '/v1/ingest/events',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
    payload: {
      sdk: { name: 'shiplua-roblox', version: '0.2.0' },
      server: { placeId: '123', placeVersion: 9, build: '1.2.0' },
      players: { [PLAYER]: { platform: 'mobile', country: 'US' } },
      events,
      feedback,
    },
  });
}

const note = (text: string, extra: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  ts: Date.now() - 1_000,
  userId: PLAYER,
  category: 'Bug',
  text,
  ...extra,
});

describe('in-game player feedback', () => {
  it('stores feedback from the SDK once, pseudonymous, and lists it for triage', async () => {
    const owner = await signup(t);
    const { orgId, projectId, secret } = await experience(owner);
    const first = note('The shop button does nothing on my phone', { rating: 2 });
    const sent = await send(secret, [
      first,
      note('Love the new pets!', { category: 'Praise', rating: 5, properties: { Zone: 'Lobby' } }),
      { id: randomUUID(), ts: Date.now(), userId: PLAYER, category: 'Bug', text: '   ' },
    ]);
    expect(sent.statusCode, sent.body).toBe(200);
    const result = sent.json<{
      feedbackAccepted: number;
      rejected: { index: number; reason: string }[];
    }>();
    expect(result.feedbackAccepted).toBe(2);
    expect(result.rejected).toEqual([{ index: -1, reason: 'feedback:invalid:text' }]);
    // A retry of the same item is dropped.
    expect((await send(secret, [first])).json()).toMatchObject({ feedbackAccepted: 0 });

    const stored = await withTenant(t.db, orgId, (tx) =>
      tx.playerFeedback.findMany({ where: { orgId, projectId } }),
    );
    expect(stored).toHaveLength(2);
    expect(JSON.stringify(stored)).not.toContain(PLAYER);

    const base = `/v1/orgs/${orgId}/projects/${projectId}/game-feedback`;
    const list = await call(t, owner, 'GET', base);
    expect(list.statusCode, list.body).toBe(200);
    const body = list.json<GameFeedbackListDto>();
    // Notes from one batch share an arrival time, so their order is not part of the contract.
    expect(body.items.map((i) => i.body).sort()).toEqual([
      'Love the new pets!',
      'The shop button does nothing on my phone',
    ]);
    const praise = body.items.find((i) => i.category === 'Praise');
    const bug = body.items.find((i) => i.category === 'Bug');
    expect(praise).toMatchObject({
      category: 'Praise',
      rating: 5,
      platform: 'mobile',
      build: '1.2.0',
      placeVersion: 9,
      environment: 'LIVE',
      status: 'NEW',
      properties: { Zone: 'Lobby' },
    });
    expect(praise?.player).toHaveLength(8);
    expect(body.counts).toEqual({ NEW: 2, REVIEWED: 0, ARCHIVED: 0 });
    expect(body.averageRating).toBe(3.5);
    expect(body.retentionDays).toBe(30);

    const bugs = await call(t, owner, 'GET', `${base}?category=Bug`);
    expect(bugs.json<GameFeedbackListDto>().items).toHaveLength(1);

    const id = bug?.id ?? '';
    const reviewed = await call(t, owner, 'PATCH', `${base}/${id}`, { status: 'REVIEWED' });
    expect(reviewed.statusCode, reviewed.body).toBe(200);
    const after = await call(t, owner, 'GET', `${base}?status=REVIEWED`);
    expect(after.json<GameFeedbackListDto>().items.map((i) => i.id)).toEqual([id]);

    const removed = await call(t, owner, 'DELETE', `${base}/${id}`);
    expect(removed.statusCode).toBe(204);
    expect((await call(t, owner, 'DELETE', `${base}/${id}`)).statusCode).toBe(404);
  });

  it('counts what players keep saying into themes, hidden from other studios', async () => {
    const owner = await signup(t);
    const { orgId, projectId, secret } = await experience(owner);
    await send(secret, [
      note('Stage 3 is way too hard', { rating: 2 }),
      note('stage 3 jump is impossible', { rating: 1 }),
      note('Love the pets', { category: 'Praise', rating: 5 }),
    ]);
    const url = `/v1/orgs/${orgId}/projects/${projectId}/game-feedback/themes?days=7`;
    const themes = await call(t, owner, 'GET', url);
    expect(themes.statusCode, themes.body).toBe(200);
    const body = themes.json<{
      total: number;
      categories: { category: string; count: number }[];
      terms: { term: string; count: number; averageRating: number | null }[];
      recent: unknown[];
    }>();
    expect(body.total).toBe(3);
    expect(body.categories[0]).toMatchObject({ category: 'Bug', count: 2 });
    expect(body.terms.find((term) => term.term === 'stage 3')).toMatchObject({
      count: 2,
      averageRating: 1.5,
    });
    expect(body.recent).toHaveLength(3);

    const stranger = await signup(t);
    await createOrg(t, stranger);
    expect((await call(t, stranger, 'GET', url)).statusCode).toBe(404);
  });

  it('caps feedback per player per day', async () => {
    const owner = await signup(t);
    const { secret } = await experience(owner);
    const notes = Array.from({ length: 12 }, (_, i) => note(`Note number ${i}`));
    const first = await send(secret, notes.slice(0, 8));
    expect(first.json()).toMatchObject({ feedbackAccepted: 8 });
    const second = await send(secret, notes.slice(8));
    const result = second.json<{ feedbackAccepted: number; rejected: { reason: string }[] }>();
    expect(result.feedbackAccepted).toBe(2);
    expect(result.rejected.map((r) => r.reason)).toEqual([
      'feedback:daily_limit',
      'feedback:daily_limit',
    ]);
  });

  it('accepts a batch of only feedback, but not an empty batch', async () => {
    const owner = await signup(t);
    const { secret } = await experience(owner);
    expect((await send(secret, [])).statusCode).toBe(400);
  });

  it('deletes feedback after the retention a member picks', async () => {
    const owner = await signup(t);
    const { orgId, projectId, secret } = await experience(owner);
    await send(secret, [note('Old feedback')]);
    const base = `/v1/orgs/${orgId}/projects/${projectId}/game-feedback`;
    expect((await call(t, owner, 'PUT', `${base}/settings`, { retentionDays: 3 })).statusCode).toBe(
      400,
    );
    const set = await call(t, owner, 'PUT', `${base}/settings`, { retentionDays: 7 });
    expect(set.statusCode, set.body).toBe(200);

    const maintenance = new AnalyticsMaintenance(t.db, new AuditLogService(t.db), {
      clock: () => new Date(Date.now() + 8 * 86_400_000),
    });
    const result = await maintenance.run({ orgIds: [orgId] });
    expect(result.feedbackPurged).toBe(1);
    const left = await withTenant(t.db, orgId, (tx) =>
      tx.playerFeedback.count({ where: { orgId, projectId } }),
    );
    expect(left).toBe(0);
  });

  it('hides another studio’s feedback (404)', async () => {
    const owner = await signup(t);
    const { orgId, projectId, secret } = await experience(owner);
    await send(secret, [note('Private to this studio')]);
    const list = await call(
      t,
      owner,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/game-feedback`,
    );
    const id = list.json<GameFeedbackListDto>().items[0]?.id ?? '';

    const stranger = await signup(t);
    const strangerOrg = await createOrg(t, stranger);
    const direct = await call(
      t,
      stranger,
      'GET',
      `/v1/orgs/${orgId}/projects/${projectId}/game-feedback`,
    );
    expect(direct.statusCode).toBe(404);
    const crossed = await call(
      t,
      stranger,
      'PATCH',
      `/v1/orgs/${strangerOrg}/projects/${projectId}/game-feedback/${id}`,
      { status: 'ARCHIVED' },
    );
    expect(crossed.statusCode).toBe(404);
    const crossedList = await call(
      t,
      stranger,
      'GET',
      `/v1/orgs/${strangerOrg}/projects/${projectId}/game-feedback`,
    );
    expect(crossedList.statusCode).toBe(404);
  });
});
