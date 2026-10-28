'use client';

import type { InboxItemDto, InboxKindDto } from '@luaflow/contracts';
import {
  Activity,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpRight,
  Bug,
  CheckCheck,
  CircleDot,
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
import { Suspense, useEffect, useRef } from 'react';
import { AskAiButton } from '@/components/ai/ask-button';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Kbd, Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { inboxTargetHref, useInbox, useInboxMutations } from '@/lib/inbox';
import { messageItems, messageUnread, releaseNoteItems } from '@/lib/inbox-items';

type Filter = 'all' | 'unread' | 'news' | 'archived';

const KIND_ICON: Record<InboxKindDto, LucideIcon> = {
  WELCOME: Sparkles,
  ANNOUNCEMENT: Megaphone,
  CHANGELOG: Rocket,
  REPORT: Bug,
  INVITATION: UserPlus,
  ASSIGNED: CircleDot,
  ALERT: Activity,
};

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Messages' },
  { value: 'unread', label: 'Unread' },
  { value: 'news', label: "What's new" },
  { value: 'archived', label: 'Archived' },
];

const TAG_LABEL: Record<string, string> = { new: 'New', improved: 'Improved', fixed: 'Fixed' };

/** Linear-style inbox: the list on the left, the open message on the right. */
function InboxView() {
  const { csrfToken } = useOrg();
  const inbox = useInbox();
  const { mark } = useInboxMutations(csrfToken);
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
  const messages = messageItems(items);
  const notes = releaseNoteItems(items);
  const unreadMessages = messageUnread(items);
  const selected = items.find((item) => item.key === selectedKey) ?? null;

  // Opening a message reads it.
  useEffect(() => {
    if (selected && !selected.read && !mark.isPending) {
      mark.mutate({ keys: [selected.key], read: true });
    }
    // Runs when the open message changes.
  }, [selected?.key, selected?.read]);

  const visible =
    filter === 'news'
      ? notes.filter((item) => !item.archived)
      : messages.filter((item) =>
          filter === 'archived'
            ? item.archived
            : !item.archived && (filter === 'all' || !item.read),
        );
  const open = (key: string | null) => setParams({ item: key });
  const archive = (item: InboxItemDto) => {
    // Like Linear: archiving moves on to the next message.
    const index = visible.findIndex((entry) => entry.key === item.key);
    const next = visible[index + 1] ?? visible[index - 1];
    mark.mutate({ keys: [item.key], archived: !item.archived });
    open(next && next.key !== item.key ? next.key : null);
  };

  // j/k or arrows move, e archives, u toggles read, Esc closes. Not while typing.
  const keys = useRef({ visible, selected, open, archive, mark });
  keys.current = { visible, selected, open, archive, mark };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) {
        return;
      }
      const state = keys.current;
      const index = state.visible.findIndex((item) => item.key === state.selected?.key);
      const move = (step: number) => {
        const next = state.visible[Math.max(0, Math.min(state.visible.length - 1, index + step))];
        if (next) state.open(next.key);
      };
      if (event.key === 'j' || event.key === 'ArrowDown') move(index < 0 ? 0 : 1);
      else if (event.key === 'k' || event.key === 'ArrowUp') move(index < 0 ? 0 : -1);
      else if (event.key === 'e' && state.selected) state.archive(state.selected);
      else if (event.key === 'u' && state.selected) {
        state.mark.mutate({ keys: [state.selected.key], read: !state.selected.read });
      } else if (event.key === 'Escape' && state.selected) state.open(null);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)]">
      <section
        aria-label="Inbox"
        className={cn(
          'flex min-h-0 flex-col border-line lg:border-r',
          selected && 'hidden lg:flex',
        )}
      >
        <header className="flex items-center gap-2 border-b border-line px-3 py-2.5">
          <h1 className="mr-1 text-[13px] font-medium">Inbox</h1>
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
                {option.value === 'unread' && unreadMessages > 0 ? (
                  <span className="ml-1.5 tabular-nums text-fg-2">{unreadMessages}</span>
                ) : null}
              </button>
            ))}
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            aria-label="Mark all read"
            title="Mark all read"
            disabled={unreadMessages === 0 || mark.isPending}
            onClick={() => {
              const keys = messages
                .filter((item) => !item.read && !item.archived)
                .map((item) => item.key);
              if (keys.length > 0) mark.mutate({ keys, read: true });
            }}
          >
            <CheckCheck aria-hidden />
          </Button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <QueryState query={inbox} loading={<ListSkeleton />}>
            {() =>
              visible.length === 0 ? (
                <div className="p-4">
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
                      onOpen={() => open(item.key)}
                    />
                  ))}
                </ul>
              )
            }
          </QueryState>
        </div>
      </section>
      <div className={cn('min-h-0 overflow-y-auto', !selected && 'hidden lg:block')}>
        {selected ? (
          <Message
            item={selected}
            onBack={() => open(null)}
            onToggleRead={() => mark.mutate({ keys: [selected.key], read: !selected.read })}
            onToggleArchive={() => archive(selected)}
          />
        ) : (
          <div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 p-6 text-center">
            <InboxIcon className="size-10 text-fg-4" strokeWidth={1.25} aria-hidden />
            <p className="text-[13px] text-fg-3">No message selected</p>
            <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-2xs text-fg-4">
              <span>
                <Kbd>J</Kbd> <Kbd>K</Kbd> move
              </span>
              <span>
                <Kbd>E</Kbd> archive
              </span>
              <span>
                <Kbd>U</Kbd> read or unread
              </span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ListSkeleton() {
  return (
    <ul aria-hidden className="divide-y divide-line">
      {Array.from({ length: 6 }, (_, index) => (
        <li key={index} className="flex gap-3 px-3 py-3">
          <Skeleton className="size-6 rounded-md" />
          <span className="flex-1 space-y-2">
            <Skeleton className="h-3 w-3/5" />
            <Skeleton className="h-2.5 w-4/5" />
          </span>
        </li>
      ))}
    </ul>
  );
}

const EMPTY_TITLE: Record<Filter, string> = {
  all: 'Inbox zero',
  unread: 'All caught up',
  news: 'No release notes',
  archived: 'Nothing archived',
};
const EMPTY_TEXT: Record<Filter, string> = {
  all: 'Invites, task assignments, alerts and replies to your reports show up here. Release notes are under What’s new.',
  unread: 'You have read every message. New ones will show up here.',
  news: 'Product updates ship on the changelog. They do not count as unread messages.',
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
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? 'true' : undefined}
        ref={(node) => {
          if (active) node?.scrollIntoView({ block: 'nearest' });
        }}
        className={cn(
          'relative flex w-full gap-2.5 py-2.5 pr-3 pl-5 text-left transition-colors hover:bg-surface-2',
          active && 'bg-surface-2',
        )}
      >
        {!item.read ? (
          <span
            aria-hidden
            className="absolute top-[18px] left-2 size-1.5 rounded-full bg-accent"
          />
        ) : null}
        <span className="mt-px flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-3 hairline">
          <Icon className="size-3.5 text-fg-2" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-[13px]',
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
  const { href, org } = useOrg();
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
      ) : item.actions.length > 0 || item.link || item.path ? (
        <div className="mt-6 flex flex-wrap gap-2">
          {item.path ? (
            <Button asChild size="sm" variant="primary">
              <Link href={item.path}>
                {item.kind === 'ASSIGNED'
                  ? 'Open task'
                  : item.kind === 'ALERT'
                    ? 'See the numbers'
                    : 'Open'}
              </Link>
            </Button>
          ) : null}
          {item.ask && item.ask.orgId === org.id ? (
            <AskAiButton question={item.ask.question} projectId={item.ask.projectId}>
              Ask the AI why
            </AskAiButton>
          ) : null}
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
