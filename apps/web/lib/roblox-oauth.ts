/**
 * The body every "Connect Roblox" and "Reconnect Roblox" button sends to start OAuth.
 *
 * No `prompt`: the last working connect (2026-10-27) sent none, and adding
 * `prompt=login consent select_account` broke connecting. Roblox already shows its account and
 * permission screens on every authorize request, so a reconnect needs nothing extra.
 */
export function robloxOAuthStartBody(input: { returnTo: string; projectId?: string | undefined }): {
  returnTo: string;
  projectId?: string;
} {
  return { returnTo: input.returnTo, ...(input.projectId ? { projectId: input.projectId } : {}) };
}

/** What a failed connect means, keyed by the callback's `connection_error` code. */
export const CONNECTION_ERROR_MESSAGES: Record<string, string> = {
  state_expired: 'That Roblox link expired or was already used. Press Connect with Roblox again.',
  denied: 'You cancelled on Roblox, so nothing was connected.',
  exchange_failed: 'Roblox did not accept the request. Try again in a minute.',
  no_universes:
    'Roblox is connected, but no game was selected. Connect again and tick your games on Roblox’s screen.',
};

export function connectionErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return CONNECTION_ERROR_MESSAGES[code] ?? 'Something went wrong while connecting. Try again.';
}

export type GameConnectStatus = 'connected' | 'missing_analytics' | 'not_selected';

export const GAME_CONNECT_LABEL: Record<GameConnectStatus, string> = {
  connected: 'Connected with analytics',
  missing_analytics: 'Missing analytics: reconnect and select',
  not_selected: 'Not selected',
};

/** Scope row for a universe picked on Roblox's consent screen (see connections.service). */
const GRANTED = 'oauth:granted-universe';
const ANALYTICS = new Set(['universe.analytics:read', 'universe-analytics:read']);

/** Whether one game is covered by a connection: picked on Roblox, and with analytics. */
export function gameConnectStatus(
  connection: { scopes: readonly { scope: string; universeId: string | null }[] },
  universeId: string | null,
): GameConnectStatus {
  const picked = connection.scopes.filter((s) => s.scope === GRANTED).map((s) => s.universeId);
  if (!universeId || (picked.length > 0 && !picked.includes(universeId))) return 'not_selected';
  const analytics = connection.scopes.some(
    (s) => ANALYTICS.has(s.scope) && (s.universeId === null || s.universeId === universeId),
  );
  return analytics ? 'connected' : 'missing_analytics';
}
