import type { AnalyticsAccessState, ConnectionDto } from '@luaflow/contracts';

/*
 * Two separate questions, worded so they are never confused:
 *  - Is a Roblox account (or Open Cloud key) linked to the studio? → LINK_LABEL
 *  - Can shipLua read this game's data through it? → DATA_ACCESS_LABEL
 * A linked account can still have no analytics access (a group game, a scope not ticked).
 */
export const LINK_LABEL: Record<ConnectionDto['status'], string> = {
  ACTIVE: 'Linked',
  DEGRADED: 'Linked, some data blocked',
  EXPIRED: 'Link expired, reconnect',
  REVOKED: 'Unlinked',
  ERROR: 'Link error',
};

export const DATA_ACCESS_LABEL: Record<AnalyticsAccessState, string> = {
  connected: 'Data access on',
  missing_permission: 'Linked, no analytics access',
  not_connected: 'Roblox not connected',
  needs_universe: 'Needs the game ID',
  not_checked: 'Data access not checked yet',
  error: 'Data access check failed',
};

/**
 * One status line per game, in plain words: where its Roblox data stands and the one thing to
 * do. Roblox's longer explanation and the steps stay under "Why?".
 */
export function accessHeadline(row: {
  state: AnalyticsAccessState;
  project: { name: string };
  owner: { kind: 'user' | 'group' } | null;
  connection: { method: 'ROBLOX_OAUTH' | 'ROBLOX_API_KEY' } | null;
}): string {
  const game = `“${row.project.name}”`;
  const group = row.owner?.kind === 'group';
  switch (row.state) {
    case 'connected':
      return `Connected. shipLua reads ${game} from Roblox every day.`;
    case 'missing_permission':
      if (row.connection?.method === 'ROBLOX_API_KEY') {
        return `Almost there: add Read analytics to the API key for ${game}.`;
      }
      return group
        ? `Almost there: the group owner re-approves on Roblox and ticks ${game}.`
        : `Almost there: re-approve on Roblox and tick ${game}.`;
    case 'not_connected':
      return group
        ? `Not connected yet: the group owner signs in with Roblox and ticks ${game}.`
        : `Not connected yet: sign in with Roblox and tick ${game}.`;
    case 'needs_universe':
      return 'Link the Roblox game first, so shipLua knows whose numbers to read.';
    case 'not_checked':
      return 'Checking with Roblox what shipLua may read. This takes a few seconds.';
    case 'error':
      return 'The Roblox connection stopped working. Reconnect to fix it.';
  }
}
