'use client';

import type { LibraryItemDto } from '@luaflow/contracts';
import { Boxes, Loader2, MessageSquare, Pin } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { usePinMutation } from '@/lib/library';

export function libraryPath(item: Pick<LibraryItemDto, 'kind' | 'id'>) {
  return item.kind === 'conversation' ? `/ai?c=${item.id}` : `/experiences/${item.id}`;
}

/** One conversation or experience: opens on click, with a pin toggle on the right. */
export function LibraryRow({ item }: { item: LibraryItemDto }) {
  const { org, csrfToken, href } = useOrg();
  const pin = usePinMutation(org.id, csrfToken);
  const Icon = item.kind === 'conversation' ? MessageSquare : Boxes;
  const pending = pin.isPending && pin.variables?.id === item.id;
  const pinned = pending ? Boolean(pin.variables?.pinned) : item.pinned;
  const details = [
    item.kind === 'conversation' ? (item.project?.name ?? 'Whole studio') : 'Experience',
    item.at ? (item.kind === 'experience' ? `opened ${timeAgo(item.at)}` : timeAgo(item.at)) : null,
  ].filter(Boolean);
  return (
    <li className="group relative flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-2 hairline">
        <Icon className="size-3.5 text-fg-2" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={href(libraryPath(item))}
          className="block truncate text-sm text-fg after:absolute after:inset-0 focus-visible:outline-none"
        >
          {item.title}
        </Link>
        <p className="truncate text-xs text-fg-3">{details.join(' · ')}</p>
      </div>
      {item.answering ? (
        <span className="flex items-center gap-1.5 text-2xs text-fg-3">
          <Loader2 className="size-3 animate-spin" aria-hidden />
          Answering
        </span>
      ) : null}
      <button
        type="button"
        onClick={() => pin.mutate({ kind: item.kind, id: item.id, pinned: !item.pinned })}
        disabled={pending}
        aria-pressed={pinned}
        aria-label={pinned ? `Unpin ${item.title}` : `Pin ${item.title}`}
        className={cn(
          'relative z-10 rounded-md p-1.5 text-fg-3 hover:bg-surface-3 hover:text-fg focus-visible:opacity-100',
          !pinned && 'opacity-0 group-hover:opacity-100 max-lg:opacity-100',
        )}
      >
        <Pin className={cn('size-3.5', pinned && 'fill-current text-fg')} aria-hidden />
      </button>
    </li>
  );
}
