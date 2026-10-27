'use client';

import {
  CONVERSATION_WINDOW,
  type ConversationDetailDto,
  type ConversationSummaryDto,
} from '@luaflow/contracts';
import {
  ArrowUp,
  CalendarRange,
  ChevronLeft,
  ListTodo,
  Loader2,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Rocket,
  Search,
  ShieldAlert,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Message } from '@/components/ai/message';
import { Suggestion, Suggestions } from '@/components/ai/suggestion';
import { UsageRing } from '@/components/ai/usage-ring';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge, EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';
import { DraftList } from '@/components/work/task-drafts';
import { useWorkLookups } from '@/components/work/task-parts';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  displayTitle,
  formatTokens,
  useConversation,
  useConversationMutations,
  useConversations,
  useDeleteConversationWithUndo,
} from '@/lib/conversations';
import { formText } from '@/lib/form';
import { timeAgo } from '@/lib/format';
import { useEvents } from '@/lib/liveops';
import { useCommandCenter } from '@/lib/work';

interface Context {
  projectId: string;
  releaseId: string;
  eventId: string;
}
const NO_CONTEXT: Context = { projectId: '', releaseId: '', eventId: '' };

const errorText = (error: unknown) =>
  error instanceof ApiError ? error.body.message : error ? 'That did not work. Try again.' : null;

/**
 * Conversations with the studio assistant. Each answer is a run that reads the studio as the
 * member, so it never sees more than they could; plans it proposes wait in the approvals list.
 */
export function Conversations({
  view,
  onSelect,
  onOpenRun,
  demo,
}: {
  /** A conversation id, "new", or nothing (the list on a phone, a new conversation on desktop). */
  view: string | undefined;
  onSelect: (view: string | undefined) => void;
  onOpenRun: (runId: string) => void;
  demo: boolean;
}) {
  const selectedId = view && view !== 'new' ? view : undefined;
  const { org } = useOrg();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const list = useConversations(org.id, query);
  const items = list.data ?? [];
  const pinned = items.filter((item) => item.pinned);
  const recent = items.filter((item) => !item.pinned);

  return (
    <div className="grid min-h-[560px] grid-cols-1 overflow-hidden rounded-lg bg-surface hairline lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside
        aria-label="Conversations"
        className={cn(
          'flex min-w-0 flex-col border-line lg:border-r',
          view !== undefined && 'hidden lg:flex',
        )}
      >
        <div className="space-y-2 border-b border-line p-3">
          <Button className="w-full justify-start" onClick={() => onSelect('new')}>
            <Plus aria-hidden />
            New conversation
          </Button>
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-3"
            />
            <Input
              aria-label="Search conversations"
              placeholder="Search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {list.isPending ? (
            <div className="space-y-1.5 p-1.5">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : items.length === 0 ? (
            <p className="px-3 py-4 text-xs text-fg-3">
              {query ? 'No conversation matches that search.' : 'Your conversations show up here.'}
            </p>
          ) : (
            <>
              {pinned.length > 0 ? (
                <ConversationGroup
                  label="Pinned"
                  items={pinned}
                  selectedId={selectedId}
                  onSelect={onSelect}
                />
              ) : null}
              <ConversationGroup
                label={pinned.length > 0 ? 'Recent' : null}
                items={recent}
                selectedId={selectedId}
                onSelect={onSelect}
              />
            </>
          )}
        </div>
        <p className="border-t border-line px-3 py-2 text-2xs text-fg-3">
          Only you can see your conversations.
        </p>
      </aside>
      <section
        aria-label="Conversation"
        className={cn('flex min-w-0 flex-col', view === undefined && 'hidden lg:flex')}
      >
        {selectedId ? (
          <Thread
            key={selectedId}
            id={selectedId}
            onBack={() => onSelect(undefined)}
            onOpenRun={onOpenRun}
            onDeleted={() => onSelect(undefined)}
            demo={demo}
          />
        ) : (
          <NewConversation
            onStarted={(id) => onSelect(id)}
            onBack={() => onSelect(undefined)}
            demo={demo}
          />
        )}
      </section>
    </div>
  );
}

