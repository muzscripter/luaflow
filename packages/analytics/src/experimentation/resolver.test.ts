import { describe, expect, it } from 'vitest';
import { assign, inRollout } from './assignment.js';
import { resolveFromState, stateVersion, type ResolverState } from './resolver.js';

const now = new Date('2026-10-27T12:00:00Z');
const at = new Date('2026-10-20T00:00:00Z');

function rule(over: Partial<ResolverState['configs'][number]['rules'][number]>) {
  return {
    id: over.id ?? 'r',
    segmentId: null,
    rolloutPercent: 100,
    value: 0,
    startsAt: null,
    endsAt: null,
    enabled: true,
    ...over,
  };
}

const state: ResolverState = {
  configs: [
    {
      key: 'max_pets',
      version: 3,
      updatedAt: at,
      defaultValue: 3,
      testValue: 7,
      rules: [
        rule({ id: 'r0', segmentId: 'whales', value: 10 }),
        rule({ id: 'r1', value: 5, enabled: false }),
        rule({ id: 'r2', value: 4, startsAt: new Date('2026-11-01T00:00:00Z') }),
        rule({ id: 'r3', value: 6 }),
      ],
    },
    {
      key: 'shop_theme',
      version: 1,
      updatedAt: at,
      defaultValue: 'blue',
      testValue: null,
      rules: [],
    },
  ],
  experiments: [],
  segments: [],
};

const members = new Map([['whales', new Set(['whale'])]]);

describe('resolver', () => {
  it('uses the first matching active rule by priority', () => {
    const r = resolveFromState(
      state,
      [
        { userId: '1', playerKey: 'whale' },
        { userId: '2', playerKey: 'minnow' },
      ],
      'LIVE',
      undefined,
      members,
      now,
    );
    expect(r.defaults).toEqual({ max_pets: 3, shop_theme: 'blue' });
    // whale matches the segment rule (priority 0); minnow skips the disabled and the future
    // rule and gets the catch-all.
    expect(r.players['1']?.configs.max_pets).toBe(10);
    expect(r.players['2']?.configs.max_pets).toBe(6);
    expect(r.players['2']?.configs.shop_theme).toBe('blue');
    expect(r.refreshSeconds).toBe(60);
  });

  it('serves the test value as the default on TEST servers', () => {
    const noRules = { ...state, configs: state.configs.map((c) => ({ ...c, rules: [] })) };
    const r = resolveFromState(
      noRules,
      [{ userId: '1', playerKey: 'x' }],
      'TEST',
      undefined,
      members,
      now,
    );
    expect(r.defaults.max_pets).toBe(7);
    expect(r.players['1']?.configs.max_pets).toBe(7);
    expect(r.defaults.shop_theme).toBe('blue');
  });

  it('applies rollout share by stable hash', () => {
    const partial: ResolverState = {
      ...state,
      configs: [{ ...state.configs[0]!, rules: [rule({ id: 'p', value: 9, rolloutPercent: 30 })] }],
    };
    const players = Array.from({ length: 50 }, (_, i) => ({
      userId: String(i + 1),
      playerKey: `p${i}`,
    }));
    const r = resolveFromState(partial, players, 'LIVE', undefined, members, now);
    for (const p of players) {
      const expected = inRollout('max_pets', p.playerKey, 30) ? 9 : 3;
      expect(r.players[p.userId]?.configs.max_pets).toBe(expected);
    }
  });

  it('lets a running experiment override config values for enrolled players', () => {
    const withExperiment: ResolverState = {
      ...state,
      experiments: [
        {
          key: 'max_pets',
          updatedAt: at,
          enrollmentPercent: 100,
          targetBuild: '1.4',
          segmentId: null,
          variants: [
            { key: 'control', isControl: true, allocation: 50, value: 3 },
            { key: 'more', isControl: false, allocation: 50, value: 8 },
          ],
        },
      ],
    };
    const players = Array.from({ length: 20 }, (_, i) => ({
      userId: String(i + 1),
      playerKey: `k${i}`,
    }));
    const r = resolveFromState(withExperiment, players, 'LIVE', '1.5.0', members, now);
    for (const p of players) {
      const variant = assign(
        {
          key: 'max_pets',
          enrollmentPercent: 100,
          variants: [
            { key: 'control', allocation: 50 },
            { key: 'more', allocation: 50 },
          ],
        },
        p.playerKey,
      );
      expect(r.players[p.userId]?.experiments.max_pets).toBe(variant);
      expect(r.players[p.userId]?.configs.max_pets).toBe(variant === 'more' ? 8 : 3);
    }
    // Too old a build: not enrolled, rules apply.
    const old = resolveFromState(withExperiment, players, 'LIVE', '1.3', members, now);
    expect(old.players['1']?.experiments).toEqual({});
    expect(old.players['1']?.configs.max_pets).toBe(6);
    // Without a build, a targeted experiment enrolls nobody.
    const none = resolveFromState(withExperiment, players, 'LIVE', undefined, members, now);
    expect(none.players['1']?.experiments).toEqual({});
  });

  it('respects the experiment segment', () => {
    const targeted: ResolverState = {
      ...state,
      experiments: [
        {
          key: 'shop_theme',
          updatedAt: at,
          enrollmentPercent: 100,
          targetBuild: null,
          segmentId: 'whales',
          variants: [
            { key: 'control', isControl: true, allocation: 1, value: 'blue' },
            { key: 'gold', isControl: false, allocation: 99, value: 'gold' },
          ],
        },
      ],
    };
    const r = resolveFromState(
      targeted,
      [
        { userId: '1', playerKey: 'whale' },
        { userId: '2', playerKey: 'minnow' },
      ],
      'LIVE',
      undefined,
      members,
      now,
    );
    expect(r.players['1']?.experiments.shop_theme).toBeDefined();
    expect(r.players['2']?.experiments.shop_theme).toBeUndefined();
    expect(r.players['2']?.configs.shop_theme).toBe('blue');
  });

  it('changes the version when state or active rules change', () => {
    const v1 = stateVersion(state, 'LIVE', now);
    expect(stateVersion(state, 'LIVE', now)).toBe(v1);
    expect(stateVersion(state, 'TEST', now)).not.toBe(v1);
    const bumped = { ...state, configs: [{ ...state.configs[0]!, version: 4 }, state.configs[1]!] };
    expect(stateVersion(bumped, 'LIVE', now)).not.toBe(v1);
    // r2 starts on Nov 1: the answer changes then, so does the version.
    expect(stateVersion(state, 'LIVE', new Date('2026-11-02T00:00:00Z'))).not.toBe(v1);
    expect(v1).toMatch(/^[0-9a-f]{16}$/);
  });
});
