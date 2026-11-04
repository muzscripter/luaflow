'use client';

import type { ApprovalItemDto, InboxItemDto } from '@luaflow/contracts';
import { CheckCheck, Inbox as InboxIcon } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { FeatureHelp } from '@/components/app/feature-help';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { PLUGIN_DOWNLOAD } from '@/lib/system-status';
import { ApprovalDetail } from '@/components/inbox/approval-detail';
import { ListSection, ProposalRow, UpdateRow } from '@/components/inbox/inbox-rows';
import { ListSkeleton, Message, MessageRow } from '@/components/inbox/message-parts';
import { RunningView } from '@/components/inbox/running-view';
import { ScheduledPanel } from '@/components/ops/scheduled-panel';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { isActiveRun, useAgentRuns } from '@/lib/agents';
import { useApprovals } from '@/lib/approvals';
import { cn } from '@/lib/cn';
import { useInbox, useInboxMutations, useSdkUpdates } from '@/lib/inbox';
import { groupMessages } from '@/lib/inbox-groups';
import { inboxKeysBlocked } from '@/lib/inbox-keys';

type View = 'needs' | 'running' | 'scheduled' | 'done';
const VIEWS: readonly View[] = ['needs', 'running', 'scheduled', 'done'];

/** Proposals share the `item` param with messages; inbox message keys never use this prefix. */
const PROPOSAL = 'approval:';

type Entry =
  | { type: 'proposal'; key: string; item: ApprovalItemDto }
  | {
      type: 'message';
      key: string;
      item: InboxItemDto;
      /** On the newest alert of a game: older alerts for the same game, folded under it. */
      grouped?: { count: number; unread: number; expanded: boolean; keys: string[] };
      /** An older alert shown under its group's newest one. */
      nested?: boolean;
    };

/**
 * One inbox for everything that needs a person: what agents propose (Awaiting approval) and
 * messages, plus what agents are running, what is scheduled, and what was decided. Proposals and
 * messages use the list on the left and the open item on the right.
 */
