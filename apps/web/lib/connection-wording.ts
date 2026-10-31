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
  not_connected: 'No Roblox link',
  needs_universe: 'Needs universe ID',
  not_checked: 'Data access not checked yet',
  error: 'Data access check failed',
};
