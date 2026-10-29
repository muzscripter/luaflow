'use client';

import { ArrowUpCircle } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { useSdkUpdates } from '@/lib/inbox';

/** Where the newest Studio plugin downloads. Roblox does not let a site install plugins. */
export const PLUGIN_DOWNLOAD = '/studio/ShipLua.rbxmx';

/**
 * "Update available" on the dashboard when a game's servers report an older shipLua SDK. The SDK
 * and CLI update with `shiplua update`; the Studio plugin is one download and a Studio restart.
 */
export function UpdateNotice() {
  const { org, href, can } = useOrg();
  const updates = useSdkUpdates(org.id, can('analytics.read'));
  const items = updates.data?.items ?? [];
  const first = items[0];
  if (!first || !updates.data) return null;
  const names =
    items.length === 1 ? first.projectName : `${first.projectName} and ${items.length - 1} more`;
  return (
    <section
      role="status"
      className="flex flex-col gap-2 rounded-lg bg-surface p-4 hairline sm:flex-row sm:items-start"
    >
      <ArrowUpCircle aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium text-fg">Update available</p>
        <p className="mt-1 text-fg-2">
          {names} {items.length === 1 ? 'runs' : 'run'} shipLua SDK {first.sdkVersion}; the latest
          is {updates.data.latestSdkVersion}. Run <code className="font-mono">shiplua update</code>{' '}
          in the project, or replace the SDK from the game’s setup page, then publish.
        </p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <Link
            href={href(`/experiences/${first.projectId}/integration`)}
            className="text-fg underline underline-offset-4"
          >
            Update the SDK
          </Link>
          <a href={PLUGIN_DOWNLOAD} download className="text-fg-2 underline underline-offset-4">
            Get the latest Studio plugin
          </a>
          <span className="text-fg-3">Put it in your Plugins folder, then restart Studio.</span>
        </p>
      </div>
    </section>
  );
}