function InboxView() {
  const { org, csrfToken, can } = useOrg();
  const inbox = useInbox();
  const approvals = useApprovals(org.id);
  const runs = useAgentRuns(org.id);
  const updates = useSdkUpdates(org.id, can('analytics.read'));
  const { mark, readAll } = useInboxMutations(csrfToken);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = params.get('view') as View | null;
  // Old links: ?filter=archived was the archive, ?filter=unread the unread list.
  const view: View =
    requested && VIEWS.includes(requested)
      ? requested
      : params.get('filter') === 'archived'
        ? 'done'
        : 'needs';
  const selectedKey = params.get('item');

  const setParams = (next: { view?: View; item?: string | null; run?: string | null }) => {
    const search = new URLSearchParams(params.toString());
    search.delete('filter');
    if (next.view) search.set('view', next.view);
    if (search.get('view') === 'needs') search.delete('view');
    if (next.item === null) search.delete('item');
    else if (next.item) search.set('item', next.item);
    if (next.run === null) search.delete('run');
    else if (next.run) search.set('run', next.run);
    const query = search.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const messages = inbox.data?.items ?? [];
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggleGroup = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const awaiting = approvals.data?.awaiting ?? [];
  const decided = approvals.data?.done ?? [];
  const outdated = updates.data?.items ?? [];
  const running = (runs.data ?? []).filter((run) => isActiveRun(run.status)).length;

  const proposalEntries = (items: ApprovalItemDto[]): Entry[] =>
    items.map((item) => ({ type: 'proposal', key: PROPOSAL + item.draft.id, item }));
  const messageEntries = (items: InboxItemDto[]): Entry[] =>
    groupMessages(items).flatMap(({ head, rest }): Entry[] => {
      if (rest.length === 0) return [{ type: 'message', key: head.key, item: head }];
      const open = expanded.has(head.key);
      return [
        {
          type: 'message',
          key: head.key,
          item: head,
          grouped: {
            count: rest.length,
            unread: rest.filter((r) => !r.read).length,
            expanded: open,
            keys: [head.key, ...rest.map((r) => r.key)],
          },
        },
        ...(open
          ? rest.map((item): Entry => ({ type: 'message', key: item.key, item, nested: true }))
          : []),
      ];
    });
  const sections: { title: string; entries: Entry[]; empty: string }[] =
    view === 'done'
      ? [
          {
            title: 'Decided',
            entries: proposalEntries(decided),
            empty: 'Proposals someone approved or rejected in the last 30 days show here.',
          },
          {
            title: 'Archived messages',
            entries: messageEntries(messages.filter((m) => m.archived)),
            empty: 'Archive a message to move it here.',
          },
        ]
      : [
          {
            title: 'Awaiting approval',
            entries: proposalEntries(awaiting),
            empty: 'Nothing is waiting. What agents and AI tools propose lands here first.',
          },
          {
            title: 'Messages',
            entries: messageEntries(messages.filter((m) => !m.archived)),
            empty: 'Replies, invitations and messages from the shipLua team show up here.',
          },
        ];
  const visible = sections.flatMap((section) => section.entries);
  const selected = visible.find((entry) => entry.key === selectedKey) ?? null;
  const selectedMessage = selected?.type === 'message' ? selected.item : null;

  // Opening a message reads it.
  useEffect(() => {
    if (selectedMessage && !selectedMessage.read && !mark.isPending) {
      mark.mutate({ keys: [selectedMessage.key], read: true });
    }
    // Runs when the open message changes.
  }, [selectedMessage?.key, selectedMessage?.read]);

  const open = (key: string | null) => setParams({ item: key });
  const archive = (item: InboxItemDto) => {
    // Like Linear: archiving moves on to the next item.
    const index = visible.findIndex((entry) => entry.key === item.key);
    const next = visible[index + 1] ?? visible[index - 1];
    mark.mutate({ keys: [item.key], archived: !item.archived });
    open(next && next.key !== item.key ? next.key : null);
  };

  // j/k or arrows move, e archives, u toggles read, Esc closes. Not while typing.
  const keys = useRef({ visible, selected, open, archive, mark, view });
  keys.current = { visible, selected, open, archive, mark, view };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const dialogOpen = Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));
      if (inboxKeysBlocked(target, dialogOpen)) return;
      const state = keys.current;
      if (state.view === 'running' || state.view === 'scheduled') return;
      const index = state.visible.findIndex((entry) => entry.key === state.selected?.key);
      const message = state.selected?.type === 'message' ? state.selected.item : null;
      const move = (step: number) => {
        const next = state.visible[Math.max(0, Math.min(state.visible.length - 1, index + step))];
        if (next) state.open(next.key);
      };
      if (event.key === 'j' || event.key === 'ArrowDown') move(index < 0 ? 0 : 1);
      else if (event.key === 'k' || event.key === 'ArrowUp') move(index < 0 ? 0 : -1);
      else if (event.key === 'e' && message) state.archive(message);
      else if (event.key === 'u' && message) {
        state.mark.mutate({ keys: [message.key], read: !message.read });
      } else if (event.key === 'Escape' && state.selected) state.open(null);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const tabs = [
    {
      value: 'needs' as const,
      label: 'Needs you',
      count: awaiting.length + (inbox.data?.unread ?? 0) || null,
    },
    { value: 'running' as const, label: 'Running', count: running || null },
    { value: 'scheduled' as const, label: 'Scheduled' },
    { value: 'done' as const, label: 'Done' },
  ];
  const list = view === 'needs' || view === 'done';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header
        className={cn(
          'flex flex-wrap items-center gap-2 border-b border-line px-3 py-2',
          list && selected && 'hidden lg:flex',
        )}
      >
        <h1 className="mr-1 text-[13px] font-medium">Inbox</h1>
        <FeatureHelp
          help={{
            title: 'Inbox',
            body: 'Everything that needs a person. Agents only read on their own; anything they want changed waits here until someone approves or rejects it.',
            href: '/docs/agents',
          }}
        />
        <SegmentedTabs
          label="Show"
          tabs={tabs}
          value={view}
          onChange={(next) => setParams({ view: next, item: null, run: null })}
          className="order-last w-full min-w-0 sm:order-none sm:w-auto"
        />
        {list ? (
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            aria-label="Mark all messages read"
            title="Mark all messages read"
            disabled={!inbox.data?.unread || readAll.isPending}
            onClick={() => readAll.mutate()}
          >
            <CheckCheck aria-hidden />
          </Button>
        ) : null}
      </header>

      {view === 'running' ? (
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
          <RunningView
            runId={params.get('run') ?? undefined}
            onOpen={(run) => setParams({ run })}
          />
        </div>
      ) : view === 'scheduled' ? (
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
          <ScheduledPanel />
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(320px,400px)_minmax(0,1fr)]">
          <div
            className={cn(
              'min-h-0 overflow-y-auto border-line lg:border-r',
              selected && 'hidden lg:block',
            )}
          >
            <QueryState query={inbox} loading={<ListSkeleton />}>
              {() => (
                <>
                  {view === 'needs' && outdated.length > 0 && updates.data ? (
                    <ListSection title="Updates">
                      <ul>
                        <UpdateRow
                          latest={updates.data.latestSdkVersion}
                          behind={outdated.length}
                          href={PLUGIN_DOWNLOAD}
                        />
                      </ul>
                    </ListSection>
                  ) : null}
                  {sections.map((section) => (
                    <ListSection
                      key={section.title}
                      title={section.title}
                      count={section.entries.length || undefined}
                    >
                      {section.entries.length === 0 ? (
                        <p className="px-5 py-4 text-xs text-fg-3">{section.empty}</p>
                      ) : (
                        <ul aria-label={section.title}>
                          {section.entries.map((entry) =>
                            entry.type === 'proposal' ? (
                              <ProposalRow
                                key={entry.key}
                                item={entry.item}
                                active={entry.key === selected?.key}
                                onOpen={() => open(entry.key)}
                              />
                            ) : (
                              <MessageGroupRow
                                key={entry.key}
                                entry={entry}
                                active={entry.key === selected?.key}
                                onOpen={() => open(entry.key)}
                                onToggle={() => toggleGroup(entry.key)}
                                onReadAll={(keys) => mark.mutate({ keys, read: true })}
                              />
                            ),
                          )}
                        </ul>
                      )}
                    </ListSection>
                  ))}
                </>
              )}
            </QueryState>
          </div>
          <div className={cn('min-h-0 overflow-y-auto', !selected && 'hidden lg:block')}>
            {selected?.type === 'proposal' ? (
              <ApprovalDetail item={selected.item} onBack={() => open(null)} />
            ) : selected ? (
              <Message
                item={selected.item}
                onBack={() => open(null)}
                onToggleRead={() =>
                  mark.mutate({ keys: [selected.item.key], read: !selected.item.read })
                }
                onToggleArchive={() => archive(selected.item)}
              />
            ) : (
              <div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 p-6 text-center">
                <InboxIcon className="size-10 text-fg-4" strokeWidth={1.25} aria-hidden />
                <p className="text-[13px] text-fg-3">Pick something to open it</p>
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
      )}
      {approvals.isError ? (
        <div className="p-4">
          <EmptyState icon={InboxIcon} title="Approvals did not load">
            Messages still work. Refresh the page to try again.
          </EmptyState>
        </div>
      ) : null}
    </div>
  );
}

