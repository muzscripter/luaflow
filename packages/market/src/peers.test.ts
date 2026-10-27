import { describe, expect, it } from 'vitest';
import { comparePeers, type PeerRow } from './peers.js';

const now = new Date('2026-10-27T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const row = (id: string, overrides: Partial<PeerRow>): PeerRow => ({
  universeId: id,
  rootPlaceId: `p${id}`,
  name: `Game ${id}`,
  genre: 'Simulation',
  avg7: 100,
  prior7: 100,
  upVotes: 90,
  downVotes: 10,
  robloxUpdatedAt: daysAgo(3),
  ...overrides,
});

describe('comparePeers', () => {
  it('keeps same-genre games of a similar size and summarizes them', () => {
    const game = row('1', { avg7: 100 });
    const result = comparePeers(
      game,
      [
        game,
        row('2', { avg7: 150, prior7: 100, robloxUpdatedAt: daysAgo(2) }),
        row('3', {
          avg7: 60,
          prior7: 80,
          robloxUpdatedAt: daysAgo(40),
          upVotes: 70,
          downVotes: 30,
        }),
        row('4', { avg7: 5000 }),
        row('5', { genre: 'Obby', avg7: 100 }),
      ],
      now,
    );
    expect(result.peers.map((p) => p.universeId)).toEqual(['2', '3']);
    expect(result.summary).toMatchObject({
      peers: 2,
      growingPeers: 1,
      growingUpdatedInLast7Days: 1,
      shareUpdatedInLast7Days: 0.5,
      medianLikeRatio: 0.8,
    });
    expect(result.game.url).toBe('https://www.roblox.com/games/p1');
  });
});
