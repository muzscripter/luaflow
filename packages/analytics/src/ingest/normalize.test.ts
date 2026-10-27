import type { IngestBatch } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { environmentOf, normalizeBatch, rollUp } from './normalize.js';

const now = new Date('2026-10-27T12:00:00Z');
const salt = new Uint8Array(32).fill(1);

function batch(events: unknown[]): IngestBatch {
  return {
    sdk: { name: 'shiplua-roblox', version: '0.1.0' },
    server: { placeId: '1', placeVersion: 42, build: '1.2.0', jobId: 'job-abc' },
    players: { '100': { platform: 'mobile', country: 'US' } },
    events,
  };
}

const event = (overrides: Record<string, unknown> = {}) => ({
  id: `evt-${Math.random().toString(36).slice(2, 12)}`,
  category: 'design',
  name: 'Quest:Complete:Dragon',
  ts: now.getTime() - 1000,
  userId: '100',
  ...overrides,
});

describe('normalizeBatch', () => {
  it('pseudonymizes players and attaches server and player context', () => {
    const { events, rejections } = normalizeBatch(batch([event()]), salt, now);
    expect(rejections).toEqual([]);
    expect(events[0]).toMatchObject({
      platform: 'mobile',
      country: 'US',
      build: '1.2.0',
      placeVersion: 42,
    });
    expect(events[0]?.playerKey).toHaveLength(32);
    expect(JSON.stringify(events)).not.toContain('"100"');
    expect(JSON.stringify(events)).not.toContain('job-abc');
  });

  it('refuses bad events one by one and keeps the rest', () => {
    const { events, rejections } = normalizeBatch(
      batch([
        event(),
        event({ name: 'bad name!' }),
        event({ ts: now.getTime() - 8 * 86_400_000 }),
        event({ ts: now.getTime() + 3_600_000 }),
        event({ userId: undefined }),
        event({ category: 'purchase', value: -5 }),
        event({ extra: true }),
      ]),
      salt,
      now,
    );
    expect(events).toHaveLength(1);
    expect(rejections.map((r) => r.reason)).toEqual([
      'invalid:name',
      'too_old',
      'in_future',
      'missing:userId',
      'invalid:value',
      'invalid:event',
    ]);
    expect(JSON.stringify(rejections)).not.toContain('"userId"');
  });

  it('drops repeats inside a batch and clamps session length and future skew', () => {
    const repeated = event({ category: 'session_end', value: 999_999, ts: now.getTime() + 60_000 });
    const { events } = normalizeBatch(batch([repeated, repeated]), salt, now);
    expect(events).toHaveLength(1);
    expect(events[0]?.value).toBe(86_400);
    expect(events[0]?.occurredAt.getTime()).toBe(now.getTime());
  });

  it('allows performance events without a player', () => {
    const { events } = normalizeBatch(
      batch([event({ category: 'performance', name: 'Server:FPS', userId: undefined, value: 58 })]),
      salt,
      now,
    );
    expect(events[0]?.playerKey).toBeNull();
  });
});

describe('rollUp', () => {
  it('sums sessions, playtime, purchases and keeps the latest level per player-day', () => {
    const { events } = normalizeBatch(
      batch([
        event({ category: 'session_start', name: 'Session:Start' }),
        event({ category: 'session_end', name: 'Session:End', value: 300 }),
        event({ category: 'purchase', name: 'GamePass:1', value: 99 }),
        event({ category: 'progression', name: 'Complete:World1', properties: { level: 3 } }),
      ]),
      salt,
      now,
    );
    const [delta] = rollUp(events);
    expect(delta).toMatchObject({
      day: '2026-10-27',
      sessions: 1,
      playtimeSeconds: 300,
      purchases: 1,
      robux: 99,
      events: 4,
      level: 3,
    });
  });
});

describe('environmentOf', () => {
  it('reads the environment from the key prefix', () => {
    expect(environmentOf('slk_live_x')).toBe('LIVE');
    expect(environmentOf('slk_test_x')).toBe('TEST');
    expect(environmentOf('lfs_x')).toBeNull();
  });
});
