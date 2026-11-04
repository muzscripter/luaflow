'use client';

import type {
  CapabilityDto,
  CapabilityStateDto,
  CapabilityStatusDto,
  ConnectionDto,
} from '@luaflow/contracts';
import { StatusDot } from '@/components/ui/misc';
import { timeAgo } from '@/lib/format';
import { LINK_LABEL } from '@/lib/connection-wording';

/** What Roblox allows, one plain row per item. Labels name what the person gets, not the API. */
export const CAPABILITIES: { capability: CapabilityDto; label: string; description: string }[] = [
  {
    capability: 'ANALYTICS_READ',
    label: 'Players and revenue',
    description: 'Daily players, retention, Robux earned and crashes.',
  },
  {
    capability: 'DEVELOPER_PRODUCT_READ',
    label: 'Products',
    description: 'Developer product names and prices.',
  },
  { capability: 'GAME_PASS_READ', label: 'Passes', description: 'Game pass names and prices.' },
  { capability: 'UNIVERSE_READ', label: 'Game details', description: 'Name and settings.' },
  {
    capability: 'INSTANCE_READ',
    label: 'Place contents',
    description: 'Scripts and instances. Roblox only offers this through API keys.',
  },
];

const STATE: Record<
  CapabilityStateDto,
  { label: string; tone: 'ok' | 'warn' | 'danger' | 'idle' }
> = {
  AVAILABLE: { label: 'Allowed', tone: 'ok' },
  MISSING_SCOPE: { label: 'Needs re-approve', tone: 'warn' },
  UNSUPPORTED: { label: 'Not offered by Roblox', tone: 'idle' },
  ERROR: { label: 'Check failed', tone: 'danger' },
  UNKNOWN: { label: 'Not checked yet', tone: 'idle' },
};

const STATUS: Record<ConnectionDto['status'], 'ok' | 'warn' | 'danger' | 'idle'> = {
  ACTIVE: 'ok',
  DEGRADED: 'warn',
  EXPIRED: 'danger',
  REVOKED: 'idle',
  ERROR: 'danger',
};

export function ConnectionStatus({ status }: { status: ConnectionDto['status'] }) {
  const tone = STATUS[status];
  const label = LINK_LABEL[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-fg-2">
      <StatusDot tone={tone} />
      {label}
    </span>
  );
}

export const methodLabel = (method: ConnectionDto['method']) =>
  method === 'ROBLOX_OAUTH' ? 'Roblox account' : 'Open Cloud API key';

/**
 * What one experience can do through its connections. When several connections cover the same
 * capability, the best state wins, so one good connection is not hidden by a weaker one.
 */
export function CapabilityList({ statuses }: { statuses: CapabilityStatusDto[] }) {
  const rank: CapabilityStateDto[] = [
    'AVAILABLE',
    'MISSING_SCOPE',
    'ERROR',
    'UNSUPPORTED',
    'UNKNOWN',
  ];
  return (
    <ul className="divide-y divide-line">
      {CAPABILITIES.map(({ capability, label, description }) => {
        const best = statuses
          .filter((s) => s.capability === capability)
          .sort((a, b) => rank.indexOf(a.state) - rank.indexOf(b.state))[0];
        const state = STATE[best?.state ?? 'UNKNOWN'];
        return (
          <li key={capability} className="flex items-start gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-fg">{label}</p>
              {best?.state === 'AVAILABLE' ? null : (
                <p className="text-xs text-fg-3">
                  {best?.state === 'MISSING_SCOPE' ? 'Not ticked on Roblox. ' : ''}
                  {description}
                </p>
              )}
            </div>
            <span
              className="inline-flex shrink-0 items-center gap-1.5 text-xs text-fg-2"
              title={
                best
                  ? `${best.detail ?? state.label} · checked ${timeAgo(best.checkedAt)}`
                  : undefined
              }
            >
              <StatusDot tone={state.tone} />
              {state.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
