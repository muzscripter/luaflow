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
import { startDocDrag } from '@/lib/doc-drag';
import { DOC_KIND_LABEL, useDocs } from '@/lib/docs';
import { DOC_KIND_ICON } from './doc-card';
import { WriteDocDialog } from './write-doc-dialog';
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
    <div className="flex items-center gap-2">
      <WriteDocDialog />
      <Button asChild variant="secondary" size="sm">
        <Link href={href('/library/docs/new')}>
          <Plus aria-hidden />
          New doc
        </Link>
      </Button>
    </div>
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
              Keep update specs, plans, reports and your game design document here. Ask the AI to
              write one, or start from a template. The assistant reads them when you plan.
            </EmptyState>
          ) : (
            <Panel bodyClassName="p-0">
              <ul className="divide-y divide-line">
                {items.map((doc) => (
                  <li key={doc.id}>
                    <Link
                      href={href(`/library/docs/${doc.id}`)}
                      draggable
                      onDragStart={(event) => startDocDrag(event, doc)}
                      title="Drag into a chat to hand it to the AI"
                      className="flex items-start gap-3 px-4 py-3 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
                    >
                      <DocIcon kind={doc.kind} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm text-fg">{doc.title}</span>
                          <Tag>{DOC_KIND_LABEL[doc.kind]}</Tag>
                          {doc.fromAi ? <Tag>AI</Tag> : null}
                        </span>
                        {doc.excerpt ? (
                          <span className="mt-0.5 line-clamp-1 block text-xs text-fg-3">
                            {doc.excerpt}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-right text-xs text-fg-3">
                        {doc.release || doc.event || doc.project ? (
                          <span className="block max-w-40 truncate">
                            {(doc.release ?? doc.event ?? doc.project)!.name}
                          </span>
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

function DocIcon({ kind }: { kind: DocKind }) {
  const Icon = DOC_KIND_ICON[kind];
  return <Icon className="mt-0.5 size-4 shrink-0 text-fg-3" aria-hidden />;
}
