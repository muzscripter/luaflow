import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, startTestApp, uniqueEmail, type TestApp } from './helpers.js';

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp({ LOGIN_RATE_LIMIT_PER_MINUTE: '3' });
});

afterAll(async () => {
  await t.close();
});

describe('rate limiting', () => {
  it('limits login attempts per IP and answers in the public error shape', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const response = await call(t, null, 'POST', '/v1/auth/login', {
        email: uniqueEmail(),
        password: 'whatever it is',
      });
      statuses.push(response.statusCode);
      if (response.statusCode === 429) {
        expect(response.json()).toMatchObject({ error: { code: 'rate_limited' } });
        expect(response.headers['retry-after']).toBeDefined();
      }
    }
    expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
    expect(statuses.slice(3)).toEqual([429, 429]);
  });

  it('does not reset the ingest bearer budget when unrelated cookies change', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) {
      const response = await t.http.inject({
        method: 'GET',
        url: '/v1/ingest/ping',
        headers: {
          authorization: 'Bearer slk_invalid_but_constant',
          cookie: `__Host-lf_session=unrelated-${i}`,
        },
      });
      statuses.push(response.statusCode);
    }
    expect(statuses.slice(0, 30)).toEqual(Array(30).fill(401));
    expect(statuses[30]).toBe(429);
  });
});
