import { describe, expect, it } from 'vitest';
import { dueBefore, scheduleBucket } from './schedules.js';

describe('schedules', () => {
  it('knows when a period has passed', () => {
    const now = new Date('2026-10-26T12:00:00Z');
    expect(dueBefore('NONE', now)).toBeNull();
    expect(dueBefore('HOURLY', now)?.toISOString()).toBe('2026-10-26T11:00:00.000Z');
    expect(dueBefore('DAILY', now)?.toISOString()).toBe('2026-10-25T12:00:00.000Z');
    expect(dueBefore('WEEKLY', now)?.toISOString()).toBe('2026-10-19T12:00:00.000Z');
  });

  it('buckets a period so replicas agree', () => {
    const a = scheduleBucket('DAILY', new Date('2026-10-26T01:00:00Z'));
    const b = scheduleBucket('DAILY', new Date('2026-10-26T23:00:00Z'));
    const c = scheduleBucket('DAILY', new Date('2026-10-27T01:00:00Z'));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
