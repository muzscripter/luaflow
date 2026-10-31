import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PASSWORD,
  WEB_ORIGIN,
  call,
  createOrg,
  signup,
  startTestApp,
  uniqueEmail,
  type TestApp,
} from './helpers.js';

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});

afterAll(async () => {
  await t.close();
});

describe('policy acceptance and AI improvement opt-in', () => {
  it('publishes current DRAFT policies and records acceptance at signup', async () => {
    const current = await t.http.inject({ method: 'GET', url: '/v1/auth/policies/current' });
    expect(current.statusCode).toBe(200);
    const body = current.json<{
      banner: string;
      documents: { kind: string; version: string; draft: boolean; contentHash: string }[];
    }>();
    expect(body.banner).toMatch(/DRAFT/i);
    expect(body.documents.map((d) => d.kind).sort()).toEqual(['DATA_USE', 'TERMS']);
    expect(body.documents.every((d) => d.draft && d.contentHash.length === 64)).toBe(true);

    const client = await signup(t);
    const me = await call(t, client, 'GET', '/v1/auth/me');
    expect(me.statusCode).toBe(200);
    const auth = me.json<{
      needsPolicyAcceptance: boolean;
      user: { aiImprovementOptIn: boolean };
    }>();
    expect(auth.needsPolicyAcceptance).toBe(false);
    expect(auth.user.aiImprovementOptIn).toBe(false);

    const rows = await t.db.policyAcceptance.findMany({ where: { userId: client.userId } });
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.ipHash === null || row.ipHash.length === 64)).toBe(true);
    const audits = await t.db.auditLog.findMany({
      where: { actorUserId: client.userId, action: 'auth.policy.accepted' },
    });
    expect(audits).toHaveLength(2);
    expect(audits.every((row) => (row.metadata as { ageConfirmed?: unknown }).ageConfirmed)).toBe(
      true,
    );
  });

  it('refuses sign-up without the 13+ confirmation', async () => {
    const docs = (await t.http.inject({ method: 'GET', url: '/v1/auth/policies/current' })).json<{
      documents: { kind: string; version: string }[];
    }>().documents;
    const payload = {
      email: uniqueEmail(),
      password: PASSWORD,
      displayName: 'No Age',
      termsVersion: docs.find((d) => d.kind === 'TERMS')?.version,
      dataUseVersion: docs.find((d) => d.kind === 'DATA_USE')?.version,
    };
    for (const extra of [{}, { ageConfirmed: false }]) {
      const response = await t.http.inject({
        method: 'POST',
        url: '/v1/auth/signup',
        headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
        payload: { ...payload, ...extra },
      });
      expect(response.statusCode).toBe(400);
      expect(JSON.stringify(response.json())).toContain('ageConfirmed');
    }
    expect(await t.db.user.findUnique({ where: { email: payload.email } })).toBeNull();
  });

  it('defaults AI improvement off and toggles with an audit trail', async () => {
    const client = await signup(t);
    const before = await call(t, client, 'GET', '/v1/auth/ai-improvement');
    expect(before.statusCode).toBe(200);
    expect(before.json<{ optedIn: boolean }>()).toMatchObject({ optedIn: false });

    const on = await call(t, client, 'PATCH', '/v1/auth/ai-improvement', { optedIn: true });
    expect(on.statusCode).toBe(200);
    expect(on.json<{ optedIn: boolean; consentVersion: string | null }>()).toMatchObject({
      optedIn: true,
    });
    expect(on.json<{ consentVersion: string | null }>().consentVersion).toBeTruthy();

    const off = await call(t, client, 'PATCH', '/v1/auth/ai-improvement', { optedIn: false });
    expect(off.statusCode).toBe(200);
    expect(off.json<{ optedIn: boolean }>()).toMatchObject({ optedIn: false });

    const logs = await t.db.auditLog.findMany({
      where: {
        actorUserId: client.userId,
        action: { in: ['auth.ai_improvement.opted_in', 'auth.ai_improvement.opted_out'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs.map((row) => row.action)).toEqual([
      'auth.ai_improvement.opted_in',
      'auth.ai_improvement.opted_out',
    ]);
  });

  it('blocks studio routes until stale policies are re-accepted', async () => {
    const client = await signup(t);
    const orgId = await createOrg(t, client);

    await t.db.policyAcceptance.deleteMany({ where: { userId: client.userId } });
    const blocked = await call(t, client, 'GET', `/v1/orgs/${orgId}`);
    expect(blocked.statusCode).toBe(403);
    expect(
      blocked.json<{ error: { details?: { message: string }[] } }>().error.details?.[0],
    ).toMatchObject({
      message: 'needs_acceptance',
    });

    const versions = (
      await t.http.inject({ method: 'GET', url: '/v1/auth/policies/current' })
    ).json<{ documents: { kind: string; version: string }[] }>().documents;
    const body = {
      termsVersion: versions.find((d) => d.kind === 'TERMS')?.version,
      dataUseVersion: versions.find((d) => d.kind === 'DATA_USE')?.version,
    };
    // Without the 13+ confirmation the server refuses, whatever the web form did.
    const noAge = await call(t, client, 'POST', '/v1/auth/policies/accept', body);
    expect(noAge.statusCode).toBe(400);
    expect(JSON.stringify(noAge.json())).toContain('ageConfirmed');
    const accepted = await call(t, client, 'POST', '/v1/auth/policies/accept', {
      ...body,
      ageConfirmed: true,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json<{ needsAcceptance: boolean }>().needsAcceptance).toBe(false);
    expect((await call(t, client, 'GET', `/v1/orgs/${orgId}`)).statusCode).toBe(200);
  });
});