/** A message row; the newest alert of a game also says how many older ones sit under it. */
function MessageGroupRow({
  entry,
  active,
  onOpen,
  onToggle,
  onReadAll,
}: {
  entry: Extract<Entry, { type: 'message' }>;
  active: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onReadAll: (keys: string[]) => void;
}) {
  const row = <MessageRow item={entry.item} active={active} onOpen={onOpen} />;
  if (entry.nested) {
    return (
      <li className="ml-5 border-l-2 border-line">
        <ul>{row}</ul>
      </li>
    );
  }
  const group = entry.grouped;
  if (!group) return row;
  return (
    <>
      {row}
      <li className="flex items-center gap-3 pr-3 pb-2 pl-[52px] text-2xs text-fg-3">
        <button
          type="button"
          className="hover:text-fg"
          aria-expanded={group.expanded}
          onClick={onToggle}
        >
          {group.expanded ? 'Hide' : 'Show'} {group.count} earlier{' '}
          {group.count === 1 ? 'alert' : 'alerts'} for this game
          {group.unread > 0 ? ` (${group.unread} unread)` : ''}
        </button>
        {group.unread > 0 ? (
          <button type="button" className="hover:text-fg" onClick={() => onReadAll(group.keys)}>
            Mark these read
          </button>
        ) : null}
      </li>
    </>
  );
}

export default function InboxPage() {
  return (
    <Suspense>
      <InboxView />
    </Suspense>
  );
}
