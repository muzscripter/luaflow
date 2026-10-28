import { describe, expect, it } from 'vitest';
import { resolveAppLanding } from './app-landing';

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
});
