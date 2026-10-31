import { MarketFinderQuerySchema } from '@luaflow/contracts';
import { createPrismaClient } from '@luaflow/db';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { MarketDiscoveryService } from './discovery.service.js';
import { MarketService } from './market.service.js';
import { TrendBriefService, type BriefWriter } from './trend-brief.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required for integration tests');
const db = createPrismaClient({ databaseUrl });
const DAY = 86_400_000;

afterAll(async () => {
  await db.$disconnect();
});

// A far-future clock per run: only this run's games are fresh then, and its days are its own.
const year = 2200 + Math.floor(Math.random() * 7000);
const day = (offset: number) => new Date(Date.UTC(year, 0, 10 + offset, 12));
const NOW = day(0);
const theme = `zt${Math.random().toString(36).slice(2, 8)}`;
const base = 8_000_000_000 + Math.floor(Math.random() * 1_000_000_000);

async function seed() {
  for (let i = 0; i < 5; i++) {
    const universeId = String(base + i);
    await db.marketUniverse.create({
      data: {
        universeId,
        rootPlaceId: universeId,
        name: `${theme} game ${i}`,
        source: 'chart',
        tags: [theme],
        sampledAt: NOW,
        robloxCreatedAt: new Date(NOW.getTime() - 30 * DAY),
        avg1: 300 + i * 10,
        prior1: 150,
        playing: 320,
        upVotes: 90,
        downVotes: 10,
      },
    });
    // A theme that dipped, then climbed for six days up to yesterday; today has no reading yet,
    // which must not count as a drop.
    const curve = [200, 180, 160, 170, 220, 260, 300, 330, 360];
    for (const [d, avg] of curve.entries()) {
      await db.marketDaily.create({
        data: {
          universeId,
          day: new Date(NOW.getTime() - (curve.length - d) * DAY),
          avg,
          peak: avg,
          low: avg,
          samples: 8,
        },
      });
    }
  }
}

const writer = (text: string): BriefWriter & { write: ReturnType<typeof vi.fn> } => ({
  model: 'claude-haiku-5-5',
  write: vi.fn(() =>
    Promise.resolve({ text, inputTokens: 900, outputTokens: 120, model: 'claude-haiku-5-5' }),
  ),
});

const service = (clock: Date, w: BriefWriter, dailyTokens = 20_000) => {
  const market = new MarketService(db, null, { clock: () => clock, megaTop: 1_000_000 });
  return {
    market,
    brief: new TrendBriefService(db, market, w, {
      dailyTokens,
      maxOutputTokens: 800,
      clock: () => clock,
    }),
  };
};

describe('daily AI trend cards', () => {
  it('writes one card per rising theme from computed stats, once a day, shown to everyone', async () => {
    await seed();
    const answer = JSON.stringify({
      cards: [
        { theme, title: 'Riders are back', summary: 'Short rounds and wheelies.', layout: 'bars' },
        { theme: 'invented', title: 'x', summary: 'y', layout: 'spark' },
      ],
    });
    const w = writer(answer);
    const { brief, market } = service(NOW, w);

    expect(await brief.runDaily()).toMatchObject({ status: 'stored', cards: 1 });
    expect(await brief.runDaily()).toEqual({ status: 'exists' });
    expect(w.write).toHaveBeenCalledTimes(1);
    const prompt = (w.write.mock.calls[0]![0] as { user: string; maxTokens: number }).user;
    expect(prompt).toContain(theme);
    expect(w.write.mock.calls[0]![0]).toMatchObject({ maxTokens: 800 });

    const insights = await market.trendInsights();
    expect(insights.risingBasis).toBe('24h');
    expect(insights.weeklyInDays).toBeGreaterThan(0);
    expect(insights.themes.find((t) => t.theme === theme)).toMatchObject({ games: 5 });
    const card = insights.brief?.cards.find((c) => c.theme === theme);
    expect(card).toMatchObject({
      title: 'Riders are back',
      layout: 'bars',
      // The rise began six days ago: inside a week, so emerging.
      stage: 'emerging',
      basis: '24h',
      games: 5,
      since: new Date(NOW.getTime() - 7 * DAY).toISOString().slice(0, 10),
    });
    expect(card?.series.at(-1)).toBe(1800);
    expect(insights.brief?.cards.some((c) => c.theme === 'invented')).toBe(false);
    expect(insights.rising[0]?.spark).toHaveLength(7);
  });

  it('never calls past the daily token cap, and a bad answer still uses up the day', async () => {
    const freshAt = (clock: Date) =>
      db.marketUniverse.updateMany({ where: { tags: { has: theme } }, data: { sampledAt: clock } });
    await freshAt(day(1));
    const capped = writer('{}');
    expect(await service(day(1), capped, 50).brief.runDaily()).toEqual({ status: 'over_cap' });
    expect(capped.write).not.toHaveBeenCalled();

    await freshAt(day(2));
    const nonsense = writer('I cannot help with that.');
    const { brief } = service(day(2), nonsense);
    expect(await brief.runDaily()).toEqual({ status: 'bad_answer' });
    expect(await brief.runDaily()).toEqual({ status: 'exists' });
    expect(nonsense.write).toHaveBeenCalledTimes(1);
  });
});

describe('finder by theme tag', () => {
  it('lists the games that carry a stored tag, whatever their names say', async () => {
    const finder = new MarketDiscoveryService(db, null, { clock: () => NOW });
    // The theme's games have no weekly history yet: a trending sort must still list them.
    const result = await finder.finder(
      MarketFinderQuerySchema.parse({ tag: theme, sort: 'trending' }),
    );
    expect(result.games.map((g) => g.universeId).sort()).toEqual(
      [0, 1, 2, 3, 4].map((i) => String(base + i)),
    );
  });
});
