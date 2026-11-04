'use client';

import {
  CONVERSATION_WINDOW,
  type AiSuggestionDto,
  type ConversationDetailDto,
  type ConversationSummaryDto,
} from '@luaflow/contracts';
import type { ThinkingEffort } from '@luaflow/contracts';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bookmark,
  CalendarRange,
  ChevronLeft,
  History,
  ListTodo,
  Loader2,
  Megaphone,
  MessageSquare,
  PartyPopper,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Rocket,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingDown,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { LearnMore } from '@/components/dash/hint';
import { AnswerDocs, AnswerText, SourceList } from '@/components/ai/answer';
import { DocChip } from '@/components/library/doc-card';
import {
  AnswerMemoryNote,
  AnswerPlaybookNote,
  AnswerSetupCards,
} from '@/components/ai/answer-extras';
import { AnswerFeedbackBar } from '@/components/ai/answer-feedback';
import { Checkpoint } from '@/components/ai/checkpoint';
import { ConversationScroller } from '@/components/ai/conversation';
import { combineStarter, starterReserve } from '@/lib/message-limit';
import { PromptInput } from '@/components/ai/prompt-input';
import { ContextUsage } from '@/components/ai/context';
import { Message } from '@/components/ai/message';
import { ModelPlanNotice } from '@/components/ai/model-plan-notice';
import { ModelSelector } from '@/components/ai/model-selector';
import { ThinkingSelector } from '@/components/ai/thinking-selector';
import { Suggestion, SuggestionCard, Suggestions } from '@/components/ai/suggestion';
import { FormError } from '@/components/app/form-error';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge, EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/misc';
import { DraftList } from '@/components/work/task-drafts';
import { useWorkLookups } from '@/components/work/task-parts';
import {
  ConversationMenu,
  ConversationMenuButton,
  ConversationRowShell,
} from '@/components/ops/conversation-menu';
import { runDurationMs, traceStep } from '@/components/ops/run-view';
import type { SpecialistToolkit } from '@/components/ops/specialist-toolkits';
import { OrchestratorStrip } from '@/components/ops/orchestrator-strip';
import { ThinkingTrace, type TraceStep } from '@/components/ai/thinking-trace';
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
  const [archived, setArchived] = useState(false);
  const list = useConversations(org.id, query, archived ? 'archived' : 'active');
  const items = list.data ?? [];
  const pinned = items.filter((item) => item.pinned);
  const recent = items.filter((item) => !item.pinned);

  return (
    <div
      className={cn(
        'grid grid-cols-1 overflow-hidden lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]',
        layout === 'page' ? 'h-full min-h-0' : 'min-h-[560px] rounded-lg bg-surface hairline',
      )}
    >
      <aside
        aria-label="Conversations"
        className={cn(
          'flex min-h-0 min-w-0 flex-col border-line lg:border-r',
          view !== undefined && 'hidden lg:flex',
        )}
      >
        <div className="space-y-2 border-b border-line px-3 py-2.5">
          <div className="flex items-center gap-2">
            <h2 className="flex-1 text-[13px] font-medium text-fg">Conversations</h2>
            <Button size="sm" variant="secondary" onClick={() => onSelect('new')}>
              <Plus aria-hidden />
              New
            </Button>
          </div>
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
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.isPending ? (
            <div className="space-y-1.5 p-1.5">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : items.length === 0 ? (
            <p className="px-3 py-4 text-xs text-fg-3">
              {query
                ? 'No conversation matches that search.'
                : archived
                  ? 'Nothing archived. Archive a conversation from its header to tidy this list.'
                  : 'Your conversations show up here.'}
            </p>
          ) : (
            <>
              {archived ? (
                <ConversationGroup
                  label="Archived"
                  items={items}
                  selectedId={selectedId}
                  onSelect={onSelect}
                  onSurface={layout !== 'page'}
                />
              ) : null}
              {!archived && pinned.length > 0 ? (
                <ConversationGroup
                  label="Pinned"
                  items={pinned}
                  selectedId={selectedId}
                  onSelect={onSelect}
                  onSurface={layout !== 'page'}
                />
              ) : null}
              {!archived ? (
                <ConversationGroup
                  label={pinned.length > 0 ? 'Recent' : null}
                  items={recent}
                  selectedId={selectedId}
                  onSelect={onSelect}
                  onSurface={layout !== 'page'}
                />
              ) : null}
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-1.5">
          <p className="text-2xs text-fg-3">Only you can see your conversations.</p>
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={archived}
            onClick={() => setArchived((value) => !value)}
          >
            {archived ? <ArrowLeft aria-hidden /> : <Archive aria-hidden />}
            {archived ? 'Back' : 'Archived'}
          </Button>
        </div>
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
  onSurface,
}: {
  label: string | null;
  items: ConversationSummaryDto[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  /** True when the list sits on a card (`bg-surface`) rather than the page background. */
  onSurface: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <div className="mb-2">
      {label ? <p className="px-5 pt-2.5 pb-1 text-2xs text-fg-3">{label}</p> : null}
      <ul>
        {items.map((item) => {
          const context = item.context.event ?? item.context.release ?? item.context.project;
          return (
            <li key={item.id}>
              <ConversationMenu conversation={item} onOpen={() => onSelect(item.id)}>
                <ConversationRowShell
                  menu={
                    <ConversationMenuButton conversation={item} onOpen={() => onSelect(item.id)} />
                  }
                >
                  <button
                    type="button"
                    onClick={() => onSelect(item.id)}
                    aria-current={item.id === selectedId ? 'true' : undefined}
                    className={cn(
                      'flex w-full gap-2.5 py-2.5 pr-9 pl-5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-px flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-3 hairline',
                        item.id === selectedId &&
                          cn(
                            'ring-2 ring-selected-ring ring-offset-2',
                            onSurface ? 'ring-offset-surface' : 'ring-offset-bg',
                          ),
                      )}
                    >
                      {item.answering ? (
                        <Loader2
                          aria-label="Answering"
                          className="size-3.5 animate-spin text-fg-2"
                        />
                      ) : (
                        <MessageSquare className="size-3.5 text-fg-2" aria-hidden />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-[13px] text-fg">
                          {displayTitle(item)}
                        </span>
                        <span className="shrink-0 text-2xs text-fg-3">
                          {timeAgo(item.lastMessageAt)}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-fg-3">
                        {context ? context.name : 'Studio'}
                      </span>
                    </span>
                  </button>
                </ConversationRowShell>
              </ConversationMenu>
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
  text: string;
  /** What is sent when it differs from the card, e.g. a suggestion's full question. */
  prompt?: string;
  context?: Partial<Context>;
  /** Why it is suggested, from the studio's records. */
  reason?: string;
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
  const hasGame = Boolean(project);
  for (const suggestion of (suggested.data ?? []).slice(0, 2)) {
    // A holiday prompt with no game is not about this studio.
    if (suggestion.kind === 'season' && !hasGame) continue;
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
      text: 'Which critical code review findings have no task yet?',
    });
  }
  const hasWork =
    hasGame || Boolean(nextEvent) || Boolean(nextRelease) || overdue > 0 || starters.length > 0;
  if (hasWork && nextEvent) {
    starters.push({
      icon: CalendarRange,
      text: 'Draft a prep plan for our next weekend event',
    });
  } else if (hasWork && !nextEvent && (hasGame || (center.data?.releases.length ?? 0) > 0)) {
    starters.push({ icon: CalendarRange, text: 'Plan a weekend event with its prep tasks' });
  }
  if (hasGame && !center.data?.releases.length) {
    starters.push({ icon: Rocket, text: 'Draft an update plan for our next update' });
  }
  if (starters.length === 0) {
    starters.push({
      icon: Sparkles,
      text: 'What should I connect before shipLua can read a game?',
    });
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
  const select = 'w-auto max-w-44 [&_.field-select]:h-7 [&_.field-select]:text-xs';
  // Only offer a release or event when there is one to pick, so a new studio sees one choice.
  const releases = lookups.releases.filter(
    (r) => r.status === 'PLANNED' || r.status === 'IN_PROGRESS' || r.id === value.releaseId,
  );
  const events = lookups.events.filter((e) => e.status === 'PLANNED' || e.id === value.eventId);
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
      {releases.length > 0 ? (
        <Select
          aria-label="Update"
          value={value.releaseId}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, releaseId: event.target.value })}
          className={select}
        >
          <option value="">No update</option>
          {releases.map((release) => (
            <option key={release.id} value={release.id}>
              {release.name}
            </option>
          ))}
        </Select>
      ) : null}
      {events.length > 0 ? (
        <Select
          aria-label="LiveOps event"
          value={value.eventId}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, eventId: event.target.value })}
          className={select}
        >
          <option value="">No event</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.name}
            </option>
          ))}
        </Select>
      ) : null}
    </div>
  );
}

