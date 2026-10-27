'use client';

import {
  CONVERSATION_WINDOW,
  type AiSuggestionDto,
  type ConversationDetailDto,
  type ConversationSummaryDto,
} from '@luaflow/contracts';
import {
  ArrowUp,
  Bookmark,
  CalendarRange,
  Megaphone,
  PartyPopper,
  TrendingDown,
  ChevronLeft,
  History,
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
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AnswerText, SourceList } from '@/components/ai/answer';
import { ChainOfThought } from '@/components/ai/chain-of-thought';
import { ContextUsage } from '@/components/ai/context';
import { Message } from '@/components/ai/message';
import { ModelSelector } from '@/components/ai/model-selector';
import { Suggestion, Suggestions } from '@/components/ai/suggestion';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge, EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';
import { DraftList } from '@/components/work/task-drafts';
import { useWorkLookups } from '@/components/work/task-parts';
import { thoughtStep } from '@/components/ops/run-view';
import { useActiveProject } from '@/lib/active-project';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import {
  displayTitle,
  useAiModels,
  useCheckpointMutations,
  useConversation,
  useConversationMutations,
  useConversations,
  useDeleteConversationWithUndo,
} from '@/lib/conversations';
import { formText } from '@/lib/form';
import { timeAgo } from '@/lib/format';
import { useEvents } from '@/lib/liveops';
import { useAiSuggestions } from '@/lib/suggestions';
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
  layout = 'panel',
}: {
  /** A conversation id, "new", or nothing (the list on a phone, a new conversation on desktop). */
  view: string | undefined;
  onSelect: (view: string | undefined) => void;
  onOpenRun: (runId: string) => void;
  demo: boolean;
  /** "page" fills the screen as the AI workspace; "panel" sits inside another page. */
  layout?: 'panel' | 'page';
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
    <div
      className={cn(
        'grid grid-cols-1 overflow-hidden lg:grid-cols-[260px_minmax(0,1fr)]',
        layout === 'page' ? 'h-full min-h-0 bg-bg' : 'min-h-[560px] rounded-lg bg-surface hairline',
      )}
    >
      <aside
        aria-label="Conversations"
        className={cn(
          'flex min-h-0 min-w-0 flex-col border-line lg:border-r',
          layout === 'page' && 'bg-bg-subtle',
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
        className={cn('flex min-h-0 min-w-0 flex-col', view === undefined && 'hidden lg:flex')}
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
export interface Starter {
  icon: LucideIcon;
  /** The chip's text. */
  text: string;
  /** What is sent when it differs from the chip, e.g. a suggestion's full question. */
  prompt?: string;
  /** Why it is suggested, shown on hover. */
  reason?: string;
  context?: Partial<Context>;
}

const SUGGESTION_ICON: Record<AiSuggestionDto['kind'], LucideIcon> = {
  season: PartyPopper,
  release_signal: TrendingDown,
  ads: Megaphone,
  stability: ShieldAlert,
};

export function useStarters(): Starter[] {
  const { org, can } = useOrg();
  const center = useCommandCenter(org.id);
  const events = useEvents(org.id);
  const { project } = useActiveProject(org.id);
  const suggested = useAiSuggestions(org.id, project?.id, can('analytics.read'));
  const starters: Starter[] = [];
  // Checks over the studio's own data come first: they are about this game, this week.
  for (const suggestion of (suggested.data ?? []).slice(0, 2)) {
    starters.push({
      icon: SUGGESTION_ICON[suggestion.kind],
      text: suggestion.title,
      prompt: suggestion.prompt,
      reason: suggestion.reason,
      context: {
        ...(suggestion.projectId ? { projectId: suggestion.projectId } : {}),
        ...(suggestion.releaseId ? { releaseId: suggestion.releaseId } : {}),
        ...(suggestion.eventId ? { eventId: suggestion.eventId } : {}),
      },
    });
  }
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

export function Composer({
  onSend,
  busy,
  disabled,
  placeholder,
  autoFocus,
  footer,
  id = 'conversation-message',
  rows = 2,
  className,
}: {
  onSend: (text: string) => void;
  busy: boolean;
  disabled?: boolean;
  placeholder: string;
  autoFocus?: boolean;
  /** Controls shown left of Send, such as the model picker. */
  footer?: ReactNode;
  id?: string;
  rows?: number;
  className?: string;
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
      className={cn(
        'rounded-xl bg-bg-subtle hairline transition-shadow focus-within:shadow-[inset_0_0_0_1px_rgb(47_91_255/0.7),0_0_0_3px_rgb(47_91_255/0.12)]',
        className,
      )}
    >
      <label htmlFor={id} className="sr-only">
        Message
      </label>
      <textarea
        id={id}
        value={text}
        maxLength={2000}
        rows={rows}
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
      <div className="flex items-center gap-1 px-2 pt-1 pb-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">{footer}</div>
        <Button
          type="submit"
          size="sm"
          variant="brand"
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
  const active = useActiveProject(org.id);
  const models = useAiModels(org.id);
  const [model, setModel] = useState<string | null>(null);
  const [picked, setContext] = useState<Context | null>(null);
  // Starts with the experience picked in the sidebar, until the member changes it here.
  const context = picked ?? { ...NO_CONTEXT, projectId: active.project?.id ?? '' };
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
        ...(model ? { model } : {}),
      },
      { onSuccess: ({ conversation }) => onStarted(conversation.id) },
    );
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-end gap-4 overflow-y-auto p-4 sm:p-6">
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
          ShipLua reads your tasks, releases, events and findings as you, cites what it read, and
          can draft plans for you to accept. It never changes anything by itself.
        </p>
      </div>
      <div className="mx-auto w-full max-w-2xl space-y-3">
        {allowed ? (
          <>
            <Suggestions>
              {starters.map(({ icon, text, prompt, reason, context: extra }) => (
                <Suggestion
                  key={text}
                  icon={icon}
                  title={reason}
                  disabled={start.isPending}
                  onClick={() => send(prompt ?? text, extra)}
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
              footer={
                <ModelSelector
                  models={models.data?.models ?? []}
                  value={model}
                  onChange={setModel}
                  disabled={start.isPending}
                />
              }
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

type MessageDto = ConversationDetailDto['messages'][number];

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
  const models = useAiModels(org.id);
  const { send, update } = useConversationMutations(org.id, csrfToken);
  const checkpoints = useCheckpointMutations(org.id, csrfToken, id);
  const remove = useDeleteConversationWithUndo(org.id, csrfToken);
  const [renaming, setRenaming] = useState(false);
  const [showRewound, setShowRewound] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const conversation = query.data;
  const count = conversation?.messages.length ?? 0;
  const stepCount = conversation?.messages.at(-1)?.run?.steps.length ?? 0;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [count, conversation?.answering, stepCount]);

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
  const live = conversation.messages.filter((message) => !message.rewound);
  const rewound = conversation.messages.filter((message) => message.rewound);
  const newest = live.at(-1);
  const marked = new Map(conversation.checkpoints.map((c) => [c.messageId, c]));
  const canMark =
    !conversation.answering &&
    newest?.role === 'ASSISTANT' &&
    !marked.has(newest.id) &&
    can('agent.run.create');
  const pending = conversation.answering
    ? [...live].reverse().find((message) => message.role === 'USER')
    : undefined;
  const followUps =
    !conversation.answering && newest?.role === 'ASSISTANT'
      ? (newest.run?.nextProposals ?? []).slice(0, 3)
      : [];

  const renderMessage = (message: MessageDto) => {
    const checkpoint = marked.get(message.id);
    return (
      <div key={message.id} className="space-y-3">
        {message.role === 'USER' ? (
          <div className={cn(message.compacted && 'opacity-60')}>
            <Message from="user">
              <p className="whitespace-pre-wrap">{message.text}</p>
            </Message>
            {message.run?.status === 'FAILED' ? (
              <p className="mt-1.5 text-right text-xs text-danger">
                {message.run.errorMessage ?? 'This message got no answer.'} Send it again to retry.
              </p>
            ) : null}
          </div>
        ) : (
          <Message from="assistant" className={cn(message.compacted && 'opacity-60')}>
            {message.run && message.run.steps.length > 0 ? (
              <ChainOfThought
                title={`How this answer was made: ${message.run.toolCalls === 1 ? '1 read' : `${message.run.toolCalls} reads`}`}
                steps={message.run.steps.map(thoughtStep)}
                className="mb-2 text-xs"
              />
            ) : null}
            <AnswerText text={message.text} sources={message.run?.sources ?? null} />
            <SourceList sources={message.run?.sources ?? null} />
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-fg-3">
              {message.run?.isMock ? <DemoDataBadge label="Demo answer" /> : null}
              {message.run?.confidence ? (
                <span>Confidence: {message.run.confidence.toLowerCase()}</span>
              ) : null}
              {message.run?.model && !message.run.isMock ? (
                <span className="font-mono">{message.run.model}</span>
              ) : null}
              {message.run ? (
                <button
                  type="button"
                  className="underline-offset-2 hover:text-fg-2 hover:underline"
                  onClick={() => onOpenRun(message.run!.id)}
                >
                  Open the run
                </button>
              ) : null}
              <span>{timeAgo(message.createdAt)}</span>
              {canMark && message.id === newest?.id ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 underline-offset-2 hover:text-fg-2 hover:underline"
                  disabled={checkpoints.mark.isPending}
                  onClick={() => checkpoints.mark.mutate({ messageId: message.id })}
                >
                  <Bookmark aria-hidden className="size-3" />
                  Mark checkpoint
                </button>
              ) : null}
            </p>
            {message.drafts.length > 0 ? (
              <div className="mt-3">
                <DraftList items={message.drafts} onChanged={() => void query.refetch()} />
              </div>
            ) : null}
          </Message>
        )}
        {checkpoint ? (
          <CheckpointRow
            label={checkpoint.label}
            later={
              conversation.messages.filter((m) => !m.rewound && m.createdAt > message.createdAt)
                .length
            }
            confirming={restoring === checkpoint.id}
            busy={checkpoints.restore.isPending || conversation.answering}
            onRestore={() => setRestoring(checkpoint.id)}
            onCancel={() => setRestoring(null)}
            onConfirm={() =>
              checkpoints.restore.mutate(checkpoint.id, { onSettled: () => setRestoring(null) })
            }
            onRemove={() => checkpoints.remove.mutate(checkpoint.id)}
          />
        ) : null}
      </div>
    );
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
              ShipLua no longer sees the {conversation.compactedCount} oldest{' '}
              {conversation.compactedCount === 1 ? 'message' : 'messages'} word for word. Its notes
              cover them.
            </p>
          ) : null}
          {live.map(renderMessage)}
          {pending ? <LiveSteps message={pending} /> : null}
          {followUps.length > 0 && can('agent.run.create') ? (
            <Suggestions>
              {followUps.map((text) => (
                <Suggestion
                  key={text}
                  disabled={send.isPending}
                  onClick={() => send.mutate({ id, text })}
                >
                  {text}
                </Suggestion>
              ))}
            </Suggestions>
          ) : null}
          {rewound.length > 0 ? (
            <div className="rounded-md border border-dashed border-line-strong p-3">
              <button
                type="button"
                aria-expanded={showRewound}
                onClick={() => setShowRewound((value) => !value)}
                className="flex w-full items-center gap-2 text-left text-xs text-fg-3 hover:text-fg-2"
              >
                <History aria-hidden className="size-3.5" />
                {rewound.length} {rewound.length === 1 ? 'message' : 'messages'} set aside by a
                restored checkpoint. ShipLua no longer reads {rewound.length === 1 ? 'it' : 'them'}.
              </button>
              {showRewound ? (
                <div className="mt-3 space-y-4 opacity-60">
                  {rewound.map((message) => (
                    <Message key={message.id} from={message.role === 'USER' ? 'user' : 'assistant'}>
                      <p className="text-sm whitespace-pre-wrap">{message.text}</p>
                    </Message>
                  ))}
                </div>
              ) : null}
            </div>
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
              footer={
                <>
                  <ModelSelector
                    models={models.data?.models ?? []}
                    value={conversation.model}
                    disabled={update.isPending}
                    onChange={(model) => update.mutate({ id, body: { model } })}
                  />
                  <ContextUsage usage={conversation.usage} demo={demo} />
                </>
              }
            />
          ) : null}
          <FormError
            message={errorText(
              send.error ?? update.error ?? checkpoints.mark.error ?? checkpoints.restore.error,
            )}
          />
          <NotesLine conversation={conversation} />
        </div>
      </div>
    </>
  );
}

/** What the run is doing right now, from its recorded steps. Summaries, never hidden reasoning. */
function LiveSteps({ message }: { message: MessageDto }) {
  const steps = (message.run?.steps ?? []).map(thoughtStep);
  const queued = message.run?.status === 'QUEUED';
  const label = queued
    ? 'Waiting for a worker'
    : steps.length === 0
      ? 'Reading your studio'
      : `Working: ${steps.at(-1)!.label}`;
  return (
    <div className="rounded-lg bg-surface px-3.5 py-3 hairline">
      <p className="flex items-center gap-2 text-sm text-fg-2">
        <Loader2 aria-hidden className="size-3.5 animate-spin text-fg-3" />
        {label}
      </p>
      {steps.length > 0 ? (
        <ChainOfThought
          title={`${steps.length} ${steps.length === 1 ? 'step' : 'steps'} so far`}
          steps={steps.map((step, index) =>
            index === steps.length - 1 ? { ...step, status: 'active' } : step,
          )}
          defaultOpen
          className="mt-2 text-xs"
        />
      ) : null}
    </div>
  );
}

/**
 * A conversation checkpoint: a mark in this chat only. Restoring hides later messages from
 * ShipLua and puts its notes back to that point. It never touches tasks, drafts or code.
 */
function CheckpointRow({
  label,
  later,
  confirming,
  busy,
  onRestore,
  onCancel,
  onConfirm,
  onRemove,
}: {
  label: string;
  later: number;
  confirming: boolean;
  busy: boolean;
  onRestore: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-2xs text-fg-3">
      <span aria-hidden className="h-px min-w-6 flex-1 bg-line" />
      <span className="inline-flex items-center gap-1 text-fg-2">
        <Bookmark aria-hidden className="size-3" />
        {label}
      </span>
      {confirming ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>
            Set aside {later} later {later === 1 ? 'message' : 'messages'}? Tasks and plans stay as
            they are.
          </span>
          <Button size="sm" variant="secondary" disabled={busy} onClick={onConfirm}>
            Restore
          </Button>
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </span>
      ) : (
        <>
          {later > 0 ? (
            <button
              type="button"
              className="hover:text-fg-2 hover:underline"
              disabled={busy}
              onClick={onRestore}
            >
              Restore to here
            </button>
          ) : null}
          <button type="button" className="hover:text-fg-2 hover:underline" onClick={onRemove}>
            Remove
          </button>
        </>
      )}
      <span aria-hidden className="h-px min-w-6 flex-1 bg-line" />
    </div>
  );
}

/** What ShipLua keeps from the conversation, shown on request. Separate from the allowance. */
function NotesLine({ conversation }: { conversation: ConversationDetailDto }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-2xs text-fg-3">
      <button
        type="button"
        className="underline-offset-2 hover:text-fg-2 hover:underline"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? 'Hide notes' : 'What ShipLua remembers here'}
      </button>
      {open ? (
        <div className="mt-2 rounded-md bg-bg-subtle p-3 hairline">
          <p className="mb-1 text-fg-2">
            ShipLua reads these notes with the last {CONVERSATION_WINDOW} messages instead of the
            whole history, which keeps long conversations inside the model&apos;s context window.
          </p>
          <p className="whitespace-pre-wrap text-fg">
            {conversation.notes ?? 'No notes yet. They appear after the first answer.'}
          </p>
        </div>
      ) : null}
    </div>
  );
}
