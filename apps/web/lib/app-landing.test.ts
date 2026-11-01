import { describe, expect, it } from 'vitest';
import { lastPlaceIn, resolveAppLanding } from './app-landing';

describe('resolveAppLanding', () => {
  it('sends new members without a studio to welcome', () => {
    expect(resolveAppLanding({ orgCount: 0, onboarded: false })).toBe('/app/welcome');
  });

  it('sends onboarded members without a studio to create one', () => {
    expect(resolveAppLanding({ orgCount: 0, onboarded: true })).toBe('/app/new');
  });

  it('opens the single studio Home so Command Center is first paint', () => {
    expect(resolveAppLanding({ orgCount: 1, singleSlug: 'acme', onboarded: true })).toBe(
      '/app/acme',
    );
  });

  it('keeps the studio picker when there are several studios', () => {
    expect(resolveAppLanding({ orgCount: 2, onboarded: true })).toBe('/app/studios');
  });

  it('reopens the last game and tab when it is still in one of the member’s studios', () => {
    const lastPlace = '/app/acme/experiences/01a1/health?tab=crashes';
    expect(
      resolveAppLanding({ orgCount: 2, onboarded: true, lastPlace, slugs: ['acme', 'beta'] }),
    ).toBe(lastPlace);
    expect(resolveAppLanding({ orgCount: 2, onboarded: true, lastPlace, slugs: ['beta'] })).toBe(
      '/app/studios',
    );
  });

  it('ignores odd values', () => {
    expect(lastPlaceIn('//evil.example/app/acme', ['acme'])).toBeNull();
    expect(lastPlaceIn('/app/acme//x', ['acme'])).toBeNull();
    expect(lastPlaceIn('https://x/app/acme', ['acme'])).toBeNull();
    expect(lastPlaceIn('/app/acme', ['acme'])).toBe('/app/acme');
  });
});
