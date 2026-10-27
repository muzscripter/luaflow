import { describe, expect, it } from 'vitest';
import { nextRunAt } from './schedule.js';

const now = new Date('2026-10-27T12:00:00.000Z');

describe('nextRunAt', () => {
  it('is one interval after the last run', () => {
    expect(nextRunAt('DAILY', new Date('2026-10-27T09:30:00.000Z'), now)).toBe(
      '2026-10-28T09:30:00.000Z',
    );
    expect(nextRunAt('WEEKLY', new Date('2026-10-26T12:00:00.000Z'), now)).toBe(
      '2026-11-02T12:00:00.000Z',
    );
  });

  it('is now when the agent never ran or is overdue', () => {
    expect(nextRunAt('HOURLY', null, now)).toBe(now.toISOString());
    expect(nextRunAt('HOURLY', new Date('2026-10-27T08:00:00.000Z'), now)).toBe(now.toISOString());
  });
});
