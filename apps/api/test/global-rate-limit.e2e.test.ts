import { expect, it } from 'vitest';
import { startTestApp } from './helpers.js';

it('keeps a global IP ceiling when route credentials and cookies rotate', async () => {
  const limited = await startTestApp({ GLOBAL_RATE_LIMIT_PER_MINUTE: '3' });
  try {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      const response = await limited.http.inject({
        method: 'GET',
        url: '/v1/ingest/ping',
        headers: {
          authorization: `Bearer invented-${i}`,
          cookie: `__Host-lf_session=invented-${i}`,
        },
      });
      statuses.push(response.statusCode);
      if (i >= 3) {
        expect(response.json()).toMatchObject({ error: { code: 'rate_limited' } });
        expect(response.headers['retry-after']).toBeDefined();
      }
    }
    expect(statuses).toEqual([401, 401, 401, 429, 429]);
  } finally {
    await limited.close();
  }
});

it('gives GET /auth/me and /orgs their own larger per-IP bucket', async () => {
  const limited = await startTestApp({ GLOBAL_RATE_LIMIT_PER_MINUTE: '3' });
  try {
    // Session reads don't spend the main budget...
    for (const url of ['/v1/auth/me', '/v1/orgs', '/v1/auth/me', '/v1/orgs']) {
      const response = await limited.http.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(401);
    }
    const main = await limited.http.inject({ method: 'GET', url: '/v1/ingest/ping' });
    expect(main.statusCode).toBe(401);

    // ...and still stop at four times the global budget, keyed by IP, whatever the cookie.
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) {
      const response = await limited.http.inject({
        method: 'GET',
        url: i % 2 ? '/v1/orgs' : '/v1/auth/me',
        headers: { cookie: `__Host-lf_session=invented-${i}` },
      });
      statuses.push(response.statusCode);
    }
    // 4 used above + 8 more reach the 12-request bucket; the last 2 are limited.
    expect(statuses).toEqual([401, 401, 401, 401, 401, 401, 401, 401, 429, 429]);
  } finally {
    await limited.close();
  }
});
