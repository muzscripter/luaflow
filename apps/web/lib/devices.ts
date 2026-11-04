import {
  CLI_TOKEN_LABEL,
  isCliTokenLabel,
  type AgentTokenDto,
  type SessionSummary,
  type StudioTokenDto,
} from '@luaflow/contracts';

/**
 * Settings › Security › Active sessions and devices: everything signed in as this person, grouped
 * by kind. Studio plugin and AI tool tokens live in each studio, so they arrive per studio.
 */

export type DeviceKind = 'browser' | 'cli' | 'plugin' | 'mcp';

export interface DeviceRow {
  kind: DeviceKind;
  id: string;
  /** Studio the credential belongs to; null for browsers, which are account-wide. */
  org: { id: string; name: string } | null;
  name: string;
  detail: string | null;
  createdAt: string;
  lastActiveAt: string | null;
  current: boolean;
}

export interface StudioCredentials {
  org: { id: string; name: string };
  agentTokens: AgentTokenDto[];
  studioTokens: StudioTokenDto[];
}

export const DEVICE_GROUPS: { kind: DeviceKind; title: string; empty: string }[] = [
  { kind: 'browser', title: 'Browsers', empty: 'No other browsers.' },
  { kind: 'cli', title: 'Command line (shiplua CLI)', empty: 'The CLI is not signed in.' },
  { kind: 'plugin', title: 'Studio plugin', empty: 'No Roblox Studio is connected.' },
  { kind: 'mcp', title: 'AI tools (MCP)', empty: 'No AI tool tokens.' },
];

export type GroupStatus = 'loading' | 'error' | 'ready';

/**
 * What a CLI, plugin or AI tool group can honestly say. When the studio list failed nothing was
 * checked, so it is an error rather than an empty group; a studio that failed on its own leaves
 * the group "ready" with its note below.
 */
export function tokenGroupStatus(state: {
  orgsPending: boolean;
  orgsFailed: boolean;
  loading: boolean;
}): GroupStatus {
  if (state.orgsFailed) return 'error';
  return state.orgsPending || state.loading ? 'loading' : 'ready';
}

/** Empty-group copy; says so when some studios could not be read instead of claiming none. */
export function emptyCopy(empty: string, unreadStudios: number): string {
  return unreadStudios > 0 ? 'None found in the studios that could be read.' : empty;
}

export function describeAgent(agent: string | null): string {
  if (!agent) {
    return 'Unknown device';
  }
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /Chrome\//.test(agent)
      ? 'Chrome'
      : /Firefox\//.test(agent)
        ? 'Firefox'
        : /Safari\//.test(agent)
          ? 'Safari'
          : 'Browser';
  // iPhones say "like Mac OS X" and Android says "Linux", so those are checked first.
  const os = /Windows/.test(agent)
    ? 'Windows'
    : /iPhone|iPad/.test(agent)
      ? 'iOS'
      : /Mac OS X/.test(agent)
        ? 'macOS'
        : /Android/.test(agent)
          ? 'Android'
          : /Linux/.test(agent)
            ? 'Linux'
            : null;
  return os ? `${browser} on ${os}` : browser;
}

/** "shipLua CLI · muz-pc" → "muz-pc"; a CLI that sent no computer name keeps the plain label. */
export function cliDeviceName(label: string): string {
  const prefix = `${CLI_TOKEN_LABEL} · `;
  return label.startsWith(prefix) ? label.slice(prefix.length) || CLI_TOKEN_LABEL : label;
}

/** Only this person's live credentials; the studio lists include other members' plugins. */
export function deviceRows(
  sessions: SessionSummary[],
  studios: StudioCredentials[],
): Record<DeviceKind, DeviceRow[]> {
  const groups: Record<DeviceKind, DeviceRow[]> = { browser: [], cli: [], plugin: [], mcp: [] };
  for (const session of sessions) {
    groups.browser.push({
      kind: 'browser',
      id: session.id,
      org: null,
      name: describeAgent(session.userAgent),
      detail: session.ipAddress,
      createdAt: session.createdAt,
      lastActiveAt: session.lastSeenAt,
      current: session.current,
    });
  }
  for (const { org, agentTokens, studioTokens } of studios) {
    for (const token of agentTokens) {
      if (token.status !== 'ACTIVE') continue;
      const cli = isCliTokenLabel(token.label);
      groups[cli ? 'cli' : 'mcp'].push({
        kind: cli ? 'cli' : 'mcp',
        id: token.id,
        org,
        name: cli ? cliDeviceName(token.label) : token.label,
        detail: token.scope === 'DRAFT' ? 'Read and propose' : 'Read only',
        createdAt: token.createdAt,
        lastActiveAt: token.lastUsedAt,
        current: false,
      });
    }
    for (const token of studioTokens) {
      if (!token.isMine) continue;
      groups.plugin.push({
        kind: 'plugin',
        id: token.id,
        org,
        name: token.project.name,
        detail: token.label,
        createdAt: token.createdAt,
        lastActiveAt: token.lastUsedAt,
        current: false,
      });
    }
  }
  const recent = (row: DeviceRow) => Date.parse(row.lastActiveAt ?? row.createdAt);
  for (const rows of Object.values(groups)) {
    rows.sort((a, b) => Number(b.current) - Number(a.current) || recent(b) - recent(a));
  }
  return groups;
}
