import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { WATCH_MS, latestSeen, pollInterval, setupStatus } from './ai-setup';

const start = Date.parse('2026-10-29T10:00:00Z');

describe('setupStatus', () => {
  it('waits when nothing was seen', () => {
    expect(setupStatus(null, start, start + 1000)).toEqual({ kind: 'waiting' });
  });
  it('is connected for a call since the pick, with a minute of slack', () => {
    const at = '2026-10-29T10:02:00Z';
    expect(setupStatus(at, start, start + 3 * 60_000)).toEqual({ kind: 'connected', at });
    expect(setupStatus('2026-10-29T09:59:30Z', start, start + 1000).kind).toBe('connected');
  });
  it('ignores an older call and times out after five minutes', () => {
    expect(setupStatus('2026-10-29T09:00:00Z', start, start + WATCH_MS - 1).kind).toBe('waiting');
    expect(setupStatus('2026-10-29T09:00:00Z', start, start + WATCH_MS).kind).toBe('timeout');
  });
});

describe('pollInterval', () => {
  it('polls every 5s while waiting and stops after', () => {
    expect(pollInterval({ kind: 'waiting' }, null)).toBe(5000);
    expect(pollInterval({ kind: 'timeout' }, null)).toBe(false);
    expect(pollInterval({ kind: 'connected', at: 'x' }, null)).toBe(false);
  });
  it('backs off when the API is busy', () => {
    const busy = new ApiError(429, { code: 'RATE_LIMITED', message: 'busy' } as never);
    expect(pollInterval({ kind: 'waiting' }, busy)).toBe(15000);
  });
});

describe('latestSeen', () => {
  it('picks the newest time', () => {
    expect(latestSeen([null, '2026-10-29T10:00:00Z', '2026-10-29T11:00:00Z'])).toBe(
      '2026-10-29T11:00:00Z',
    );
    expect(latestSeen([null])).toBeNull();
  });
});
