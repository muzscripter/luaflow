import { describe, expect, it } from 'vitest';
import { RELEASES } from './releases.js';
import { setupGuide, type SetupGuideInput } from './setup-guide.js';

const base: SetupGuideInput = {
  connected: true,
  experienceName: 'Sword Sim',
  allowance: { limit: null, used: 3, canAdd: true },
  sdk: { version: null, lastEventAt: null },
  funnelSaved: false,
  abTests: 0,
};

describe('setup guide', () => {
  it('walks connect → plan → SDK → funnels → A/B tests and points at the next step', () => {
    const guide = setupGuide(base);
    expect(guide.steps.map((s) => [s.key, s.status])).toEqual([
      ['connect', 'done'],
      ['plan', 'done'],
      ['sdk', 'todo'],
      ['funnels', 'todo'],
      ['ab_tests', 'todo'],
    ]);
    expect(guide.current).toBe('sdk');
    expect(guide.steps[2]?.say).toContain('after you approve');
    expect(guide.steps[3]?.how?.mcp).toContain('plan_funnel_setup');
  });

  it('is done when everything is set up', () => {
    const guide = setupGuide({
      ...base,
      sdk: { version: RELEASES.sdk, lastEventAt: '2026-10-29T00:00:00Z' },
      funnelSaved: true,
      abTests: 2,
    });
    expect(guide.current).toBeNull();
    expect(
      setupGuide({ ...base, sdk: { version: '0.0.1', lastEventAt: null } }).steps[2]?.title,
    ).toBe('Update the SDK');
  });

  it('counts the SDK the plugin found in the open place before any event arrives', () => {
    const guide = setupGuide({ ...base, placeSdkVersion: RELEASES.sdk });
    expect(guide.steps[2]?.status).toBe('done');
    expect(guide.steps[2]?.say).toContain('is in this place');
    expect(guide.current).toBe('funnels');
  });

  it('connects first, and stops at a full plan', () => {
    const open = setupGuide({ ...base, connected: false, experienceName: null });
    expect(open.current).toBe('connect');
    expect(open.steps[1]).toMatchObject({
      status: 'done',
      say: expect.stringContaining('no limit'),
    });
    expect(open.steps.slice(2).every((s) => s.status === 'blocked')).toBe(true);
    const full = setupGuide({
      ...base,
      connected: false,
      allowance: { limit: 3, used: 3, canAdd: false },
    });
    expect(full.steps[1]).toMatchObject({
      status: 'blocked',
      say: expect.stringContaining('3 of 3'),
    });
  });
});
