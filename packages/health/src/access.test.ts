import { describe, expect, it } from 'vitest';
import { permissionDetail, stepsFor } from './access.js';

describe('analytics permission copy', () => {
  it('names the scope and the experience when the consent screen skipped it', () => {
    expect(
      permissionDetail({
        label: 'graverealm (Roblox)',
        capabilityDetail: 'This experience was not selected when the connection was authorized.',
        state: 'MISSING_SCOPE',
        universeId: '123',
      }),
    ).toContain('universe 123');
    expect(
      permissionDetail({
        label: 'graverealm (Roblox)',
        capabilityDetail: 'This experience was not selected when the connection was authorized.',
        state: 'MISSING_SCOPE',
        universeId: '123',
      }),
    ).toContain('universe.analytics:read');
  });

  it('keeps the linked-but-missing sentence and says what to grant', () => {
    const detail = permissionDetail({
      label: 'graverealm (Roblox)',
      capabilityDetail: 'Needs the universe.analytics:read scope for this experience.',
      state: 'MISSING_SCOPE',
      universeId: null,
    });
    expect(detail).toContain('was not given permission to read analytics');
    expect(detail).toContain('universe.analytics:read');
    expect(detail).toContain('universe-analytics:read');
  });

  it('tells an OAuth reconnect to select the experience and Read analytics', () => {
    const steps = stepsFor('missing_permission', { kind: 'user', id: '5' }, 'ROBLOX_OAUTH');
    expect(steps[0]).toMatch(/Reconnect Roblox/);
    expect(steps.join(' ')).toContain('universe.analytics:read');
    expect(steps.join(' ')).toMatch(/select this experience/i);
  });
});
