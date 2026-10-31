import type { ConnectionDto, StudioTokenDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { compareVersions, systemStatusItems } from './system-status';

const token = (over: Partial<StudioTokenDto>): StudioTokenDto => ({
  id: '00000000-0000-7000-8000-000000000001',
  label: 'Studio',
  project: { id: '00000000-0000-7000-8000-000000000002', name: 'Obby' },
  user: { id: '00000000-0000-7000-8000-000000000003', displayName: 'QA' },
  createdAt: '2026-10-30T00:00:00.000Z',
  lastUsedAt: '2026-10-31T00:00:00.000Z',
  expiresAt: '2026-12-31T00:00:00.000Z',
  isMine: true,
  pluginVersion: '0.8.6',
  latestPluginVersion: '0.8.6',
  ...over,
});

const connection = (status: ConnectionDto['status'], isMock = false): ConnectionDto => ({
  id: '00000000-0000-7000-8000-000000000004',
  method: 'ROBLOX_OAUTH',
  status,
  label: 'Roblox',
  isMock,
  robloxOwner: null,
  scopes: [],
  projectIds: [],
  createdAt: '2026-10-30T00:00:00.000Z',
  lastVerifiedAt: null,
  expiresAt: null,
  lastError: null,
});

describe('compareVersions', () => {
  it('compares numerically, not as text', () => {
    expect(compareVersions('0.8.10', '0.8.9')).toBe(1);
    expect(compareVersions('0.8.5', '0.8.6')).toBe(-1);
    expect(compareVersions('v1.0', '1.0.0')).toBe(0);
  });
});

describe('systemStatusItems', () => {
  it('is empty when everything is up to date and connected', () => {
    expect(systemStatusItems({ tokens: [token({})], connections: [connection('ACTIVE')] })).toEqual(
      [],
    );
  });

  it('says when a plugin is behind, never when it is ahead or unreported', () => {
    const items = systemStatusItems({
      tokens: [
        token({ pluginVersion: '0.9.0' }),
        token({ pluginVersion: null }),
        token({ pluginVersion: '0.8.5' }),
      ],
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.text).toBe('Studio plugin v0.8.5 installed · v0.8.6 available');
    expect(items[0]?.action?.label).toBe('Update');
  });

  it('asks to reconnect a broken Roblox connection but ignores demo ones', () => {
    expect(systemStatusItems({ connections: [connection('EXPIRED', true)] })).toEqual([]);
    const [item] = systemStatusItems({ connections: [connection('EXPIRED')] });
    expect(item?.tone).toBe('danger');
    expect(item?.text).toBe('Roblox needs reconnecting');
  });

  it('ignores a connection the person disconnected', () => {
    expect(systemStatusItems({ connections: [connection('REVOKED')] })).toEqual([]);
  });

  it('names games on an old SDK', () => {
    const [item] = systemStatusItems({
      sdkUpdates: {
        latestSdkVersion: '0.3.0',
        items: [
          { projectId: 'p1', projectName: 'Obby', sdkVersion: '0.2.0' },
          { projectId: 'p2', projectName: 'Tycoon', sdkVersion: '0.2.1' },
        ],
      },
    });
    expect(item?.text).toBe('Obby and 1 more on SDK 0.2.0 · 0.3.0 available');
  });
});
