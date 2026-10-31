'use client';

import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { useTaskDrafts } from '@/components/work/task-drafts';
import { useInboxUnread, useSdkUpdates } from '@/lib/inbox';

/**
 * The bell opens the Inbox, the one list of what needs a person: proposals waiting for approval,
 * messages and "Update available". The dot shows while any of them is new.
 */
export function NotificationCenter({ className }: { className: string }) {
  const { org, href, can } = useOrg();
  const unread = useInboxUnread().data ?? 0;
  const awaiting = useTaskDrafts(org.id).data?.length ?? 0;
  const outdated = useSdkUpdates(org.id, can('analytics.read')).data?.items.length ?? 0;
  const count = unread + awaiting + (outdated > 0 ? 1 : 0);
  const label = `Inbox${count > 0 ? `, ${count} need you` : ''}`;

  return (
    <Link href={href('/inbox')} className={className} aria-label={label} title="Inbox">
      <Bell aria-hidden className="size-4" />
      {count > 0 ? (
        <span className="absolute top-1 right-1 size-1.5 rounded-full bg-accent" />
      ) : null}
    </Link>
  );
}
