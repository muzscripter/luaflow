import { describe, expect, it } from 'vitest';
import { shouldAutoOpen } from './tour';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-10-29T12:00:00Z');

describe('onboarding tour', () => {
  it('opens by itself once for a new account only', () => {
    expect(shouldAutoOpen(new Date(now - DAY).toISOString(), null, now)).toBe(true);
    expect(shouldAutoOpen(new Date(now - DAY).toISOString(), '1', now)).toBe(false);
    expect(shouldAutoOpen(new Date(now - 30 * DAY).toISOString(), null, now)).toBe(false);
    expect(shouldAutoOpen(new Date(now - DAY).toISOString(), 'unavailable', now)).toBe(false);
  });
});
