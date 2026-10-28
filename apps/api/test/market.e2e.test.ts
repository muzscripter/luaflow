import { DemoMarketSource, MarketCollector } from '@luaflow/market';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createOrg, signup, startTestApp, type TestApp } from './helpers.js';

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

  it('searches Roblox for names the tracked set misses, and keeps search hits under trending', async () => {
    const person = await signup(t);
    const found = await call(t, person, 'GET', '/v1/market/roblox-search?q=ninja');
    expect(found.statusCode, found.body).toBe(200);
    const games = found.json<{ games: { name: string; sampledAt: string | null }[] }>().games;
    expect(games.length).toBeGreaterThan(0);
    expect(games.every((g) => g.name.toLowerCase().includes('ninja') && g.sampledAt)).toBe(true);
    expect((await call(t, person, 'GET', '/v1/market/roblox-search?q=x')).statusCode).toBe(400);
    const finder = await call(t, person, 'GET', '/v1/market/finder?q=ninja&sort=trending');
    expect(finder.json<{ total: number }>().total).toBeGreaterThan(0);
  });
});

interface Card {
  universeId: string;
  name: string;
  genre: string | null;
  playing: number | null;
  change7: number | null;
  likeRatio: number | null;
  momentum: string | null;
}

describe('market discovery', () => {
  it('builds discovery sections, each a finder preset', async () => {
    const person = await signup(t);
    const res = await call(t, person, 'GET', '/v1/market/discover?window=7d');
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json<{ sections: { key: string; games: Card[] }[]; isDemo: boolean }>();
    expect(body.isDemo).toBe(true);
    expect(body.sections.map((s) => s.key)).toContain('found-early');
    const popular = body.sections.find((s) => s.key === 'popular')?.games ?? [];
    expect(popular.length).toBeGreaterThan(0);
    const counts = popular.map((g) => g.playing ?? 0);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    const drops = body.sections.find((s) => s.key === 'drops')?.games ?? [];
    expect(drops.every((g) => (g.change7 ?? 0) < 0)).toBe(true);
  });

  it('combines finder filters and paginates without losing them', async () => {
    const person = await signup(t);
    const url = '/v1/market/finder?genre=Simulation&minPlaying=10&sort=popularity&pageSize=3';
    const first = await call(t, person, 'GET', url);
    expect(first.statusCode, first.body).toBe(200);
    const page1 = first.json<{ games: Card[]; total: number }>();
    expect(page1.games.length).toBeGreaterThan(0);
    expect(page1.games.every((g) => g.genre === 'Simulation' && (g.playing ?? 0) >= 10)).toBe(true);
    const second = await call(t, person, 'GET', `${url}&page=2`);
    const page2 = second.json<{ games: Card[]; total: number }>();
    expect(page2.total).toBe(page1.total);
    expect(page2.games.some((g) => page1.games.some((p) => p.universeId === g.universeId))).toBe(
      false,
    );
    // Advanced filters are plan-gated server-side (Individual cannot use them).
    const growing = await call(t, person, 'GET', '/v1/market/finder?minGrowth7d=5&sort=growth');
    expect(growing.statusCode).toBe(402);
    const momentum = await call(t, person, 'GET', '/v1/market/finder?momentum=declining');
    expect(momentum.statusCode).toBe(402);
    expect((await call(t, person, 'GET', '/v1/market/finder?sort=revenue')).statusCode).toBe(400);
    expect((await call(t, person, 'GET', '/v1/market/finder?bogus=1')).statusCode).toBe(400);
    const facets = await call(t, person, 'GET', '/v1/market/facets');
    expect(facets.json<{ genres: { name: string }[] }>().genres.length).toBeGreaterThan(0);
    const themes = await call(t, person, 'GET', '/v1/market/themes');
    expect(themes.statusCode, themes.body).toBe(200);
    expect(themes.json<{ themes: { games: number }[] }>().themes.every((x) => x.games >= 3)).toBe(
      true,
    );
  });

  it('serves opportunities, intel, compare and studios', async () => {
    const person = await signup(t);
    const opp = await call(t, person, 'GET', '/v1/market/opportunities?kind=all');
    expect(opp.statusCode, opp.body).toBe(200);
    const cards = opp.json<{
      cards: { game: Card; reasons: { text: string }[]; daily: unknown[] }[];
      counts: Record<string, number>;
      locked: {
        visible: number;
        hidden: number;
        previews: { locked: true; slot: number; genre: string | null }[];
      } | null;
    }>();
    expect(cards.cards.length).toBeGreaterThan(0);
    expect(cards.cards.length).toBeLessThanOrEqual(3);
    expect(cards.cards[0]?.reasons.length).toBeGreaterThan(0);
    expect(cards.counts.all).toBeGreaterThan(0);
    if ((cards.counts.all ?? 0) > 3) {
      expect(cards.locked?.visible).toBe(3);
      expect(cards.locked?.previews.every((p) => p.locked === true)).toBe(true);
      // Locked teasers must not identify the game or include scored fields.
      expect(cards.locked?.previews[0]).not.toHaveProperty('universeId');
      expect(cards.locked?.previews[0]).not.toHaveProperty('name');
      expect(cards.locked?.previews[0]).not.toHaveProperty('reasons');
      expect(cards.locked?.previews[0]).not.toHaveProperty('daily');
    }

    const unlock = await call(t, person, 'GET', '/v1/market/unlock?feature=market.opportunities');
    expect(unlock.statusCode, unlock.body).toBe(200);
    expect(unlock.json<{ feature: string; cta: { href: string } }>()).toMatchObject({
      feature: 'market.opportunities',
      cta: { href: 'billing' },
    });

    const id = cards.cards[0]?.game.universeId ?? '';
    const intel = await call(t, person, 'GET', `/v1/market/intel/${id}`);
    expect(intel.statusCode, intel.body).toBe(200);
    const detail = intel.json<{
      daily: unknown[];
      hourly: unknown[];
      milestones: unknown[];
      locked: { depth: string } | null;
      profile: { robloxUrl: string; estimates: { visitMinutes: number | null } };
    }>();
    expect(detail.daily.length).toBeGreaterThan(28);
    expect(detail.profile.robloxUrl).toMatch(/^https:\/\/www\.roblox\.com\/games\//);
    expect(detail.milestones.length).toBeGreaterThan(0);
    // Individual gets summary intel only — paid fields stripped.
    expect(detail.hourly).toEqual([]);
    expect(detail.locked?.depth).toBe('summary');
    expect(detail.profile.estimates.visitMinutes).toBeNull();

    const other = cards.cards[1]?.game.universeId ?? id;
    const compare = await call(t, person, 'GET', `/v1/market/compare?ids=${id},${other}`);
    expect(compare.json<{ games: unknown[] }>().games.length).toBe(id === other ? 1 : 2);
    expect((await call(t, person, 'GET', '/v1/market/compare?ids=1,2,3,4,5')).statusCode).toBe(400);
    // Individual compare cap is 2; three ids are a plan lock, not a validation error.
    const third = cards.cards[2]?.game.universeId ?? other;
    const over = await call(t, person, 'GET', `/v1/market/compare?ids=${id},${other},${third}`);
    if (id !== other && other !== third && id !== third) {
      expect(over.statusCode).toBe(402);
    }

    const studios = await call(t, person, 'GET', '/v1/market/studios?sort=players');
    expect(studios.statusCode, studios.body).toBe(200);
    const studio = studios.json<{ studios: { type: string; creatorId: string; games: number }[] }>()
      .studios[0];
    expect(studio?.games).toBeGreaterThan(0);
    const profile = await call(
      t,
      person,
      'GET',
      `/v1/market/studios/${studio?.type}/${studio?.creatorId}`,
    );
    expect(profile.statusCode, profile.body).toBe(200);
    expect(profile.json<{ games: Card[] }>().games.length).toBe(studio?.games);
  });
});

describe('saved market games', () => {
  it('saves games into lists with notes, privately per member and studio', async () => {
    const owner = await signup(t);
    const orgId = await createOrg(t, owner);
    const finder = await call(t, owner, 'GET', '/v1/market/finder?sort=popularity&pageSize=2');
    const [a, b] = finder.json<{ games: Card[] }>().games;
    const base = `/v1/orgs/${orgId}/market`;

    expect(
      (await call(t, owner, 'POST', `${base}/saved`, { universeId: a?.universeId })).statusCode,
    ).toBe(204);
    const list = await call(t, owner, 'POST', `${base}/lists`, { name: 'Competitors' });
    expect(list.statusCode, list.body).toBe(201);
    const listId = list.json<{ list: { id: string } }>().list.id;
    expect(
      (await call(t, owner, 'POST', `${base}/lists`, { name: 'Competitors' })).statusCode,
    ).toBe(409);
    const added = await call(t, owner, 'PUT', `${base}/lists/${listId}/games/${b?.universeId}`);
    expect(added.statusCode, added.body).toBe(204);
    const noted = await call(t, owner, 'PATCH', `${base}/saved/${a?.universeId}`, {
      note: 'Study the first-session tutorial',
      alerts: false,
    });
    expect(noted.statusCode, noted.body).toBe(204);

    const saved = await call(t, owner, 'GET', `${base}/saved`);
    expect(saved.statusCode, saved.body).toBe(200);
    const body = saved.json<{
      saved: { game: Card; note: string | null; alerts: boolean; listIds: string[] }[];
      lists: { id: string; games: number }[];
    }>();
    expect(body.saved).toHaveLength(2);
    expect(body.saved.find((s) => s.game.universeId === a?.universeId)).toMatchObject({
      note: 'Study the first-session tutorial',
      alerts: false,
    });
    expect(body.saved.find((s) => s.game.universeId === b?.universeId)?.listIds).toEqual([listId]);
    expect(body.lists).toEqual([expect.objectContaining({ id: listId, games: 1 })]);
    const ids = await call(t, owner, 'GET', `${base}/saved-ids`);
    expect(ids.json<{ ids: string[] }>().ids.sort()).toEqual([a?.universeId, b?.universeId].sort());

    // Another member of the same studio sees none of it; an outsider gets 404.
    const outsider = await signup(t);
    expect((await call(t, outsider, 'GET', `${base}/saved`)).statusCode).toBe(404);
    expect(
      (await call(t, outsider, 'POST', `${base}/saved`, { universeId: a?.universeId })).statusCode,
    ).toBe(404);
    expect((await call(t, outsider, 'DELETE', `${base}/lists/${listId}`)).statusCode).toBe(404);
    const otherOrg = await createOrg(t, outsider);
    expect(
      (await call(t, outsider, 'DELETE', `/v1/orgs/${otherOrg}/market/lists/${listId}`)).statusCode,
    ).toBe(404);

    expect((await call(t, owner, 'DELETE', `${base}/saved/${b?.universeId}`)).statusCode).toBe(204);
    const after = await call(t, owner, 'GET', `${base}/saved`);
    const left = after.json<{ saved: unknown[]; lists: { games: number }[] }>();
    expect(left.saved).toHaveLength(1);
    expect(left.lists[0]?.games).toBe(0);
    expect((await call(t, owner, 'DELETE', `${base}/lists/${listId}`)).statusCode).toBe(204);
  });
});