function ConversationGroup({
  label,
  items,
  selectedId,
  onSelect,
}: {
  label: string | null;
  items: ConversationSummaryDto[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="mb-2">
      {label ? <p className="px-2.5 pt-1.5 pb-1 text-2xs text-fg-3">{label}</p> : null}
      <ul>
        {items.map((item) => {
          const context = item.context.event ?? item.context.release ?? item.context.project;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={item.id === selectedId ? 'true' : undefined}
                className={cn(
                  'w-full rounded-md px-2.5 py-2 text-left hover:bg-surface-2',
                  item.id === selectedId && 'bg-surface-3',
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm text-fg">
                    {displayTitle(item)}
                  </span>
                  {item.answering ? (
                    <Loader2
                      aria-label="Answering"
                      className="size-3 shrink-0 animate-spin text-fg-3"
                    />
                  ) : null}
                </span>
                <span className="mt-0.5 block truncate text-2xs text-fg-3">
                  {context ? `${context.name}, ` : ''}
                  {timeAgo(item.lastMessageAt)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Starters drawn from what is actually in the studio right now. */
function useStarters(): { icon: LucideIcon; text: string; context?: Partial<Context> }[] {
  const { org } = useOrg();
  const center = useCommandCenter(org.id);
  const events = useEvents(org.id);
  const starters: { icon: LucideIcon; text: string; context?: Partial<Context> }[] = [];
  const nextEvent = (events.data ?? []).find(
    (event) => event.phase === 'upcoming' || event.phase === 'live',
  );
  if (nextEvent) {
    starters.push({
      icon: CalendarRange,
      text: `What is left before ${nextEvent.name}?`,
      context: { eventId: nextEvent.id },
    });
  }
  const nextRelease = center.data?.releases[0];
  if (nextRelease) {
    starters.push({
      icon: Rocket,
      text: `Can ${nextRelease.name} ship on time?`,
      context: { releaseId: nextRelease.id },
    });
  }
  const overdue = center.data?.counts.overdue ?? 0;
  if (overdue > 0) {
    starters.push({
      icon: ListTodo,
      text: `Which of the ${overdue} overdue ${overdue === 1 ? 'task' : 'tasks'} should we do first?`,
    });
  }
  if (center.data?.attention.some((item) => item.kind === 'critical_finding')) {
    starters.push({
      icon: ShieldAlert,
      text: 'Which critical Guardian findings have no task yet?',
    });
  }
  starters.push({
    icon: CalendarRange,
    text: nextEvent
      ? 'Draft a prep plan for our next weekend event'
      : 'Plan a weekend event with its prep tasks',
  });
  if (!center.data?.releases.length) {
    starters.push({ icon: Rocket, text: 'Draft a release plan for our next update' });
  }
  return starters.slice(0, 4);
}

function ContextBar({
  value,
  onChange,
  disabled,
}: {
  value: Context;
  onChange: (next: Context) => void;
  disabled?: boolean;
}) {
  const lookups = useWorkLookups();
  const select = 'w-auto max-w-44 [&>select]:h-7 [&>select]:text-xs';
  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      aria-label="What this conversation is about"
    >
      <Select
        aria-label="Experience"
        value={value.projectId}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, projectId: event.target.value })}
        className={select}
      >
        <option value="">Whole studio</option>
        {lookups.projects.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Release"
        value={value.releaseId}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, releaseId: event.target.value })}
        className={select}
      >
        <option value="">No release</option>
        {lookups.releases
          .filter(
            (r) => r.status === 'PLANNED' || r.status === 'IN_PROGRESS' || r.id === value.releaseId,
          )
          .map((release) => (
            <option key={release.id} value={release.id}>
              {release.name}
            </option>
          ))}
      </Select>
      <Select
        aria-label="LiveOps event"
        value={value.eventId}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, eventId: event.target.value })}
        className={select}
      >
        <option value="">No event</option>
        {lookups.events
          .filter((e) => e.status === 'PLANNED' || e.id === value.eventId)
          .map((event) => (
            <option key={event.id} value={event.id}>
              {event.name}
            </option>
          ))}
      </Select>
    </div>
  );
}

