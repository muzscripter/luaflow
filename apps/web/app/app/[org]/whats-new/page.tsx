'use client';

import type { WhatsNewItem } from '@luaflow/contracts';
import { Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useWhatsNew, useWhatsNewRead } from '@/lib/whats-new';

const TAG: Record<string, string> = { new: 'New', improved: 'Improved', fixed: 'Fixed' };

/** Product release notes. Separate from the inbox so the unread count stays about messages. */
export default function WhatsNewPage() {
  const { csrfToken } = useOrg();
  const notes = useWhatsNew();
  const mark = useWhatsNewRead(csrfToken);

  const unreadKey =
    notes.data?.items
      .filter((item) => !item.read)
      .map((item) => item.id)
      .join(' ') ?? '';
  useEffect(() => {
    if (!unreadKey || mark.isPending) return;
    mark.mutate({
      keys: unreadKey.split(' ').map((id) => `whatsnew:${id}`),
      read: true,
    });
    // Marks the notes that were unread when this list arrived.
  }, [unreadKey, mark.isPending]);

  return (
    <>
      <PageHeader
        title="What's new"
        description="What changed in shipLua. Opening this page marks the current notes as read."
      />
      <PageBody>
        <QueryState query={notes} loading={<p className="text-sm text-fg-3">Loading…</p>}>
          {(data) =>
            data.items.length === 0 ? (
              <EmptyState icon={Sparkles} title="Nothing shipped yet">
                Release notes will show up here.
              </EmptyState>
            ) : (
              <ol className="max-w-2xl space-y-8">
                {data.items.map((item) => (
                  <Note key={item.id} item={item} />
                ))}
              </ol>
            )
          }
        </QueryState>
      </PageBody>
    </>
  );
}

function Note({ item }: { item: WhatsNewItem }) {
  return (
    <li id={item.id} className="scroll-mt-20">
      <p className="text-xs text-fg-3">
        <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
        {item.read ? null : <span className="ml-2 text-accent">New</span>}
      </p>
      <h2 className="mt-1 text-base font-medium">{item.title}</h2>
      <p className="mt-1 text-sm text-fg-2">{item.summary}</p>
      <ul className="mt-3 space-y-1.5">
        {item.changes.map((change) => (
          <li key={`${change.tag}-${change.text}`} className="flex gap-2 text-sm">
            <span
              className={cn(
                'mt-0.5 shrink-0 rounded px-1.5 text-2xs',
                change.tag === 'fixed' ? 'bg-surface-3 text-fg-2' : 'bg-accent/10 text-accent',
              )}
            >
              {TAG[change.tag] ?? change.tag}
            </span>
            <span className="text-fg-2">{change.text}</span>
          </li>
        ))}
      </ul>
    </li>
  );
}
