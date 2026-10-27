import { DemoMarketSource, MarketCollector } from '@luaflow/market';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, signup, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
const source = new DemoMarketSource('test');
beforeAll(async () => {
  t = await startTestApp({}, { jobs: null, marketSource: source });
  await new MarketCollector(t.db, source, { maxCalls: 200, chartEveryMs: 0 }).run();
});
afterAll(async () => {
  await t.close();
});

interface Market {
  games: { universeId: string; name: string; chartRank: number | null; change7: number | null }[];
  isDemo: boolean;
  collecting: boolean;
  tracked: number;
}

describe('market', () => {
  it('needs a signed-in person', async () => {
    const response = await t.http.inject({ method: 'GET', url: '/v1/market' });
    expect(response.statusCode).toBe(401);
  });

  it('lists rising games and Roblox charts from the labelled demo source', async () => {
    const person = await signup(t);
    const rising = await call(t, person, 'GET', '/v1/market?list=rising');
    expect(rising.statusCode, rising.body).toBe(200);
    const body = rising.json<Market>();
    expect(body).toMatchObject({ isDemo: true, collecting: true });
    expect(body.tracked).toBeGreaterThan(0);
    expect(body.games.length).toBeGreaterThan(0);
    expect(body.games.every((g) => g.name.startsWith('Sample') && (g.change7 ?? 0) > 0)).toBe(true);

    const chart = await call(t, person, 'GET', '/v1/market?list=chart-trending&limit=5');
    expect(chart.json<Market>().games.map((g) => g.chartRank)).toEqual([1, 2, 3, 4, 5]);

    const id = body.games[0]?.universeId ?? '';
    const detail = await call(t, person, 'GET', `/v1/market/games/${id}`);
    expect(detail.statusCode, detail.body).toBe(200);
    expect(detail.json<{ daily: unknown[] }>().daily.length).toBeGreaterThan(28);
  });

  it('rejects unknown lists, ids and links', async () => {
    const person = await signup(t);
    expect((await call(t, person, 'GET', '/v1/market?list=revenue')).statusCode).toBe(400);
    expect((await call(t, person, 'GET', '/v1/market/games/abc')).statusCode).toBe(400);
    expect((await call(t, person, 'GET', '/v1/market/games/123')).statusCode).toBe(404);
    const bad = await call(t, person, 'POST', '/v1/market/track', { link: 'hello' });
    expect(bad.statusCode).toBe(400);
    const good = await call(t, person, 'POST', '/v1/market/track', {
      link: 'https://www.roblox.com/games/900000003/Sample',
    });
    expect(good.statusCode, good.body).toBe(202);
  });
});
