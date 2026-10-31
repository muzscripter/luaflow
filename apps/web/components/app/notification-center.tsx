'use client';

import type { InboxItemDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpCircle, Bell } from 'lucide-react';
import Link from 'next/link';
import { DropdownMenu } from 'radix-ui';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { inboxKeys, useInboxUnread, useSdkUpdates } from '@/lib/inbox';
import { PLUGIN_DOWNLOAD } from '@/lib/system-status';

const SHOWN = 6;

/**
 * The bell: the newest inbox items (found games, assigned tasks, alerts, announcements) and any
 * "Update available", without leaving the page. The inbox keeps the full history.
 */
export function NotificationCenter({ className }: { className: string }) {
  const { org, href, can } = useOrg();
  const [open, setOpen] = useState(false);
  const unread = useInboxUnread().data ?? 0;
  const inbox = useQuery({
    queryKey: inboxKeys.list,
    queryFn: () => apiFetch<{ items: InboxItemDto[]; unread: number }>('/inbox'),
    enabled: open,
  });
  const updates = useSdkUpdates(org.id, can('analytics.read'));
  const outdated = updates.data?.items ?? [];
  const items = (inbox.data?.items ?? []).filter((item) => !item.archived).slice(0, SHOWN);
  const count = unread + (outdated.length > 0 ? 1 : 0);

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger className={className}>
        <Bell aria-hidden className="size-4" />
        {count > 0 ? (
          <span className="absolute top-1 right-1 size-1.5 rounded-full bg-accent" />
        ) : null}
        <span className="sr-only">Notifications{count > 0 ? `, ${count} new` : ''}</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 w-[min(22rem,calc(100vw-1rem))] rounded-md bg-surface-2 p-1 shadow-pop hairline data-[state=open]:animate-fade-up"
        >
          <DropdownMenu.Label className="flex items-center justify-between px-2 py-1.5 text-xs font-medium text-fg-2">
            Notifications
            {unread > 0 ? <span className="text-fg-3">{unread} unread</span> : null}
          </DropdownMenu.Label>
          {outdated.length > 0 && updates.data ? (
            <DropdownMenu.Item asChild className={itemClass}>
              <a href={PLUGIN_DOWNLOAD} download>
                <ArrowUpCircle aria-hidden className="mt-0.5 size-3.5 shrink-0 text-accent" />
                <span className="min-w-0">
                  <span className="block text-[13px] text-fg">Update available</span>
                  <span className="block text-xs text-fg-3">
                    SDK {updates.data.latestSdkVersion} is out ({outdated.length}{' '}
                    {outdated.length === 1 ? 'game' : 'games'} behind). Run shiplua update, and get
                    the latest Studio plugin here.
                  </span>
                </span>
              </a>
            </DropdownMenu.Item>
          ) : null}
          {inbox.isPending ? (
            <p className="px-2 py-3 text-xs text-fg-3">Loading…</p>
          ) : items.length === 0 && outdated.length === 0 ? (
            <p className="px-2 py-3 text-xs text-fg-3">You’re all caught up.</p>
          ) : (
            items.map((item) => (
              <DropdownMenu.Item key={item.key} asChild className={itemClass}>
                <Link href={`${href('/inbox')}?item=${encodeURIComponent(item.key)}`}>
                  <span
                    aria-hidden
                    className={cn(
                      'mt-1.5 size-1.5 shrink-0 rounded-full',
                      item.read ? 'bg-transparent' : 'bg-accent',
                    )}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] text-fg">{item.title}</span>
                    <span className="block truncate text-xs text-fg-3">
                      {item.preview} · {timeAgo(item.createdAt)}
                    </span>
                  </span>
                </Link>
              </DropdownMenu.Item>
            ))
          )}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href={href('/inbox')} className="justify-center text-xs">
              Open inbox
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const itemClass =
  'flex cursor-default items-start gap-2 rounded-sm px-2 py-1.5 text-fg-2 outline-none data-[highlighted]:bg-surface-3 data-[highlighted]:text-fg';