/** The message box; kept under this name for the pages that already import it from here. */
export const Composer = PromptInput;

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
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffort | null>(null);
  const [picked, setContext] = useState<Context | null>(null);
  const [draft, setDraft] = useState('');
  /** A picked specialist is sent with the next message; Send stays explicit (no surprise spend). */
  const [specialist, setSpecialist] = useState<SpecialistToolkit | null>(null);
  // Starts with the experience picked in the sidebar, until the member changes it here.
  const context = picked ?? { ...NO_CONTEXT, projectId: active.project?.id ?? '' };
  const starters = useStarters();
  const allowed = can('agent.run.create');
  const selectedModel =
    models.data?.models.find((entry) => entry.id === model) ??
    models.data?.models.find((entry) => entry.isDefault) ??
    models.data?.models[0];
  const send = (text: string, extra?: Partial<Context>, docIds: string[] = []) => {
    const merged = { ...context, ...extra };
    const body = combineStarter(specialist?.starter, text);
    start.mutate(
      {
        text: body,
        ...(docIds.length ? { docIds } : {}),
        ...(merged.projectId ? { projectId: merged.projectId } : {}),
        ...(merged.releaseId ? { releaseId: merged.releaseId } : {}),
        ...(merged.eventId ? { eventId: merged.eventId } : {}),
        ...(model ? { model } : {}),
        ...(thinkingEffort && selectedModel?.supportsThinking ? { thinkingEffort } : {}),
      },
      {
        onSuccess: ({ conversation }) => {
          setDraft('');
          setSpecialist(null);
          onStarted(conversation.id);
        },
      },
    );
  };
  const lookups = useWorkLookups();
  const about =
    lookups.projects.find((project) => project.id === context.projectId)?.name ?? org.name;
  return (
    <div className="relative isolate flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex items-center gap-2 px-3 pt-3 lg:hidden">
        <Button variant="ghost" size="icon" aria-label="All conversations" onClick={onBack}>
          <ChevronLeft aria-hidden />
        </Button>
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-5 px-4 py-8 sm:px-6">
        <div className="space-y-2 text-center">
          <p className="text-xs text-fg-3">
            {org.name}
            {about !== org.name ? <span className="text-fg-4"> / </span> : null}
            {about !== org.name ? about : null}
          </p>
          <h2 className="text-2xl font-semibold tracking-[-0.03em] text-fg sm:text-[28px]">
            What are we shipping next?
          </h2>
          <p className="mx-auto max-w-lg text-sm text-fg-3">
            One Brain orchestrator with deterministic specialist toolkits. It reads as you, cites
            what it used, and drafts plans for approval — never changing the game alone.{' '}
            <LearnMore href="/docs/agents" />
          </p>
          {demo ? (
            <div className="pt-1">
              <DemoDataBadge label="Demo answers" />
            </div>
          ) : null}
        </div>
        {allowed ? (
          <div className="space-y-3">
            <PromptInput
              lit
              rows={3}
              value={draft}
              onValueChange={setDraft}
              onSend={(text, docIds) => send(text, undefined, docIds)}
              attach
              allowEmpty={Boolean(specialist)}
              sendLabel={specialist && !draft.trim() ? `Ask ${specialist.label}` : undefined}
              reserve={starterReserve(specialist?.starter)}
              chip={
                specialist ? (
                  <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-surface-2 py-0.5 pr-1 pl-2 text-xs text-fg hairline">
                    <span
                      className="min-w-0 truncate"
                      title="Topic: sent with your message so the answer focuses on it."
                    >
                      <span className="text-fg-3">Topic: </span>
                      {specialist.label}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${specialist.label}`}
                      onClick={() => setSpecialist(null)}
                      className="rounded-sm p-0.5 text-fg-3 hover:bg-surface-3 hover:text-fg"
                    >
                      <X aria-hidden className="size-3" />
                    </button>
                  </span>
                ) : null
              }
              busy={start.isPending}
              placeholder="Ask what to work on next…"
              autoFocus
              header={
                <ContextBar value={context} onChange={setContext} disabled={start.isPending} />
              }
              footer={
                <>
                  <ModelSelector
                    models={models.data?.models ?? []}
                    value={model}
                    onChange={setModel}
                    disabled={start.isPending}
                  />
                  {selectedModel?.supportsThinking ? (
                    <ThinkingSelector
                      value={thinkingEffort}
                      onChange={setThinkingEffort}
                      disabled={start.isPending}
                    />
                  ) : null}
                </>
              }
            />
            <ModelPlanNotice orgId={org.id} />
            <FormError message={errorText(start.error)} />
            <OrchestratorStrip
              selectedId={specialist?.id ?? null}
              onPickSpecialist={(toolkit) => {
                if (start.isPending) return;
                setSpecialist((current) => (current?.id === toolkit.id ? null : toolkit));
              }}
            />
            {starters.length > 0 ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {starters.map(({ icon, text, prompt, context: extra, reason }) => (
                  <SuggestionCard
                    key={text}
                    icon={icon}
                    title={text}
                    reason={reason}
                    disabled={start.isPending}
                    onClick={() => send(prompt ?? text, extra)}
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-center text-sm text-fg-3">
            Your role can read conversations but not start them.
          </p>
        )}
      </div>
    </div>
  );
}

export type MessageDto = ConversationDetailDto['messages'][number];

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
  const conversation = query.data;
  const count = conversation?.messages.length ?? 0;
  const stepCount = conversation?.messages.at(-1)?.run?.steps.length ?? 0;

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
              {message.attachments.length > 0 ? (
                <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                  {message.attachments.map((doc) => (
                    <DocChip key={doc.id} doc={doc} />
                  ))}
                </div>
              ) : null}
            </Message>
            {message.run?.status === 'FAILED' ? (
              <p className="mt-1.5 text-right text-xs text-danger">
                {message.run.errorMessage ?? 'This message got no answer.'} Send it again to retry.
              </p>
            ) : null}
          </div>
        ) : (
          <Message mark from="assistant" className={cn(message.compacted && 'opacity-60')}>
            {message.run && message.run.steps.length > 0 ? (
              <ThinkingTrace
                status="done"
                durationMs={runDurationMs(message.run.steps)}
                steps={message.run.steps
                  .map((step) => traceStep(step, false))
                  .filter((step): step is TraceStep => step !== null)}
                className="mb-2"
              />
            ) : null}
            <AnswerText
              text={message.text}
              sources={message.run?.sources ?? null}
              run={message.run}
            />
            <AnswerDocs docs={message.docs} />
            <AnswerSetupCards run={message.run} />
            <AnswerMemoryNote run={message.run} />
            <AnswerPlaybookNote run={message.run} />
            <SourceList sources={message.run?.sources ?? null} />
            {message.run?.status === 'SUCCEEDED' ? (
              <AnswerFeedbackBar
                conversationId={conversation.id}
                runId={message.run.id}
                feedback={message.run.feedback}
              />
            ) : null}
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
          <Checkpoint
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
            aria-label={conversation.archivedAt ? 'Unarchive' : 'Archive'}
            title={conversation.archivedAt ? 'Unarchive' : 'Archive'}
            onClick={() =>
              update.mutate({ id, body: { archived: conversation.archivedAt === null } })
            }
          >
            {conversation.archivedAt ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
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

      <ConversationScroller
        follow={`${count}:${stepCount}:${conversation.answering}`}
        className="px-3 py-5 sm:px-6"
      >
        <div className="mx-auto max-w-2xl space-y-6">
          {conversation.compactedCount > 0 ? (
            <p className="text-center text-2xs text-fg-3">
              shipLua no longer sees the {conversation.compactedCount} oldest{' '}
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
                restored checkpoint. shipLua no longer reads {rewound.length === 1 ? 'it' : 'them'}.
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
        </div>
      </ConversationScroller>

      <div className="space-y-2 border-t border-line px-3 py-3 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-2">
          <ModelPlanNotice orgId={org.id} />
          {can('agent.run.create') ? (
            <Composer
              attach
              onSend={(text, docIds) => send.mutate({ id, text, docIds })}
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
                  {(
                    models.data?.models.find((entry) => entry.id === conversation.model) ??
                    models.data?.models.find((entry) => entry.isDefault) ??
                    models.data?.models[0]
                  )?.supportsThinking ? (
                    <ThinkingSelector
                      value={conversation.thinkingEffort}
                      disabled={update.isPending}
                      onChange={(thinkingEffort) => update.mutate({ id, body: { thinkingEffort } })}
                    />
                  ) : null}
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
export function LiveSteps({ message }: { message: MessageDto }) {
  const recorded = message.run?.steps ?? [];
  const queued = message.run?.status === 'QUEUED';
  const waitedMs = useElapsed(Date.parse(message.createdAt), queued);
  const steps = recorded
    .map((step) => traceStep(step, true))
    .filter((step): step is TraceStep => step !== null);
  const current = steps.find((step) => step.status === 'running');
  const label = queued
    ? 'Queued — waiting for a worker'
    : current
      ? current.label
      : steps.length === 0
        ? 'Running — starting the next check'
        : 'Running — choosing the next check';
  const statusLabel = queued ? 'Queued' : current ? 'Running tools' : 'Running';
  return (
    <div className="rounded-lg bg-surface px-3.5 py-3 hairline">
      <p className="mb-2 flex flex-wrap items-center gap-x-2 text-2xs font-medium tracking-wide text-fg-3 uppercase">
        <span role="status">{statusLabel}</span>
        {message.run?.model ? (
          <span
            className="font-mono font-normal normal-case text-fg-4"
            title={message.run.routeReason ? `Auto: ${message.run.routeReason}` : undefined}
          >
            {message.run.model}
            {message.run.routeReason ? ' · auto' : ''}
          </span>
        ) : null}
      </p>
      <ThinkingTrace
        status="running"
        startedAt={Date.parse(message.createdAt)}
        label={label}
        steps={steps}
      />
      {queued && waitedMs >= SLOW_QUEUE_MS ? (
        <p role="status" className="mt-2.5 text-2xs text-warn">
          Taking longer than usual. The worker may be restarting after an update; the queue is
          checked every two minutes, and after 20 minutes this message is marked failed so you can
          send it again.
        </p>
      ) : null}
      <p className="mt-2.5 text-2xs text-fg-3">
        Acting with your role. Up to 12 reads, then an answer. No fake progress — status reflects
        the real queue and steps.
      </p>
    </div>
  );
}

/** A queued run older than this is unusual: a healthy worker claims one within seconds. */
const SLOW_QUEUE_MS = 90_000;

function useElapsed(since: number, on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [on]);
  return Number.isFinite(since) ? now - since : 0;
}

/** What shipLua keeps from the conversation, shown on request. Separate from the allowance. */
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
        {open ? 'Hide notes' : 'What shipLua remembers here'}
      </button>
      {open ? (
        <div className="mt-2 rounded-md bg-bg-subtle p-3 hairline">
          <p className="mb-1 text-fg-2">
            shipLua reads these notes with the last {CONVERSATION_WINDOW} messages instead of the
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
