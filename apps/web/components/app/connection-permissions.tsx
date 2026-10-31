import type { ConnectionDto } from '@luaflow/contracts';
import { Tag } from '@/components/ui/misc';

/*
 * What a Roblox connection was actually granted, read from the scopes Roblox returned, so a
 * person can see at a glance whether analytics is covered and for which experiences. The
 * internal rows that record which universes the grant covers are summarised, not listed.
 */

const GRANTED_UNIVERSE = 'oauth:granted-universe';
const GRANTED_ALL = 'oauth:granted-universe:all';

const PERMISSION_LABEL: Record<string, string> = {
  openid: 'Identity',
  profile: 'Identity',
  'developer-product:read': 'Developer products',
  'game-pass:read': 'Game passes',
  'universe.analytics:read': 'Analytics',
  'universe-analytics:read': 'Analytics',
  'universe.place.instance:read': 'Place instances',
};

export function ConnectionPermissions({ connection }: { connection: ConnectionDto }) {
  const granted = new Set<string>();
  let universes = 0;
  let all = false;
  for (const row of connection.scopes) {
    if (row.scope === GRANTED_ALL) all = true;
    else if (row.scope === GRANTED_UNIVERSE) universes += 1;
    else granted.add(PERMISSION_LABEL[row.scope] ?? row.scope);
  }
  if (granted.size === 0 && !all && universes === 0) {
    return (
      <p className="mt-1 text-2xs text-fg-3">
        Permissions not read yet. Choose Check again to see what this connection can do.
      </p>
    );
  }
  const labels = [...granted].sort();
  const analytics = labels.includes('Analytics');
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-1 text-2xs text-fg-3">
      <span className="mr-1">Granted:</span>
      {labels.map((label) => (
        <Tag key={label}>{label}</Tag>
      ))}
      {!analytics ? <Tag className="text-status-warn">No analytics</Tag> : null}
      {connection.method === 'ROBLOX_OAUTH' ? (
        <span className="ml-1">
          {all
            ? 'for every experience this account can manage'
            : universes > 0
              ? `for ${universes} selected experience${universes === 1 ? '' : 's'}`
              : 'no experience selected on Roblox’s screen'}
        </span>
      ) : null}
    </p>
  );
}
