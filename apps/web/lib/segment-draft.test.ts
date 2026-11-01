import { FunnelDefinitionSchema, segmentFromDropOff } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { pickConnection } from './ai-connection';
import { decodeSegmentDraft, encodeSegmentDraft } from './segment-draft';

const funnel = FunnelDefinitionSchema.parse({
  steps: [
    { category: 'funnel', name: 'Tutorial:Start', label: 'Début ✓' },
    { category: 'funnel', name: 'Tutorial:Complete' },
  ],
});

describe('segment drafts in the URL', () => {
  it('round-trips a drop-off draft, including non-ASCII labels', () => {
    const draft = segmentFromDropOff(funnel, 1, 14, 'Onboarding');
    if (!draft) throw new Error('expected a draft');
    const encoded = encodeSegmentDraft(draft);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeSegmentDraft(encoded)).toEqual(draft);
  });

  it('ignores missing, broken or invalid drafts', () => {
    expect(decodeSegmentDraft(null)).toBeNull();
    expect(decodeSegmentDraft('%%%')).toBeNull();
    expect(decodeSegmentDraft(encodeSegmentDraft({ name: '', description: null } as never))).toBe(
      null,
    );
  });
});

describe('AI tool connection', () => {
  const now = Date.parse('2026-10-29T12:00:00Z');
  const token = (over: Record<string, unknown>) =>
    ({
      id: '0190f0b8-0000-7000-8000-000000000001',
      label: 'Claude Code',
      scope: 'DRAFT',
      status: 'ACTIVE',
      createdAt: '2026-10-01T00:00:00Z',
      lastUsedAt: '2026-10-28T00:00:00Z',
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
      lastUsedAt: '2026-10-29T11:00:00Z',
      expiresAt: '2027-01-01T00:00:00Z',
      isMine: true,
      pluginVersion: '1.0.0',
      latestPluginVersion: '1.0.0',
      ...over,
    }) as never;

  it('counts a recently used MCP/CLI token or this game’s plugin sign-in', () => {
    expect(pickConnection([token({})], [], 'p1', now).tool).not.toBeNull();
    expect(pickConnection([], [studio({})], 'p1', now).plugin).not.toBeNull();
  });

  it('ignores unused, revoked or expired tokens and other games or members', () => {
    const none = { tool: null, plugin: null };
    expect(pickConnection([token({ lastUsedAt: null })], [], 'p1', now)).toEqual(none);
    expect(pickConnection([token({ status: 'REVOKED' })], [], 'p1', now)).toEqual(none);
    expect(pickConnection([token({ expiresAt: '2026-10-01T00:00:00Z' })], [], 'p1', now)).toEqual(
      none,
    );
    expect(pickConnection([], [studio({ project: { id: 'p2', name: 'X' } })], 'p1', now)).toEqual(
      none,
    );
    expect(pickConnection([], [studio({ isMine: false })], 'p1', now)).toEqual(none);
  });
});