function Composer({
  onSend,
  busy,
  disabled,
  placeholder,
  autoFocus,
}: {
  onSend: (text: string) => void;
  busy: boolean;
  disabled?: boolean;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState('');
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if (value.length < 2 || disabled) return;
    onSend(value);
    setText('');
  }
  return (
    <form
      onSubmit={onSubmit}
      className="rounded-xl bg-bg-subtle hairline transition-shadow focus-within:shadow-[0_0_0_1px_var(--color-accent)]"
    >
      <label htmlFor="conversation-message" className="sr-only">
        Message
      </label>
      <textarea
        id="conversation-message"
        value={text}
        maxLength={2000}
        rows={2}
        autoFocus={autoFocus}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        placeholder={placeholder}
        className="block w-full resize-none bg-transparent px-3.5 pt-3 text-sm text-fg placeholder:text-fg-3 focus:outline-none"
      />
      <div className="flex items-center justify-end px-2 pt-1 pb-2">
        <Button
          type="submit"
          size="sm"
          aria-label="Send"
          disabled={busy || disabled || text.trim().length < 2}
        >
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ArrowUp aria-hidden />}
          Send
        </Button>
      </div>
    </form>
  );
}

function NewConversation({
  onStarted,
  onBack,
  demo,
}: {
  onStarted: (id: string) => void;
  onBack: () => void;
  demo: boolean;
}) {
  const { org, csrfToken, can } = useOrg();
  const { start } = useConversationMutations(org.id, csrfToken);
  const [context, setContext] = useState<Context>(NO_CONTEXT);
  const starters = useStarters();
  const allowed = can('agent.run.create');
  const send = (text: string, extra?: Partial<Context>) => {
    const merged = { ...context, ...extra };
    start.mutate(
      {
        text,
        ...(merged.projectId ? { projectId: merged.projectId } : {}),
        ...(merged.releaseId ? { releaseId: merged.releaseId } : {}),
        ...(merged.eventId ? { eventId: merged.eventId } : {}),
      },
      { onSuccess: ({ conversation }) => onStarted(conversation.id) },
    );
  };
  return (
    <div className="flex flex-1 flex-col justify-end gap-4 p-4 sm:p-6">
      <div className="mx-auto w-full max-w-2xl space-y-1">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="All conversations"
            className="-ml-2 lg:hidden"
            onClick={onBack}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <h2 className="text-base font-semibold tracking-tight text-fg">Ask your studio</h2>
          {demo ? <DemoDataBadge label="Demo answers" /> : null}
        </div>
        <p className="text-sm text-fg-3">
          The assistant reads your tasks, releases, events and findings as you, and can draft plans
          for you to accept. It never changes anything by itself.
        </p>
      </div>
      <div className="mx-auto w-full max-w-2xl space-y-3">
        {allowed ? (
          <>
            <Suggestions>
              {starters.map(({ icon, text, context: extra }) => (
                <Suggestion
                  key={text}
                  icon={icon}
                  disabled={start.isPending}
                  onClick={() => send(text, extra)}
                >
                  {text}
                </Suggestion>
              ))}
            </Suggestions>
            <ContextBar value={context} onChange={setContext} disabled={start.isPending} />
            <Composer
              onSend={(text) => send(text)}
              busy={start.isPending}
              placeholder="Ask about your studio, or ask for a plan…"
              autoFocus
            />
            <FormError message={errorText(start.error)} />
          </>
        ) : (
          <p className="text-sm text-fg-3">Your role can read conversations but not start them.</p>
        )}
      </div>
    </div>
  );
}

