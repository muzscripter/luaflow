'use client';

import type { WhatsNewItem } from '@luaflow/contracts';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DashCard } from '@/components/dash';
import { safeStorage } from '@/components/dash/storage';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { formatDay } from '@/lib/work';
import { useWhatsNew, useWhatsNewRead } from '@/lib/whats-new';
import { isoWeekKey, pickRecentNotes } from '@/lib/whats-new-week';

const TAG: Record<string, string> = { new: 'New', improved: 'Improved', fixed: 'Fixed' };

/** The strongest change in a note decides its chip: new over improved over fixed. */
function noteTag(item: WhatsNewItem): string {
  for (const tag of ['new', 'improved', 'fixed']) {
    if (item.changes.some((change) => change.tag === tag)) return tag;
  }
  return 'new';
}

/** Up to three recent release notes on Home. Hidden for the week once dismissed. */
export function WhatsNewCard() {
  const { org, csrfToken, href } = useOrg();
  const notes = useWhatsNew();
  const mark = useWhatsNewRead(csrfToken);
  const dismissKey = `lf:home-whats-new:${org.id}:${isoWeekKey(Date.now())}`;
  const [dismissed, setDismissed] = useState(() => safeStorage.getItem(dismissKey) === '1');
  const picked = useMemo(() => pickRecentNotes(notes.data?.items ?? [], Date.now()), [notes.data]);
  const shown = picked.notes;
  const title = picked.thisWeek ? "What's new this week" : "What's new";

  if (dismissed) return null;
  if (notes.isError) {
    return <p className="px-1 text-xs text-fg-3">What's new could not be loaded.</p>;
  }
  if (notes.isPending) {
    return (
      <DashCard title="What's new this week">
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </DashCard>
    );
  }
  if (notes.data.items.length === 0) return null;

  const unread = shown.filter((item) => !item.read);
  return (
    <DashCard
      title={title}
      description="Recent changes in shipLua"
      actions={
        <>
          {unread.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={mark.isPending}
              onClick={() =>
                mark.mutate({ keys: unread.map((item) => `whatsnew:${item.id}`), read: true })
              }
            >
              Mark as read
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              safeStorage.setItem(dismissKey, '1');
              setDismissed(true);
            }}
          >
            Dismiss
          </Button>
        </>
      }
    >
      <ul className="space-y-2">
        {shown.map((item) => (
          <li key={item.id} className="flex items-center gap-2">
            <span
              aria-hidden={item.read}
              role={item.read ? undefined : 'img'}
              aria-label={item.read ? undefined : 'Unread'}
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                item.read ? 'bg-transparent' : 'bg-accent',
              )}
            />
            <span className="shrink-0 rounded bg-accent/10 px-1.5 text-2xs text-accent">
              {TAG[noteTag(item)]}
            </span>
            <span className="min-w-0 flex-1 truncate">{item.title}</span>
            <time dateTime={item.date} className="shrink-0 text-2xs text-fg-3">
              {formatDay(item.date)}
            </time>
          </li>
        ))}
      </ul>
      <Link
        href={href('/whats-new')}
        className="mt-3 inline-flex min-h-8 items-center text-xs text-fg-2 hover:text-fg"
      >
        See all
      </Link>
    </DashCard>
  );
}
