import { describe, expect, it } from 'vitest';
import { missingAnalyticsPermissionCopy, stepsFor } from './access.js';

describe('missing analytics permission', () => {
  it('names the scope and tells an OAuth connection to reconnect', () => {
    expect(missingAnalyticsPermissionCopy('gravrealm (Roblox)', 'ROBLOX_OAUTH')).toBe(
      '“gravrealm (Roblox)” is linked. Reconnect and, on Roblox’s permission screen, pick this experience and turn on Read analytics (universe.analytics:read).',
    );
    const steps = stepsFor('missing_permission', null, 'ROBLOX_OAUTH').join(' ');
    expect(steps).toContain('universe.analytics:read');
    expect(steps).toContain('Reconnect');
    expect(steps).toContain('.ROBLOSECURITY');
  });

  it('tells an API key to add the same scope in Creator Hub', () => {
    const copy = missingAnalyticsPermissionCopy('Studio key', 'ROBLOX_API_KEY');
    expect(copy).toContain('“Studio key”');
    expect(copy).toContain('universe.analytics:read');
    expect(copy).toContain('Creator Hub');
    expect(stepsFor('missing_permission', null, 'ROBLOX_API_KEY').join(' ')).toContain(
      'universe.analytics:read',
    );
  });
});
