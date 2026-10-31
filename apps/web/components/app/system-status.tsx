'use client';

import Link from 'next/link';
import { RobloxConnectButton } from '@/components/app/reconnect-roblox';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { timeAgo } from '@/lib/format';
import { useSdkUpdates } from '@/lib/inbox';
import { useConnections } from '@/lib/queries';
import { PLUGIN_DOWNLOAD, systemStatusItems, type StatusItem } from '@/lib/system-status';
import { useOrg } from './org-context';
import { useStudioSessions } from './studio-plugin';

/** What needs action across Studio, Roblox and the SDK, from data the dashboard already reads. */
export function useSystemStatus(): { items: StatusItem[]; loading: boolean } {
  const { org, can } = useOrg();
  const tokens = useStudioSessions(org.id);
  const connections = useConnections(org.id, can('connection.read'));
  const sdkUpdates = useSdkUpdates(org.id, can('analytics.read'));
  return {
    items: systemStatusItems({
      tokens: tokens.data,
      connections: connections.data?.items,
      sdkUpdates: sdkUpdates.data,
    }),
    loading: tokens.isPending,
  };
}

function ItemAction({ item }: { item: StatusItem }) {
  const { href } = useOrg();
  const toast = useToast();
  const action = item.action;
  if (!action) return null;
  if (action.kind === 'download-plugin') {
    return (
      <Button asChild size="sm" variant="secondary">
        <a
          href={PLUGIN_DOWNLOAD}
          download
          onClick={() =>
            toast.success(
              'Plugin downloaded',
              'Put it in your Plugins folder and restart Studio to finish.',
            )
          }
        >
          {action.label}
        </a>
      </Button>
    );
  }
  if (action.kind === 'reconnect-roblox') {
    return <RobloxConnectButton label={action.label} variant="secondary" hideWhenNotAllowed />;
  }
  return (
    <Button asChild size="sm" variant="secondary">
      <Link href={href(action.path)}>{action.label}</Link>
    </Button>
  );
}

/**
 * The status strip: shown only when something needs action (an old plugin or SDK, a Roblox
 * connection to reconnect). One row each, a coral or red dot, plain words, one secondary action.
 */
export function SystemStatusStrip() {
  const { items } = useSystemStatus();
  return (
    <div aria-live="polite">
      {items.length === 0 ? null : (
        <section
          aria-label="Needs action"
          className="divide-y divide-line rounded-lg bg-surface hairline"
        >
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-2 px-4 py-2.5 text-[13px] sm:flex-row sm:items-center"
            >
              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                <StatusDot tone={item.tone === 'danger' ? 'danger' : 'warn'} />
                <span className="min-w-0 text-fg">
                  {item.text}
                  {item.checkedAt ? (
                    <span className="text-fg-3"> · checked {timeAgo(item.checkedAt)}</span>
                  ) : null}
                </span>
              </span>
              <ItemAction item={item} />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

/** One dot for a rail or header: "All systems OK", or how many things need action. */
export function StatusSummaryDot() {
  const { items, loading } = useSystemStatus();
  if (loading) return null;
  const danger = items.some((i) => i.tone === 'danger');
  return (
    <span className="flex items-center gap-1.5 text-2xs text-fg-3">
      <StatusDot tone={items.length === 0 ? 'ok' : danger ? 'danger' : 'warn'} />
      {items.length === 0
        ? 'All systems OK'
        : `${items.length} ${items.length === 1 ? 'thing needs' : 'things need'} action`}
    </span>
  );
}
