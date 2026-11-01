import { SEEDED_POLICY_VERSIONS } from '@luaflow/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, WEB_ORIGIN, startTestApp, uniqueEmail, type TestApp } from './helpers.js';

/**
 * Render’s public edge is Cloudflare + a load balancer. The website then rewrites /v1 to the
 * private API, so the API’s socket peer is Next and X-Forwarded-For still carries CF + Render.
 * TRUST_PROXY_HOPS=3 must recover the real client and ignore spoofed left-hand entries.
 */
const policyVersions = {
  termsVersion: SEEDED_POLICY_VERSIONS.TERMS,
  dataUseVersion: SEEDED_POLICY_VERSIONS.DATA_USE,
  ageConfirmed: true as const,
};

describe('proxy trust hops', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp({ TRUST_PROXY_HOPS: '3' });
  });

  afterAll(async () => {
    await t.close();
  });

  it('records the real client IP behind Cloudflare, Render and the Next rewrite', async () => {
    const email = uniqueEmail();
    const response = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      remoteAddress: '10.0.0.5',
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/json',
        // spoofed, real client, Cloudflare edge, Render LB
        'x-forwarded-for': '198.51.100.9, 203.0.113.77, 104.16.1.1, 10.1.2.3',
      },
      payload: { email, password: PASSWORD, displayName: 'Proxy User', ...policyVersions },
    });
    expect(response.statusCode).toBe(201);

    const user = await t.db.user.findUniqueOrThrow({ where: { email } });
    const log = await t.db.auditLog.findFirst({
      where: { action: 'auth.signup', actorUserId: user.id },
    });
    expect(log?.ipAddress).toBe('203.0.113.77');
  });

  it('does not treat a spoofed address as the client when hops are exact', async () => {
    const email = uniqueEmail();
    const response = await t.http.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      remoteAddress: '10.0.0.5',
      headers: {
        origin: WEB_ORIGIN,
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.77, 104.16.1.1, 10.1.2.3',
      },
      payload: { email, password: PASSWORD, displayName: 'Proxy User', ...policyVersions },
    });
    expect(response.statusCode).toBe(201);

    const user = await t.db.user.findUniqueOrThrow({ where: { email } });
    const log = await t.db.auditLog.findFirst({
      where: { action: 'auth.signup', actorUserId: user.id },
    });
    expect(log?.ipAddress).toBe('203.0.113.77');
  });
});
