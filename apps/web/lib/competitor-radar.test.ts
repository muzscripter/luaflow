import type { MarketCardDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { competitorRadar, radarPrompt } from './competitor-radar.js';

const NOW = Date.parse('2026-11-01T12:00:00Z');
const card = (id: string, change7: number | null, patch: Partial<MarketCardDto> = {}) =>
  ({
    universeId: id,
    name: `Game ${id}`,
    iconUrl: null,
    thumbnailUrl: null,
    playing: 100,
    change7,
    updatedAt: null,
    updateDriven: false,
    chartRank: null,
    momentum: null,
    foundEarly: false,
    why: null,
    ...patch,
  }) as unknown as MarketCardDto;

describe('competitor radar', () => {
  it('keeps games that grew 10%+, fastest first, never the own game', () => {
    const rows = competitorRadar(
      [card('1', 0.05), card('2', 0.4), card('3', 0.12), card('own', 0.9), card('4', null)],
      'own',
      NOW,
    );
    expect(rows.map((r) => r.universeId)).toEqual(['2', '3']);
  });

  it('says what changed from public facts', () => {
    const [row] = competitorRadar(
      [
        card('1', 0.3, {
          updatedAt: '2026-10-31T09:00:00Z',
          updateDriven: true,
          chartRank: 12,
          momentum: 'breakout',
        }),
      ],
      null,
      NOW,
    );
    expect(row?.changed).toEqual([
      'Published an update yesterday, so the growth may come from it',
      'On a Roblox chart at #12',
      'Breaking out: much faster growth than usual',
    ]);
  });

  it('falls back to the stored why, and words the prompt', () => {
    const rows = competitorRadar(
      [card('1', 0.2, { why: 'Most favorites gained this week' })],
      null,
      NOW,
    );
    expect(rows[0]?.changed).toEqual(['Most favorites gained this week']);
    expect(radarPrompt('Bike Obby', rows)).toContain(
      'Game 1 (+20% this week; Most favorites gained this week)',
    );
  });
});
