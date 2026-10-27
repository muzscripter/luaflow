'use client';

import { DOC_KINDS, type DocKind } from '@luaflow/contracts';
import { FileText, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Panel, Skeleton, Tag } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { DOC_KIND_LABEL, useDocs } from '@/lib/docs';
import { timeAgo } from '@/lib/format';

const FILTERS = [
  { value: 'all', label: 'All' },
  ...DOC_KINDS.map((kind) => ({ value: kind, label: DOC_KIND_LABEL[kind] })),
] as const;

/** The studio's docs, newest edit first. Everyone in the studio sees the same list. */
export function DocsList() {
  const { org, href } = useOrg();
  const [filter, setFilter] = useState<'all' | DocKind>('all');
  const docs = useDocs(org.id, filter === 'all' ? null : filter);
  const newDoc = (
    <Button asChild variant="secondary" size="sm">
      <Link href={href('/library/docs/new')}>
        <Plus aria-hidden />
        New doc
      </Link>
    </Button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedTabs tabs={FILTERS} value={filter} onChange={setFilter} label="Doc type" />
        {newDoc}
      </div>
      <QueryState query={docs} loading={<Skeleton className="h-48 w-full" />}>
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="No docs yet" icon={FileText} action={newDoc}>
              Write your game design document, a case study of a game you admire, or a postmortem
              after an update. The assistant can read them when you ask about your game.
            </EmptyState>
          ) : (
            <Panel bodyClassName="p-0">
              <ul className="divide-y divide-line">
                {items.map((doc) => (
                  <li key={doc.id}>
                    <Link
                      href={href(`/library/docs/${doc.id}`)}
                      className="flex items-start gap-3 px-4 py-3 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
                    >
                      <FileText className="mt-0.5 size-4 shrink-0 text-fg-3" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm text-fg">{doc.title}</span>
                          <Tag>{DOC_KIND_LABEL[doc.kind]}</Tag>
                        </span>
                        {doc.excerpt ? (
                          <span className="mt-0.5 line-clamp-1 block text-xs text-fg-3">
                            {doc.excerpt}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-right text-xs text-fg-3">
                        {doc.project ? (
                          <span className="block truncate">{doc.project.name}</span>
                        ) : null}
                        <span className="block">{timeAgo(doc.updatedAt)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )
        }
      </QueryState>
    </div>
  );
}
