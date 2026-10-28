'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { DocCard } from '@/components/library/doc-card';
import { WriteDocDialog } from '@/components/library/write-doc-dialog';
import { Button } from '@/components/ui/button';
import { Panel, Skeleton } from '@/components/ui/misc';
import { useLinkedDocs, type DocLinkFilter } from '@/lib/docs';

/** The specs, plans and reports about one update or LiveOps event, with "Write with AI" prefilled. */
export function LinkedDocs({
  link,
  projectId,
  prompt,
}: {
  link: Pick<DocLinkFilter, 'releaseId' | 'eventId'>;
  projectId?: string | null;
  /** What the AI is asked to write by default. */
  prompt: string;
}) {
  const { org, href, can } = useOrg();
  const docs = useLinkedDocs(org.id, link);
  const items = docs.data ?? [];
  return (
    <Panel
      title="Docs"
      actions={
        <WriteDocDialog
          defaults={{
            kind: link.eventId ? 'PLAN' : 'SPEC',
            prompt,
            ...(projectId ? { projectId } : {}),
            ...link,
          }}
        />
      }
      bodyClassName="space-y-2"
    >
      {docs.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : items.length === 0 ? (
        <p className="text-xs text-fg-3">
          No docs yet. Ask the AI to write a spec or plan, or link a doc from the Library.
        </p>
      ) : (
        items.map((doc) => <DocCard key={doc.id} doc={doc} />)
      )}
      {can('project.notes') ? (
        <Button asChild variant="ghost" size="sm">
          <Link href={href('/ai?tab=library&section=docs')}>
            <Plus aria-hidden />
            Browse the Library
          </Link>
        </Button>
      ) : null}
    </Panel>
  );
}
