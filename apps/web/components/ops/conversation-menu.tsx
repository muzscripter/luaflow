'use client';

import type { ConversationSummaryDto } from '@luaflow/contracts';
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { ContextMenu, DropdownMenu } from 'radix-ui';
import { useState, type ReactElement, type ReactNode } from 'react';
import { menuContent, menuItem } from '@/components/app/sidebar';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import {
  displayTitle,
  useConversationMutations,
  useDeleteConversationWithUndo,
} from '@/lib/conversations';
import { formText } from '@/lib/form';
import { useConfirm } from '@/components/ui/confirm-dialog';

/**
 * Archive / rename / delete for a conversation. Right-click opens a context menu; the overflow
 * button (and long-press via the same trigger on touch) covers keyboard and touch. Mutations go
 * through the existing auth'd PATCH/DELETE routes.
 */
export function ConversationMenu({
  conversation,
  children,
  onOpen,
  onDeleted,
}: {
  conversation: ConversationSummaryDto;
  children: ReactElement;
  onOpen: () => void;
  onDeleted?: () => void;
}) {
  const confirm = useConfirm();
  const { org, csrfToken } = useOrg();
  const { update } = useConversationMutations(org.id, csrfToken);
  const remove = useDeleteConversationWithUndo(org.id, csrfToken);
  const [renaming, setRenaming] = useState(false);
  const title = displayTitle(conversation);
  const archived = conversation.archivedAt !== null;

  const actions = {
    rename: () => setRenaming(true),
    archive: () => update.mutate({ id: conversation.id, body: { archived: !archived } }),
    delete: async () => {
      const ok = await confirm({
        title: `Delete “${title}”?`,
        description: 'It leaves the list. You get a short Undo right after.',
        confirmLabel: 'Delete',
        tone: 'danger',
      });
      if (!ok) return;
      remove({ id: conversation.id, title });
      onDeleted?.();
    },
  };

  return (
    <>
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content className={menuContent} aria-label={`${title} actions`}>
            <ContextMenu.Label className="truncate px-2 py-1.5 text-2xs font-medium text-fg-3">
              {title}
            </ContextMenu.Label>
            <ContextMenu.Item className={menuItem} onSelect={onOpen}>
              Open
            </ContextMenu.Item>
            <ContextMenu.Item className={menuItem} onSelect={actions.rename}>
              <Pencil aria-hidden className="size-3.5" />
              Rename
            </ContextMenu.Item>
            <ContextMenu.Item className={menuItem} onSelect={actions.archive}>
              {archived ? (
                <ArchiveRestore aria-hidden className="size-3.5" />
              ) : (
                <Archive aria-hidden className="size-3.5" />
              )}
              {archived ? 'Unarchive' : 'Archive'}
            </ContextMenu.Item>
            <ContextMenu.Separator className="my-1 h-px bg-line" />
            <ContextMenu.Item
              className={cn(menuItem, 'text-danger data-[highlighted]:text-danger')}
              onSelect={() => void actions.delete()}
            >
              <Trash2 aria-hidden className="size-3.5" />
              Delete
            </ContextMenu.Item>
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
      {renaming ? (
        <RenameDialog
          title={title}
          onClose={() => setRenaming(false)}
          onSave={(next) => {
            if (next && next !== conversation.title) {
              update.mutate({ id: conversation.id, body: { title: next } });
            }
            setRenaming(false);
          }}
        />
      ) : null}
    </>
  );
}

/** Overflow control for keyboard / touch when right-click is unavailable. */
export function ConversationMenuButton({
  conversation,
  onOpen,
  onDeleted,
}: {
  conversation: ConversationSummaryDto;
  onOpen: () => void;
  onDeleted?: () => void;
}) {
  const confirm = useConfirm();
  const { org, csrfToken } = useOrg();
  const { update } = useConversationMutations(org.id, csrfToken);
  const remove = useDeleteConversationWithUndo(org.id, csrfToken);
  const [renaming, setRenaming] = useState(false);
  const title = displayTitle(conversation);
  const archived = conversation.archivedAt !== null;

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${title}`}
            className="size-7 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100"
            onClick={(event) => event.stopPropagation()}
          >
            <MoreHorizontal aria-hidden className="size-3.5" />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={4} className={cn(menuContent, 'w-48')}>
            <DropdownMenu.Item className={menuItem} onSelect={onOpen}>
              Open
            </DropdownMenu.Item>
            <DropdownMenu.Item className={menuItem} onSelect={() => setRenaming(true)}>
              <Pencil aria-hidden className="size-3.5" />
              Rename
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className={menuItem}
              onSelect={() => update.mutate({ id: conversation.id, body: { archived: !archived } })}
            >
              {archived ? (
                <ArchiveRestore aria-hidden className="size-3.5" />
              ) : (
                <Archive aria-hidden className="size-3.5" />
              )}
              {archived ? 'Unarchive' : 'Archive'}
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="my-1 h-px bg-line" />
            <DropdownMenu.Item
              className={cn(menuItem, 'text-danger data-[highlighted]:text-danger')}
              onSelect={() => {
                void confirm({
                  title: `Delete “${title}”?`,
                  description: 'It leaves the list. You get a short Undo right after.',
                  confirmLabel: 'Delete',
                  tone: 'danger',
                }).then((ok) => {
                  if (!ok) return;
                  remove({ id: conversation.id, title });
                  onDeleted?.();
                });
              }}
            >
              <Trash2 aria-hidden className="size-3.5" />
              Delete
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {renaming ? (
        <RenameDialog
          title={title}
          onClose={() => setRenaming(false)}
          onSave={(next) => {
            if (next && next !== conversation.title) {
              update.mutate({ id: conversation.id, body: { title: next } });
            }
            setRenaming(false);
          }}
        />
      ) : null}
    </>
  );
}

function RenameDialog({
  title,
  onClose,
  onSave,
}: {
  title: string;
  onClose: () => void;
  onSave: (title: string) => void;
}) {
  return (
    <div
      role="dialog"
      aria-label="Rename conversation"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[20vh]"
      onClick={onClose}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <form
        className="w-full max-w-sm rounded-lg bg-surface p-3 shadow-pop"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          onSave(formText(new FormData(event.currentTarget), 'title').trim());
        }}
      >
        <Input
          name="title"
          aria-label="Conversation title"
          defaultValue={title}
          maxLength={80}
          autoFocus
          className="h-9"
        />
        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm">
            Save
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Wrapper so the overflow button can sit beside the list row without nesting buttons. */
export function ConversationRowShell({ children, menu }: { children: ReactNode; menu: ReactNode }) {
  return (
    <div className="group relative flex items-stretch">
      <div className="min-w-0 flex-1">{children}</div>
      <div className="absolute top-1.5 right-1.5">{menu}</div>
    </div>
  );
}
