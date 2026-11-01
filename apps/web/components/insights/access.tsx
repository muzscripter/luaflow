'use client';

import type { AnalyticsAccessRowDto, AnalyticsAccessState } from '@luaflow/contracts';

import { CheckCircle2, CircleAlert, CircleDashed, Link2Off } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CopyButton } from '@/components/ui/copy-field';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';

import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { accessHeadline, DATA_ACCESS_LABEL } from '@/lib/connection-wording';
import { useAnalyticsAccess } from '@/lib/insights';

import { RobloxConnectButton } from '@/components/app/reconnect-roblox';

const STATE: Record<AnalyticsAccessState, { tone: string; icon: typeof CheckCircle2 }> = {
  connected: { tone: 'text-ok', icon: CheckCircle2 },
  missing_permission: { tone: 'text-status-warn', icon: CircleAlert },
  not_connected: { tone: 'text-fg-2', icon: Link2Off },
  needs_universe: { tone: 'text-fg-2', icon: CircleDashed },
  not_checked: { tone: 'text-fg-2', icon: CircleDashed },
  error: { tone: 'text-danger', icon: CircleAlert },
};

export function AccessBadge({ state }: { state: AnalyticsAccessState }) {
  const { tone, icon: Icon } = STATE[state];
  const label = DATA_ACCESS_LABEL[state];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', tone)}>
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}

/**
 * One experience: a single status line in plain words and one button. Roblox's longer
 * explanation, who approves and the steps sit under "Why?". A group game gets a link to send to
 * the group owner.
 */
export function AccessDetail({
  row,
  compact = false,
  /** When false, omit the inline reconnect control (parent already shows one). */
  showReconnect = true,
}: {
  row: AnalyticsAccessRowDto;
  compact?: boolean;
  showReconnect?: boolean;
}) {
  const { href } = useOrg();
  const integrationPath = href(`/experiences/${row.project.id}/integration`);
  const askOwner =
    row.owner?.kind === 'group' &&
    (row.state === 'missing_permission' || row.state === 'not_connected');
  return (
    <div className="space-y-2 text-sm">
      <p className="text-fg">{accessHeadline(row)}</p>
      {row.state === 'connected' ? (
        <p className="text-xs text-fg-3">
          {row.lastSyncAt
            ? `Last read ${timeAgo(row.lastSyncAt)}.`
            : 'Not read yet; the first read runs within 15 minutes.'}
        </p>
      ) : (
        <>
          {row.state === 'missing_permission' && row.connection?.method !== 'ROBLOX_API_KEY' ? (
            showReconnect ? (
              <ReconnectAnalytics row={row} />
            ) : null
          ) : compact && row.state !== 'not_checked' ? (
            <Button asChild size="sm">
              <Link
                href={
                  row.state === 'needs_universe'
                    ? href(`/experiences/${row.project.id}/settings`)
                    : integrationPath
                }
              >
                {row.state === 'needs_universe' ? 'Link the Roblox game' : 'Connect this game'}
              </Link>
            </Button>
          ) : null}
          {askOwner ? <AskGroupOwner path={integrationPath} /> : null}
          <details className="group text-xs">
            <summary className="w-fit cursor-pointer list-none text-fg-2 underline underline-offset-4 hover:text-fg">
              Why?
            </summary>
            <div className="mt-2 space-y-2">
              <p className="text-fg-2">{row.detail}</p>
              <p className="text-fg-3">{row.approver}</p>
              {row.steps.length > 0 ? (
                <ol className="list-decimal space-y-1 pl-5 text-fg-2">
                  {row.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              ) : null}
            </div>
          </details>
        </>
      )}
    </div>
  );
}

/** "Not the group owner?": a link to this page they can open signed in to shipLua. */
function AskGroupOwner({ path }: { path: string }) {
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  if (!origin) return null;
  const link = `${origin}${path}`;
  return (
    <div className="space-y-1">
      <p className="text-xs text-fg-2">
        Not the group owner? Ask them to open this link and press Connect:
      </p>
      <div className="flex max-w-lg items-center gap-1 rounded-md bg-bg-subtle py-0.5 pr-0.5 pl-2.5 hairline">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg">{link}</span>
        <CopyButton value={link} label="link for the group owner" />
      </div>
    </div>
  );
}

/** Starts OAuth again with the analytics scopes and Roblox’s permission screen. */
function ReconnectAnalytics({ row }: { row: AnalyticsAccessRowDto }) {
  return (
    <RobloxConnectButton projectId={row.project.id} label="Reconnect Roblox" hideWhenNotAllowed />
  );
}

/** Every experience in the studio and whether shipLua can read its Roblox analytics. */
export function AnalyticsAccessList() {
  const { org, can } = useOrg();
  const access = useAnalyticsAccess(org.id, can('analytics.read'));
  if (!can('analytics.read')) return null;
  return (
    <section className="rounded-lg bg-surface hairline shadow-panel">
      <header className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-medium">Analytics access</h2>
        <p className="mt-0.5 text-xs text-fg-3">
          Whether shipLua can read each experience’s Roblox analytics, and who has to approve it if
          not.
        </p>
      </header>
      <QueryState query={access}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="px-4 py-3 text-sm text-fg-2">No experiences yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((row) => (
                <li key={row.project.id} className="px-4 py-3">
                  <details className="group" open={row.state !== 'connected' && rows.length <= 3}>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm text-fg">{row.project.name}</span>
                        {row.connection?.isMock ? <DemoDataBadge label="Demo connection" /> : null}
                      </span>
                      <span className="flex items-center gap-3">
                        {row.state === 'connected' ? (
                          <span className="text-2xs text-fg-3">
                            {row.lastSyncAt
                              ? `Synced ${timeAgo(row.lastSyncAt)}`
                              : 'Not synced yet'}
                          </span>
                        ) : row.checkedAt ? (
                          <span className="text-2xs text-fg-3">
                            Checked {timeAgo(row.checkedAt)}
                          </span>
                        ) : null}
                        <AccessBadge state={row.state} />
                      </span>
                    </summary>
                    <div className="mt-2">
                      <AccessDetail row={row} />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}