function Thread({
  id,
  onBack,
  onOpenRun,
  onDeleted,
  demo,
}: {
  id: string;
  onBack: () => void;
  onOpenRun: (runId: string) => void;
  onDeleted: () => void;
  demo: boolean;
}) {
  const { org, csrfToken, can } = useOrg();
  const query = useConversation(org.id, id);
  const { send, update } = useConversationMutations(org.id, csrfToken);
  const remove = useDeleteConversationWithUndo(org.id, csrfToken);
  const [renaming, setRenaming] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const conversation = query.data;
  const count = conversation?.messages.length ?? 0;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [count, conversation?.answering]);

  if (query.isPending) {
    return (
      <div className="space-y-3 p-6">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (!conversation) {
    return (
      <div className="p-6">
        <EmptyState icon={MessageSquare} title="This conversation is gone">
          It was deleted, or it belongs to someone else.
        </EmptyState>
      </div>
    );
  }
  const title = displayTitle(conversation, conversation.messages[0]?.text);
  const context: Context = {
    projectId: conversation.context.project?.id ?? '',
    releaseId: conversation.context.release?.id ?? '',
    eventId: conversation.context.event?.id ?? '',
  };

  return (
    <>
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5 sm:px-4">
        <Button
          variant="ghost"
          size="icon"
          aria-label="All conversations"
          className="lg:hidden"
          onClick={onBack}
        >
          <ChevronLeft aria-hidden />
        </Button>
        {renaming ? (
          <form
            className="min-w-0 flex-1"
            onSubmit={(event) => {
              event.preventDefault();
              const value = formText(new FormData(event.currentTarget), 'title').trim();
              if (value && value !== conversation.title) {
                update.mutate({ id, body: { title: value } });
              }
              setRenaming(false);
            }}
          >
            <Input
              name="title"
              aria-label="Conversation title"
              defaultValue={title}
              maxLength={80}
              autoFocus
              onBlur={(event) => event.currentTarget.form?.requestSubmit()}
              className="h-8"
            />
          </form>
        ) : (
          <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-fg">{title}</h2>
        )}
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon" aria-label="Rename" onClick={() => setRenaming(true)}>
            <Pencil aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={conversation.pinned ? 'Unpin' : 'Pin'}
            onClick={() => update.mutate({ id, body: { pinned: !conversation.pinned } })}
          >
            {conversation.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete conversation"
            onClick={() => {
              remove({ id, title });
              onDeleted();
            }}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
        <div className="basis-full">
          <ContextBar
            value={context}
            disabled={update.isPending}
            onChange={(next) =>
              update.mutate({
                id,
                body: {
                  projectId: next.projectId || null,
                  releaseId: next.releaseId || null,
                  eventId: next.eventId || null,
                },
              })
            }
          />
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-6" aria-live="polite">
        <div className="mx-auto max-w-2xl space-y-5">
          {conversation.compactedCount > 0 ? (
            <p className="text-center text-2xs text-fg-3">
              The assistant no longer sees the {conversation.compactedCount} oldest{' '}
              {conversation.compactedCount === 1 ? 'message' : 'messages'} word for word. Its notes
              below cover them.
            </p>
          ) : null}
          {conversation.messages.map((message) =>
            message.role === 'USER' ? (
              <div key={message.id} className={cn(message.compacted && 'opacity-60')}>
                <Message from="user">
                  <p className="whitespace-pre-wrap">{message.text}</p>
                </Message>
                {message.run?.status === 'FAILED' ? (
                  <p className="mt-1.5 text-right text-xs text-danger">
                    {message.run.errorMessage ?? 'This message got no answer.'} Send it again to
                    retry.
                  </p>
                ) : null}
              </div>
            ) : (
              <Message
                key={message.id}
                from="assistant"
                className={cn(message.compacted && 'opacity-60')}
              >
                <p className="text-sm leading-6 whitespace-pre-wrap text-fg">{message.text}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-3">
                  {message.run?.isMock ? <DemoDataBadge label="Demo answer" /> : null}
                  {message.run?.confidence ? (
                    <span>Confidence: {message.run.confidence.toLowerCase()}</span>
                  ) : null}
                  {message.run ? (
                    <button
                      type="button"
                      className="underline-offset-2 hover:text-fg-2 hover:underline"
                      onClick={() => onOpenRun(message.run!.id)}
                    >
                      {message.run.toolCalls === 0
                        ? 'See the run'
                        : `See what it read (${message.run.toolCalls})`}
                    </button>
                  ) : null}
                  <span>{timeAgo(message.createdAt)}</span>
                </p>
                {message.run && message.run.nextProposals.length > 0 ? (
                  <div className="mt-2 text-xs text-fg-2">
                    <p className="text-fg-3">It would also suggest:</p>
                    <ul className="mt-0.5 list-disc pl-4">
                      {message.run.nextProposals.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {message.drafts.length > 0 ? (
                  <div className="mt-3">
                    <DraftList items={message.drafts} onChanged={() => void query.refetch()} />
                  </div>
                ) : null}
              </Message>
            ),
          )}
          {conversation.answering ? (
            <p className="flex items-center gap-2 text-sm text-fg-3">
              <Loader2 aria-hidden className="size-3.5 animate-spin" />
              Reading your studio…
            </p>
          ) : null}
          <div ref={bottom} />
        </div>
      </div>

      <div className="space-y-2 border-t border-line px-3 py-3 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-2">
          {can('agent.run.create') ? (
            <Composer
              onSend={(text) => send.mutate({ id, text })}
              busy={send.isPending}
              disabled={conversation.answering}
              placeholder={conversation.answering ? 'Waiting for the answer…' : 'Reply…'}
            />
          ) : null}
          <FormError message={errorText(send.error ?? update.error)} />
          <UsageLine conversation={conversation} demo={demo} />
        </div>
      </div>
    </>
  );
}

/**
 * Two different limits, shown apart: how full the model's context window was on the last answer
 * (per conversation), and the studio's daily run allowance (shared by every member and agent).
 */
function UsageLine({ conversation, demo }: { conversation: ConversationDetailDto; demo: boolean }) {
  const [open, setOpen] = useState(false);
  const usage = conversation.usage;
  const last = usage.lastPromptTokens;
  const share = last !== null && usage.contextWindow ? last / usage.contextWindow : null;
  return (
    <div className="text-2xs text-fg-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-mono">
          {usage.isMock || demo ? 'Demo model' : (usage.model ?? 'Model not used yet')}
        </span>
        {usage.inputTokens + usage.outputTokens > 0 ? (
          <span className="tabular-nums" title="Reported by the AI provider for this conversation">
            {formatTokens(usage.inputTokens)} in, {formatTokens(usage.outputTokens)} out
          </span>
        ) : null}
        {last !== null ? (
          <span
            className="tabular-nums"
            title={
              usage.contextWindow
                ? `Largest prompt of the last answer, against the model's documented ${formatTokens(usage.contextWindow)} token context window`
                : 'Largest prompt of the last answer'
            }
          >
            Last answer used {formatTokens(last)} tokens of context
            {share !== null
              ? ` (${share < 0.01 ? 'under 1' : Math.round(share * 100)}% of the window)`
              : ''}
          </span>
        ) : null}
        <UsageRing
          used={usage.runsToday}
          limit={usage.runsPerDay}
          unit="AI runs"
          period="today, whole studio"
        />
        <button
          type="button"
          className="underline-offset-2 hover:text-fg-2 hover:underline"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Hide notes' : 'Assistant notes'}
        </button>
      </div>
      {open ? (
        <div className="mt-2 rounded-md bg-bg-subtle p-3 hairline">
          <p className="mb-1 text-fg-2">
            What the assistant keeps from this conversation. It reads these with the last{' '}
            {CONVERSATION_WINDOW} messages instead of the whole history, which keeps long
            conversations inside the model&apos;s context window. This is separate from the daily
            allowance.
          </p>
          <p className="whitespace-pre-wrap text-fg">
            {conversation.notes ?? 'No notes yet. They appear after the first answer.'}
          </p>
        </div>
      ) : null}
    </div>
  );
}
