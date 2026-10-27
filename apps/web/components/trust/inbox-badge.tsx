'use client';

import { useInboxUnread } from '@/lib/inbox';

/** Unread inbox count for the sidebar. Renders nothing at zero. */
export function InboxBadge() {
  const unread = useInboxUnread().data ?? 0;
  if (unread === 0) return null;
  return (
    <span className="ml-auto min-w-4 rounded-full bg-accent/15 px-1.5 text-center text-2xs font-medium text-accent tabular-nums">
      <span className="sr-only">Unread messages: </span>
      {unread > 99 ? '99+' : unread}
    </span>
  );
}
