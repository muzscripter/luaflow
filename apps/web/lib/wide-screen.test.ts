import { describe, expect, it } from 'vitest';
import { needsWideScreen } from './wide-screen';

describe('needsWideScreen', () => {
  it('flags views built around big tables or wide charts', () => {
    expect(needsWideScreen('/app/acme/experiences/p1/funnels')).toBe(true);
    expect(needsWideScreen('/app/acme/experiences/p1/explore')).toBe(true);
    expect(needsWideScreen('/app/acme/experiences/p1/segments')).toBe(true);
  });
  it('leaves card pages that read fine on a phone alone', () => {
    expect(needsWideScreen('/app/acme')).toBe(false);
    expect(needsWideScreen('/app/acme/analytics')).toBe(false);
    expect(needsWideScreen('/app/acme/experiences/p1/monetization')).toBe(false);
    expect(needsWideScreen('/app/acme/experiences/p1/engagement')).toBe(false);
    expect(needsWideScreen('/app/acme/settings')).toBe(false);
    // Approvals are meant to work from a phone.
    expect(needsWideScreen('/app/acme/operations')).toBe(false);
  });
  it('matches whole path segments only', () => {
    expect(needsWideScreen('/app/explorers-studio')).toBe(false);
  });
});
