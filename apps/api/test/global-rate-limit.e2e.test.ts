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
