'use client';

import type { InboxItemDto, InboxKindDto } from '@luaflow/contracts';
import {
  Activity,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpRight,
  Bug,
  CircleDot,
  Gamepad2,
  Gift,
  Mail,
  MailOpen,
  Megaphone,
  MessageSquare,
  Sparkles,
  Sunrise,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { AskAiButton } from '@/components/ai/ask-button';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { inboxTargetHref } from '@/lib/inbox';

/* Inbox messages: one row in the list and the open message. */

const KIND_ICON: Record<InboxKindDto, LucideIcon> = {
  WELCOME: Sparkles,
  ANNOUNCEMENT: Megaphone,
  REPORT: Bug,
  INVITATION: UserPlus,
  ASSIGNED: CircleDot,
  ALERT: Activity,
  GIFT: Gift,
  ADMIN: MessageSquare,
  GAME: Gamepad2,
  BRIEF: Sunrise,
};

const TAG_LABEL: Record<string, string> = { new: 'New', improved: 'Improved', fixed: 'Fixed' };

export function ListSkeleton() {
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

export function MessageRow({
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

export function Message({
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
                    : item.kind === 'GAME'
                      ? 'Open game'
                      : item.kind === 'BRIEF'
                        ? 'Open the board'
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
