'use client';

import type { InboxItemDto, InboxKindDto } from '@luaflow/contracts';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpRight,
  Bug,
  CheckCheck,
  Inbox as InboxIcon,
  Mail,
  MailOpen,
  Megaphone,
  Rocket,
  Sparkles,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { inboxTargetHref, useInbox, useInboxMutations } from '@/lib/inbox';

type Filter = 'all' | 'unread' | 'archived';

const KIND_ICON: Record<InboxKindDto, LucideIcon> = {
  WELCOME: Sparkles,
  ANNOUNCEMENT: Megaphone,
  CHANGELOG: Rocket,
  REPORT: Bug,
  INVITATION: UserPlus,
};

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'archived', label: 'Archived' },
];

const TAG_LABEL: Record<string, string> = { new: 'New', improved: 'Improved', fixed: 'Fixed' };

/** Linear-style inbox: the list on the left, the open message on the right. */
function InboxView() {
  const { csrfToken } = useOrg();
  const inbox = useInbox();
  const { mark, readAll } = useInboxMutations(csrfToken);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filter = (params.get('filter') as Filter | null) ?? 'all';
  const selectedKey = params.get('item');

  const setParams = (next: { filter?: Filter; item?: string | null }) => {
    const search = new URLSearchParams(params.toString());
    if (next.filter) search.set('filter', next.filter);
    if (next.item === null) search.delete('item');
    else if (next.item) search.set('item', next.item);
    if (search.get('filter') === 'all') search.delete('filter');
    const query = search.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const items = inbox.data?.items ?? [];
  const selected = items.find((item) => item.key === selectedKey) ?? null;

  // Opening a message reads it.
  useEffect(() => {
    if (selected && !selected.read && !mark.isPending) {
      mark.mutate({ keys: [selected.key], read: true });
    }
    // Runs when the open message changes.
  }, [selected?.key, selected?.read]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 sm:px-6">
        <h1 className="text-base font-semibold tracking-[-0.01em]">Inbox</h1>
        <div
          role="tablist"
          aria-label="Show"
          className="flex gap-0.5 rounded-md bg-bg-subtle p-0.5 hairline"
        >
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={filter === option.value}
              onClick={() => setParams({ filter: option.value, item: null })}
              className={cn(
                'h-6 rounded-sm px-2.5 text-xs text-fg-3 transition-colors hover:text-fg',
                filter === option.value && 'bg-surface-3 text-fg hairline',
              )}
            >
              {option.label}
              {option.value === 'unread' && inbox.data?.unread ? (
                <span className="ml-1.5 tabular-nums text-fg-2">{inbox.data.unread}</span>
              ) : null}
            </button>
          ))}
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          disabled={!inbox.data?.unread || readAll.isPending}
          onClick={() => readAll.mutate()}
        >
          <CheckCheck aria-hidden />
          Mark all read
        </Button>
      </header>
      <QueryState query={inbox} loading={<Skeleton className="m-6 h-96" />}>
        {({ items: all }) => {
          const visible = all.filter((item) =>
            filter === 'archived'
              ? item.archived
              : !item.archived && (filter === 'all' || !item.read),
          );
          return (
            <div className="grid min-h-0 flex-1 lg:h-[calc(100dvh-3.1rem)] lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
              <div
                className={cn(
                  'min-h-0 overflow-y-auto border-line lg:border-r',
                  selected && 'hidden lg:block',
                )}
              >
                {visible.length === 0 ? (
                  <div className="p-6">
                    <EmptyState icon={InboxIcon} title={EMPTY_TITLE[filter]}>
                      {EMPTY_TEXT[filter]}
                    </EmptyState>
                  </div>
                ) : (
                  <ul aria-label="Messages">
                    {visible.map((item) => (
                      <ListRow
                        key={item.key}
                        item={item}
                        active={item.key === selected?.key}
                        onOpen={() => setParams({ item: item.key })}
                      />
                    ))}
                  </ul>
                )}
              </div>
              <div className={cn('min-h-0 overflow-y-auto', !selected && 'hidden lg:block')}>
                {selected ? (
                  <Message
                    item={selected}
                    onBack={() => setParams({ item: null })}
                    onToggleRead={() => mark.mutate({ keys: [selected.key], read: !selected.read })}
                    onToggleArchive={() => {
                      mark.mutate({ keys: [selected.key], archived: !selected.archived });
                      setParams({ item: null });
                    }}
                  />
                ) : (
                  <div className="flex h-full min-h-64 flex-col items-center justify-center gap-2 p-6 text-center">
                    <InboxIcon className="size-5 text-fg-4" aria-hidden />
                    <p className="text-sm text-fg-3">Pick a message to read it.</p>
                  </div>
                )}
              </div>
            </div>
          );
        }}
      </QueryState>
    </div>
  );
}

