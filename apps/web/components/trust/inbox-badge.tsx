'use client';

import { useOrg } from '@/components/app/org-context';
import { useTaskDrafts } from '@/components/work/task-drafts';
import { useInboxUnread } from '@/lib/inbox';

/** What needs the person: unread messages plus proposals awaiting approval. */
export function useInboxCount(): number {
  const { org } = useOrg();
  const unread = useInboxUnread().data ?? 0;
  const awaiting = useTaskDrafts(org.id).data?.length ?? 0;
  return unread + awaiting;
}

/** Inbox count for the sidebar. Renders nothing at zero. */
export function InboxBadge() {
  const count = useInboxCount();
  if (count === 0) return null;
  return (
    <span className="ml-auto min-w-4 rounded-full bg-accent/15 px-1.5 text-center text-2xs font-medium text-accent tabular-nums">
      <span className="sr-only">Needs you: </span>
      {count > 99 ? '99+' : count}
    </span>
  );
}
