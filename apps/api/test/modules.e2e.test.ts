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

async function join(owner: Client, orgId: string, role: string): Promise<Client> {
  const member = await signup(t);
  await call(t, owner, 'POST', `/v1/orgs/${orgId}/invitations`, { email: member.email, role });
  const accepted = await call(t, member, 'POST', '/v1/invitations/accept', {
    token: lastMailToken(t, 'invitation', member.email),
  });
  expect(accepted.statusCode, accepted.body).toBe(200);
  return member;
}

type Modules = { items: { id: string; enabled: boolean; updatedAt: string | null }[] };

describe('Studio modules', () => {
  it('are all on by default, and only owners and admins turn them off', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const dev = await join(owner, orgId, 'DEVELOPER');

    const start = await call(t, dev, 'GET', `/v1/orgs/${orgId}/modules`);
    expect(start.statusCode, start.body).toBe(200);
    const items = start.json<Modules>().items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((m) => m.enabled && m.updatedAt === null)).toBe(true);

    const denied = await call(t, dev, 'PUT', `/v1/orgs/${orgId}/modules/valuation`, {
      enabled: false,
    });
    expect(denied.statusCode).toBe(403);

    const off = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/modules/valuation`, {
      enabled: false,
    });
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json<{ module: { enabled: boolean } }>().module.enabled).toBe(false);
    const seen = (await call(t, dev, 'GET', `/v1/orgs/${orgId}/modules`)).json<Modules>();
    expect(seen.items.find((m) => m.id === 'valuation')?.enabled).toBe(false);

    const log = await call(t, owner, 'GET', `/v1/orgs/${orgId}/audit-log`);
    expect(log.body).toContain('org.module_disabled');

    const unknown = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/modules/nope`, {
      enabled: false,
    });
    expect(unknown.statusCode).toBe(400);
    const extra = await call(t, owner, 'PUT', `/v1/orgs/${orgId}/modules/market`, {
      enabled: false,
      everyone: true,
    });
    expect(extra.statusCode).toBe(400);
  });

  it("hides another studio's modules: non-members get 404", async () => {
    const a = await signup(t);
    const orgA = await createOrg(t, a);
    const b = await signup(t);
    await createOrg(t, b);

    expect((await call(t, b, 'GET', `/v1/orgs/${orgA}/modules`)).statusCode).toBe(404);
    const write = await call(t, b, 'PUT', `/v1/orgs/${orgA}/modules/market`, { enabled: false });
    expect(write.statusCode).toBe(404);
    const own = (await call(t, a, 'GET', `/v1/orgs/${orgA}/modules`)).json<Modules>();
    expect(own.items.find((m) => m.id === 'market')?.enabled).toBe(true);
  });
});