const EMPTY_TITLE: Record<Filter, string> = {
  all: 'Inbox zero',
  unread: 'All caught up',
  archived: 'Nothing archived',
};
const EMPTY_TEXT: Record<Filter, string> = {
  all: 'Announcements, product updates and replies to your reports will show up here.',
  unread: 'You have read everything. New messages will show up here.',
  archived: 'Archive a message to move it out of your inbox. It stays here.',
};

function ListRow({
  item,
  active,
  onOpen,
}: {
  item: InboxItemDto;
  active: boolean;
  onOpen: () => void;
}) {
  const Icon = KIND_ICON[item.kind];
  return (
    <li className="border-b border-line">
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2',
          active && 'bg-surface-2 shadow-[inset_2px_0_0_var(--color-fg)]',
        )}
      >
        <span className="relative mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-3 hairline">
          <Icon className="size-3.5 text-fg-2" aria-hidden />
          {!item.read ? (
            <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-accent ring-2 ring-bg" />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-sm',
                item.read ? 'text-fg-2' : 'font-medium text-fg',
              )}
            >
              {item.title}
            </span>
            <time dateTime={item.createdAt} className="shrink-0 text-2xs text-fg-3">
              {timeAgo(item.createdAt)}
            </time>
          </span>
          <span className="mt-0.5 block truncate text-xs text-fg-3">
            {item.from}: {item.preview}
          </span>
          {!item.read ? <span className="sr-only">Unread</span> : null}
        </span>
      </button>
    </li>
  );
}

function Message({
  item,
  onBack,
  onToggleRead,
  onToggleArchive,
}: {
  item: InboxItemDto;
  onBack: () => void;
  onToggleRead: () => void;
  onToggleArchive: () => void;
}) {
  const { href } = useOrg();
  return (
    <article className="mx-auto max-w-2xl px-4 py-6 sm:px-8 lg:py-10">
      <div className="mb-6 flex items-center gap-1">
        <Button size="sm" variant="ghost" onClick={onBack} className="lg:hidden">
          <ArrowLeft aria-hidden />
          Inbox
        </Button>
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={onToggleRead}>
            {item.read ? <Mail aria-hidden /> : <MailOpen aria-hidden />}
            {item.read ? 'Mark unread' : 'Mark read'}
          </Button>
          <Button size="sm" variant="ghost" onClick={onToggleArchive}>
            {item.archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
            {item.archived ? 'Move to inbox' : 'Archive'}
          </Button>
        </div>
      </div>
      <p className="text-xs text-fg-3">
        {item.from} ·{' '}
        <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)}>
          {formatDateTime(item.createdAt)}
        </time>
      </p>
      <h2 className="mt-2 text-xl font-semibold tracking-[-0.02em] text-fg">{item.title}</h2>
      <div className="mt-4 space-y-3 text-[15px] leading-7 text-fg-2">
        {item.body.map((paragraph, index) => (
          <p key={index} className="whitespace-pre-wrap">
            {paragraph}
          </p>
        ))}
      </div>
      {item.bullets.length > 0 ? (
        <ul className="mt-5 space-y-2 rounded-lg bg-surface p-4 hairline">
          {item.bullets.map((bullet) => (
            <li key={bullet.text} className="flex gap-3 text-sm leading-6 text-fg-2">
              <span
                className={cn(
                  'w-16 shrink-0 text-xs leading-6 font-medium',
                  bullet.tag === 'new'
                    ? 'text-accent'
                    : bullet.tag === 'fixed'
                      ? 'text-ok'
                      : 'text-fg-2',
                )}
              >
                {TAG_LABEL[bullet.tag] ?? bullet.tag}
              </span>
              <span>{bullet.text}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {item.kind === 'WELCOME' ? (
        <ol className="mt-6 grid gap-2 sm:grid-cols-2">
          {item.actions.map((action, index) => (
            <li key={action.target}>
              <Link
                href={inboxTargetHref(action.target, href)}
                className="group flex h-full gap-3 rounded-lg bg-surface p-4 hairline transition-colors hover:bg-surface-2"
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xs text-fg-2 tabular-nums hairline">
                  {index + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-fg">{action.label}</span>
                  <span className="mt-0.5 block text-xs text-fg-3">{action.description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : item.actions.length > 0 || item.link ? (
        <div className="mt-6 flex flex-wrap gap-2">
          {item.actions.map((action) => (
            <Button key={action.target} asChild size="sm">
              <Link href={inboxTargetHref(action.target, href)}>{action.label}</Link>
            </Button>
          ))}
          {item.link ? (
            <Button asChild size="sm" variant="outline">
              <a href={item.link.url} rel="noopener noreferrer">
                {item.link.label}
                <ArrowUpRight aria-hidden />
              </a>
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export default function InboxPage() {
  return (
    <Suspense>
      <InboxView />
    </Suspense>
  );
}
