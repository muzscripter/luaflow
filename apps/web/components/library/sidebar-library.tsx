'use client';

import type { LibraryItemDto } from '@luaflow/contracts';
import { Boxes, Loader2, MessageSquare, Pin } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { cn } from '@/lib/cn';
import { useLibrary } from '@/lib/library';
import { libraryPath } from './library-row';

const SHOWN = 6;

/** Pinned and recent work under the sidebar navigation, like a chat app's history. */
export function SidebarLibrary({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const { org, href } = useOrg();
  const library = useLibrary(org.id);
  if (!library.data) return null;
  const { pinned, recent } = library.data;
  if (pinned.length === 0 && recent.length === 0) return null;
  return (
    <div className="mt-5 space-y-5">
      {pinned.length > 0 ? (
        <Section label="Pinned" items={pinned.slice(0, SHOWN)} onNavigate={onNavigate} />
      ) : null}
      {recent.length > 0 ? (
        <Section label="Recents" items={recent.slice(0, SHOWN)} onNavigate={onNavigate} />
      ) : null}
      {pinned.length > SHOWN || recent.length > SHOWN ? (
        <Link
          href={href('/ai?tab=library')}
          onClick={onNavigate}
          className="block px-2 text-2xs text-fg-3 hover:text-fg"
        >
          See all in Library
        </Link>
      ) : null}
    </div>
  );
}

function Section({
  label,
  items,
  onNavigate,
}: {
  label: string;
  items: LibraryItemDto[];
  onNavigate?: (() => void) | undefined;
}) {
  const { href } = useOrg();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <div>
      <p className="mb-1 flex items-center gap-1 px-2 text-2xs font-medium text-fg-3">
        {label === 'Pinned' ? <Pin className="size-2.5" aria-hidden /> : null}
        {label}
      </p>
      <ul className="space-y-px">
        {items.map((item) => {
          const target = href(libraryPath(item));
          const active =
            item.kind === 'conversation'
              ? pathname === href('/ai') && params.get('c') === item.id
              : pathname.startsWith(target);
          const Icon = item.kind === 'conversation' ? MessageSquare : Boxes;
          return (
            <li key={`${item.kind}:${item.id}`}>
              <Link
                href={target}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                title={item.title}
                className={cn(
                  'flex h-7 items-center gap-2 rounded-md px-2 text-xs text-fg-2 hover:bg-surface-2 hover:text-fg',
                  active && 'bg-surface-2 text-fg',
                )}
              >
                {item.answering ? (
                  <Loader2
                    className="size-3 shrink-0 animate-spin text-fg-3"
                    aria-label="Answering"
                  />
                ) : (
                  <Icon className="size-3 shrink-0 text-fg-3" aria-hidden />
                )}
                <span className="truncate">{item.title}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
