'use client';

import { Paperclip } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DOC_KIND_ICON } from '@/components/library/doc-card';
import type { DraggedDoc } from '@/lib/doc-drag';
import { DOC_KIND_LABEL, useDocs } from '@/lib/docs';

/** Attach a Library doc to the message: a short searchable list, newest edit first. */
export function DocPicker({
  onPick,
  picked,
  disabled,
}: {
  onPick: (doc: DraggedDoc) => void;
  picked: string[];
  disabled?: boolean;
}) {
  const { org } = useOrg();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const docs = useDocs(org.id);
  const needle = q.trim().toLowerCase();
  const items = (docs.data ?? [])
    .filter((doc) => !picked.includes(doc.id))
    .filter((doc) => !needle || doc.title.toLowerCase().includes(needle))
    .slice(0, 8);
  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger
        disabled={disabled}
        aria-label="Attach a doc from the Library"
        title="Attach a doc (or drag one in)"
        className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-fg-2 hover:bg-surface-2 hover:text-fg disabled:opacity-50"
      >
        <Paperclip aria-hidden className="size-3.5" />
        <span className="hidden sm:inline">Doc</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="z-50 w-72 rounded-lg bg-surface-2 p-1 shadow-pop data-[state=open]:animate-fade-up"
        >
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
            placeholder="Find a doc"
            aria-label="Find a doc"
            className="mb-1 h-8 w-full rounded-md bg-bg-subtle px-2.5 text-xs text-fg hairline placeholder:text-fg-3 focus:outline-none"
          />
          {docs.isPending ? (
            <p className="px-2.5 py-2 text-xs text-fg-3">Loading docs…</p>
          ) : items.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-fg-3">
              {needle ? 'No doc matches.' : 'No docs in the Library yet.'}
            </p>
          ) : (
            items.map((doc) => {
              const Icon = DOC_KIND_ICON[doc.kind];
              return (
                <DropdownMenu.Item
                  key={doc.id}
                  onSelect={() => onPick({ id: doc.id, title: doc.title, kind: doc.kind })}
                  className="flex cursor-default items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-fg outline-none data-[highlighted]:bg-surface-3"
                >
                  <Icon aria-hidden className="size-3.5 shrink-0 text-fg-3" />
                  <span className="min-w-0 flex-1 truncate">{doc.title}</span>
                  <span className="shrink-0 text-2xs text-fg-3">{DOC_KIND_LABEL[doc.kind]}</span>
                </DropdownMenu.Item>
              );
            })
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
