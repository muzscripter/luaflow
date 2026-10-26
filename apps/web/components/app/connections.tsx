'use client';

import type {
  CapabilityDto,
  CapabilityStateDto,
  CapabilityStatusDto,
  ConnectionDto,
} from '@luaflow/contracts';
import { StatusDot } from '@/components/ui/misc';
import { timeAgo } from '@/lib/format';

export const CAPABILITIES: { capability: CapabilityDto; label: string; description: string }[] = [
  { capability: 'UNIVERSE_READ', label: 'Experience details', description: 'Name and settings.' },
  {
    capability: 'DEVELOPER_PRODUCT_READ',
    label: 'Developer products',
    description: 'Prices and names, read-only.',
  },
  {
    capability: 'GAME_PASS_READ',
    label: 'Game passes',
    description: 'Prices and names, read-only.',
  },
  { capability: 'ANALYTICS_READ', label: 'Analytics', description: 'Engagement and revenue data.' },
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
  AVAILABLE: { label: 'Available', tone: 'ok' },
  MISSING_SCOPE: { label: 'Not granted', tone: 'warn' },
  UNSUPPORTED: { label: 'Not offered by Roblox', tone: 'idle' },
  ERROR: { label: 'Check failed', tone: 'danger' },
  UNKNOWN: { label: 'Not checked yet', tone: 'idle' },
};

const STATUS: Record<
  ConnectionDto['status'],
  { label: string; tone: 'ok' | 'warn' | 'danger' | 'idle' }
> = {
  ACTIVE: { label: 'Connected', tone: 'ok' },
  DEGRADED: { label: 'Partly working', tone: 'warn' },
  EXPIRED: { label: 'Needs reconnecting', tone: 'danger' },
  REVOKED: { label: 'Disconnected', tone: 'idle' },
  ERROR: { label: 'Error', tone: 'danger' },
};

export function ConnectionStatus({ status }: { status: ConnectionDto['status'] }) {
  const { label, tone } = STATUS[status];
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
          <li key={capability} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-fg">{label}</p>
              <p className="text-xs text-fg-3">{best?.detail ?? description}</p>
            </div>
            <div className="shrink-0 sm:text-right">
              <span className="inline-flex items-center gap-1.5 text-xs text-fg-2">
                <StatusDot tone={state.tone} />
                {state.label}
              </span>
              {best ? (
                <p className="text-2xs text-fg-3">checked {timeAgo(best.checkedAt)}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
