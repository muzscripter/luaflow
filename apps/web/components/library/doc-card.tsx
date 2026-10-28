'use client';

import type { DocKind, DocLinkDto } from '@luaflow/contracts';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  ClipboardList,
  FileText,
  NotebookPen,
  ScrollText,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { cn } from '@/lib/cn';
import { startDocDrag, type DraggedDoc } from '@/lib/doc-drag';
import { DOC_KIND_LABEL } from '@/lib/docs';

export const DOC_KIND_ICON: Record<DocKind, LucideIcon> = {
  DESIGN: BookOpen,
  SPEC: ScrollText,
  PLAN: ClipboardList,
  REPORT: BarChart3,
  CASE_STUDY: FileText,
  POSTMORTEM: FileText,
  NOTES: NotebookPen,
};

/**
 * A Library doc as an attachment card: its type, title and first lines, opening the doc itself.
 * Cards can be dragged into a message box to hand the doc to the assistant.
 */
export function DocCard({
  doc,
  note,
  className,
}: {
  doc: DocLinkDto;
  /** A short line above the title, e.g. "Saved to the Library". */
  note?: string;
  className?: string;
}) {
  const { href } = useOrg();
  const Icon = DOC_KIND_ICON[doc.kind];
  return (
    <Link
      href={href(`/library/docs/${doc.id}`)}
      draggable
      onDragStart={(event) => startDocDrag(event, doc)}
      className={cn(
        'group flex items-start gap-3 rounded-lg bg-surface p-3 hairline transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
        className,
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent/10 text-accent">
        <Icon aria-hidden className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-2xs text-fg-3">
          {note ? `${note} · ` : ''}
          {DOC_KIND_LABEL[doc.kind]}
        </span>
        <span className="block truncate text-sm font-medium text-fg">{doc.title}</span>
        {doc.excerpt ? (
          <span className="mt-0.5 line-clamp-2 block text-xs text-fg-3">{doc.excerpt}</span>
        ) : null}
      </span>
      <span className="inline-flex shrink-0 items-center gap-0.5 text-2xs text-fg-3 group-hover:text-fg">
        Open
        <ArrowUpRight aria-hidden className="size-3" />
      </span>
    </Link>
  );
}

/** A doc attached to a message, small enough to sit in a row; removable while composing. */
export function DocChip({ doc, onRemove }: { doc: DraggedDoc; onRemove?: () => void }) {
  const { href } = useOrg();
  const Icon = DOC_KIND_ICON[doc.kind];
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-surface-2 py-0.5 pr-1 pl-2 text-xs text-fg hairline">
      <Icon aria-hidden className="size-3.5 shrink-0 text-accent" />
      <Link
        href={href(`/library/docs/${doc.id}`)}
        className="min-w-0 truncate hover:underline"
        title={`${DOC_KIND_LABEL[doc.kind]}: ${doc.title}`}
      >
        {doc.title}
      </Link>
      {onRemove ? (
        <button
          type="button"
          aria-label={`Remove ${doc.title}`}
          onClick={onRemove}
          className="rounded-sm p-0.5 text-fg-3 hover:bg-surface-3 hover:text-fg"
        >
          <X aria-hidden className="size-3" />
        </button>
      ) : (
        <span className="w-1" />
      )}
    </span>
  );
}
