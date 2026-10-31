import type { ConnectionDto, SdkUpdatesDto, StudioTokenDto } from '@luaflow/contracts';

/** Where the newest Studio plugin downloads. Roblox does not let a site install plugins. */
export const PLUGIN_DOWNLOAD = '/studio/ShipLua.rbxmx';

export type StatusTone = 'ok' | 'warn' | 'danger';

export interface StatusItem {
  id: string;
  tone: StatusTone;
  /** Plain language, e.g. "Studio plugin v0.8.5 installed · v0.8.6 available". */
  text: string;
  /** What fixes it; the strip shows it as a secondary button. */
  action?:
    | { kind: 'download-plugin'; label: string }
    | { kind: 'reconnect-roblox'; label: string }
    | { kind: 'link'; label: string; path: string };
  /** When shipLua last heard from it, for "checked 5 min ago". */
  checkedAt?: string | null;
}

/** -1 when `a` is older than `b`, by dotted numeric parts. */
export function compareVersions(a: string, b: string): number {
  const pa = a
    .replace(/^v/, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = b
    .replace(/^v/, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

// REVOKED is a connection the person removed on purpose; it stays listed but needs nothing.
const BROKEN: readonly ConnectionDto['status'][] = ['EXPIRED', 'ERROR'];

/**
 * Everything the status strip could say, from data the dashboard already reads: Studio plugins
 * that are behind, Roblox connections that need reconnecting, and games on an old SDK. Only
 * items that need action are returned; an empty list means all systems are OK.
 */
export function systemStatusItems(input: {
  tokens?: readonly StudioTokenDto[] | undefined;
  connections?: readonly ConnectionDto[] | undefined;
  sdkUpdates?: SdkUpdatesDto | undefined;
}): StatusItem[] {
  const items: StatusItem[] = [];

  // One line for the plugin: the newest report among Studios that are behind (yours first).
  const behind = (input.tokens ?? [])
    .filter((t) => t.pluginVersion && compareVersions(t.pluginVersion, t.latestPluginVersion) < 0)
    .sort(
      (a, b) =>
        Number(b.isMine) - Number(a.isMine) ||
        Date.parse(b.lastUsedAt ?? b.createdAt) - Date.parse(a.lastUsedAt ?? a.createdAt),
    );
  const plugin = behind[0];
  if (plugin?.pluginVersion) {
    items.push({
      id: 'plugin',
      tone: 'warn',
      text: `Studio plugin v${plugin.pluginVersion} installed · v${plugin.latestPluginVersion} available`,
      action: { kind: 'download-plugin', label: 'Update' },
      checkedAt: plugin.lastUsedAt,
    });
  }

  const broken = (input.connections ?? []).filter((c) => !c.isMock && BROKEN.includes(c.status));
  const degraded = (input.connections ?? []).filter((c) => !c.isMock && c.status === 'DEGRADED');
  if (broken.length > 0 || degraded.length > 0) {
    const first = broken[0] ?? degraded[0];
    items.push({
      id: 'roblox',
      tone: broken.length > 0 ? 'danger' : 'warn',
      text:
        broken.length + degraded.length > 1
          ? `${broken.length + degraded.length} Roblox connections need reconnecting`
          : 'Roblox needs reconnecting',
      action: { kind: 'reconnect-roblox', label: 'Reconnect' },
      checkedAt: first?.lastVerifiedAt ?? null,
    });
  }

  const sdk = input.sdkUpdates;
  const game = sdk?.items[0];
  if (sdk && game) {
    const more = sdk.items.length > 1 ? ` and ${sdk.items.length - 1} more` : '';
    items.push({
      id: 'sdk',
      tone: 'warn',
      text: `${game.projectName}${more} on SDK ${game.sdkVersion} · ${sdk.latestSdkVersion} available`,
      action: {
        kind: 'link',
        label: 'Update the SDK',
        path: `/experiences/${game.projectId}/integration`,
      },
    });
  }
  return items;
}
