import { describe, expect, it } from 'vitest';
import { ONLINE_MS, isPluginOnly, pickOnline } from './ai-connection';
import { assistantFoldedByDefault, requestStage } from './funnel-request';

describe('funnel request progress', () => {
  const at = '2026-11-04T12:00:00Z';
  it('waits until the tool writes, then works until done or stopped', () => {
    expect(requestStage({ status: 'active', source: 'shipLua website', notes: [] })).toBe(
      'waiting',
    );
    expect(requestStage({ status: 'active', source: 'shipLua CLI · mac', notes: [] })).toBe(
      'working',
    );
    expect(
      requestStage({ status: 'active', source: 'shipLua website', notes: [{ at, text: 'x' }] }),
    ).toBe('working');
    expect(requestStage({ status: 'done', source: 'Cursor', notes: [] })).toBe('done');
    expect(requestStage({ status: 'paused', source: 'Cursor', notes: [] })).toBe('stopped');
    expect(requestStage({ status: 'archived', source: 'shipLua website', notes: [] })).toBe(
      'stopped',
    );
  });
});

describe('online AI tools', () => {
  const now = Date.parse('2026-11-04T12:00:00Z');
  const recent = new Date(now - 60_000).toISOString();
  const stale = new Date(now - ONLINE_MS - 1).toISOString();
  const token = (over: Record<string, unknown>) =>
    ({
      id: '0190f0b8-0000-7000-8000-000000000001',
      label: 'shipLua CLI',
      scope: 'DRAFT',
      status: 'ACTIVE',
      createdAt: '2026-10-01T00:00:00Z',
      lastUsedAt: recent,
      expiresAt: '2027-01-01T00:00:00Z',
      revokedAt: null,
      lastRejectedAt: null,
      ...over,
    }) as never;
  const studio = (over: Record<string, unknown>) =>
    ({
      id: '0190f0b8-0000-7000-8000-000000000002',
      label: 'Studio',
      project: { id: 'p1', name: 'Obby' },
      user: { id: 'u1', displayName: 'Me' },
      createdAt: '2026-10-01T00:00:00Z',
      lastUsedAt: recent,
      expiresAt: '2027-01-01T00:00:00Z',
      isMine: true,
      pluginVersion: '1.0.0',
      latestPluginVersion: '1.0.0',
      ...over,
    }) as never;

  it('counts drafting tokens and this game’s plugin used in the last minutes', () => {
    const online = pickOnline([token({})], [studio({})], 'p1', now);
    expect(online.tools).toHaveLength(1);
    expect(online.plugin).not.toBeNull();
  });

  it('leaves out stale, read-only, revoked, expired and other people’s tools', () => {
    const none = { plugin: null, tools: [] };
    expect(pickOnline([token({ lastUsedAt: stale })], [], 'p1', now)).toEqual(none);
    expect(pickOnline([token({ scope: 'READ' })], [], 'p1', now)).toEqual(none);
    expect(pickOnline([token({ status: 'REVOKED' })], [], 'p1', now)).toEqual(none);
    expect(pickOnline([token({ expiresAt: '2026-11-01T00:00:00Z' })], [], 'p1', now)).toEqual(none);
    expect(pickOnline([], [studio({ isMine: false })], 'p1', now)).toEqual(none);
    expect(pickOnline([], [studio({ lastUsedAt: stale })], 'p1', now)).toEqual(none);
    expect(pickOnline([], [studio({ project: { id: 'p2', name: 'X' } })], 'p1', now)).toEqual(none);
  });

  it('is plugin-only when the plugin is the only tool online', () => {
    expect(isPluginOnly(pickOnline([], [studio({})], 'p1', now))).toBe(true);
    expect(isPluginOnly(pickOnline([token({})], [studio({})], 'p1', now))).toBe(false);
    expect(isPluginOnly(pickOnline([token({})], [], 'p1', now))).toBe(false);
    expect(isPluginOnly(pickOnline([], [], 'p1', now))).toBe(false);
  });
});

describe('funnel assistant fold default', () => {
  it('starts folded on a narrow screen or once funnels are saved', () => {
    expect(assistantFoldedByDefault(false, 0)).toBe(false);
    expect(assistantFoldedByDefault(true, 0)).toBe(true);
    expect(assistantFoldedByDefault(false, 2)).toBe(true);
  });
});
