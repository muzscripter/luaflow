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
