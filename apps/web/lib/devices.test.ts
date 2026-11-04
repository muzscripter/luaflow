import type { AgentTokenDto, SessionSummary, StudioTokenDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { cliDeviceName, describeAgent, deviceRows, emptyCopy, tokenGroupStatus } from './devices';

const ID = (n: number) => `0190f000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const org = { id: ID(100), name: 'Tycoon Studio' };

function session(
  n: number,
  current = false,
  lastSeenAt = '2026-11-01T10:00:00.000Z',
): SessionSummary {
  return {
    id: ID(n),
    current,
    createdAt: '2026-10-01T10:00:00.000Z',
    lastSeenAt,
    expiresAt: '2026-12-01T10:00:00.000Z',
    ipAddress: '203.0.113.7',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
  };
}

function agentToken(n: number, label: string, status: AgentTokenDto['status'] = 'ACTIVE') {
  return {
    id: ID(n),
    label,
    scope: 'READ',
    status,
    createdAt: '2026-10-02T10:00:00.000Z',
    lastUsedAt: null,
    expiresAt: '2027-01-01T10:00:00.000Z',
    revokedAt: status === 'REVOKED' ? '2026-10-03T10:00:00.000Z' : null,
    lastRejectedAt: null,
  } satisfies AgentTokenDto;
}

function studioToken(n: number, isMine: boolean): StudioTokenDto {
  return {
    id: ID(n),
    label: 'Tycoon Place',
    project: { id: ID(200), name: 'Tycoon' },
    user: { id: ID(300), displayName: 'Someone' },
    createdAt: '2026-10-02T10:00:00.000Z',
    lastUsedAt: '2026-11-02T10:00:00.000Z',
    expiresAt: '2027-01-01T10:00:00.000Z',
    isMine,
    pluginVersion: null,
    latestPluginVersion: '1.0.0',
  };
}

describe('devices', () => {
  it('names browsers and CLI computers', () => {
    expect(describeAgent(session(1).userAgent)).toBe('Chrome on Windows');
    expect(describeAgent(null)).toBe('Unknown device');
    expect(
      describeAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari on iOS');
    expect(
      describeAgent(
        'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toBe('Chrome on Android');
    expect(cliDeviceName('shipLua CLI · muz-pc')).toBe('muz-pc');
    expect(cliDeviceName('shipLua CLI')).toBe('shipLua CLI');
  });

  it('groups only live credentials of this person, current browser first', () => {
    const groups = deviceRows(
      [session(1, false, '2026-11-03T10:00:00.000Z'), session(2, true)],
      [
        {
          org,
          agentTokens: [
            agentToken(3, 'shipLua CLI · muz-pc'),
            agentToken(4, 'Cursor'),
            agentToken(5, 'Old Claude Code', 'REVOKED'),
            agentToken(6, 'shipLua CLIENT hack'),
          ],
          studioTokens: [studioToken(7, true), studioToken(8, false)],
        },
      ],
    );
    expect(groups.browser.map((row) => [row.id, row.current])).toEqual([
      [ID(2), true],
      [ID(1), false],
    ]);
    expect(groups.cli).toMatchObject([{ id: ID(3), name: 'muz-pc', org }]);
    expect(groups.mcp.map((row) => row.name)).toEqual(['Cursor', 'shipLua CLIENT hack']);
    expect(groups.plugin).toMatchObject([{ id: ID(7), name: 'Tycoon', detail: 'Tycoon Place' }]);
  });
});

describe('token group status', () => {
  it('is an error, not empty, when the studio list failed', () => {
    const base = { orgsPending: false, orgsFailed: false, loading: false };
    expect(tokenGroupStatus({ ...base, orgsFailed: true })).toBe('error');
    expect(tokenGroupStatus({ ...base, orgsPending: true })).toBe('loading');
    expect(tokenGroupStatus({ ...base, loading: true })).toBe('loading');
    expect(tokenGroupStatus(base)).toBe('ready');
  });

  it('does not claim nothing is signed in when some studios were not read', () => {
    expect(emptyCopy('The CLI is not signed in.', 0)).toBe('The CLI is not signed in.');
    expect(emptyCopy('The CLI is not signed in.', 1)).toMatch(/None found in the studios/);
  });
});
