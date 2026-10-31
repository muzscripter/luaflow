'use client';

import type {
  PlaybookAnswerValueDto,
  PlaybookCheckDto,
  PlaybookSuggestionDto,
} from '@luaflow/contracts';
import {
  GAME_TRAITS,
  PLAYBOOK_CHECKLIST,
  PLAYBOOK_TOPICS,
  playbookEntry,
  type PlaybookCheckItem,
} from '@luaflow/playbook';
import { Bot, ChevronDown, ScanSearch, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AskAiButton } from '@/components/ai/ask-button';
import { GameMemoryPanel } from '@/components/playbook/game-memory';
import { PityCalculator } from '@/components/playbook/pity-calculator';
import { PriceLadderChecker } from '@/components/playbook/price-ladder';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge, EmptyState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { CopyBlock } from '@/components/ui/copy-field';
import { Panel, Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMetric } from '@/lib/insights';
import {
  PLAYBOOK_STATUS_LABEL,
  playbookAnswerLabel,
  playbookAnswerOptions,
  playbookRowStatus,
  type PlaybookRowStatus,
} from '@/lib/playbook-labels';
import {
  useDismissPlaybookSuggestion,
  usePlaybookCheck,
  useSetPlaybookAnswer,
} from '@/lib/playbook';
import { useExperience } from '../experience-context';
import { SectionPage } from '../section';

const ASK =
  'Using the playbook check for this game, what should we work on next? Only suggest ideas that fit how this game plays, and tie each one to our numbers.';

const FILL =
  'Fill in the playbook checklist for this game. Read the playbook check and whatever else tells you about the game, suggest answers for the questions you have evidence for, then tell me which questions are still open and how to let you read the place.';

/** For a member's own agent with Roblox's Studio MCP and shipLua MCP connected. */
const agentFillPrompt = (projectId: string) =>
  `Read the Roblox place I have open in Studio with the Roblox Studio MCP: its scripts, shops, rewards, saving and UI. Then, with the shipLua MCP, call get_playbook_check for projectId ${projectId} and call suggest_playbook_answers for every unanswered question the place gives you real evidence for, with one short sentence of evidence each (script path or what you saw). Skip anything you would be guessing. I will accept or dismiss each suggestion on the game's Playbook page in shipLua.`;

const BAND_LABEL = {
  below: 'Below the bar',
  good: 'Good',
  great: 'Great',
  excellent: 'Excellent',
} as const;

type Option = { value: PlaybookAnswerValueDto; label: string };

const STATUS_CHIP: Record<PlaybookRowStatus, string> = {
  open: 'text-fg-3 bg-bg-subtle',
  done: 'text-ok bg-ok/10',
  missing: 'text-warn bg-warn/10',
  na: 'text-fg-3 bg-surface-2 line-through decoration-fg-4',
};

function StatusChip({ status }: { status: PlaybookRowStatus }) {
  const label =
    status === 'open'
      ? 'Open'
      : status === 'done'
        ? PLAYBOOK_STATUS_LABEL.YES.short
        : status === 'missing'
          ? PLAYBOOK_STATUS_LABEL.NO.short
          : PLAYBOOK_STATUS_LABEL.NOT_A_FIT.short;
  return (
    <span
      className={cn(
        'hidden shrink-0 rounded px-1.5 py-0.5 text-2xs font-medium sm:inline',
        STATUS_CHIP[status],
      )}
    >
      {label}
    </span>
  );
}

/** A small radio row for one answer. Choosing the selected option again clears it. */
function AnswerToggle({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: Option[];
  value: PlaybookAnswerValueDto | undefined;
  disabled: boolean;
  onChange: (value: PlaybookAnswerValueDto | null) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex h-8 shrink-0 rounded-md bg-bg-subtle p-0.5 hairline"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={disabled}
          onClick={() => onChange(value === option.value ? null : option.value)}
          className={cn(
            'rounded-[5px] px-2.5 text-xs text-fg-3 hover:text-fg disabled:pointer-events-none disabled:opacity-60',
            value === option.value && 'bg-surface-3 text-fg',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const answerLabel = (value: PlaybookAnswerValueDto, trait: boolean) =>
  playbookAnswerLabel(value, trait);

/** One suggested answer under its question: where it came from, and accept or dismiss. */
function SuggestionLine({
  suggestion,
  trait,
  disabled,
  onAccept,
  onDismiss,
}: {
  suggestion: PlaybookSuggestionDto;
  trait: boolean;
  disabled: boolean;
  onAccept: () => void;
  onDismiss: () => void;
}) {
  const Icon = suggestion.source === 'PLACE' ? ScanSearch : Sparkles;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <Icon aria-hidden className="size-3.5 shrink-0 text-brand" />
      <span className="text-fg-2">
        {suggestion.source === 'PLACE' ? 'Found in your place' : 'AI suggests'}:{' '}
        <span className="font-medium text-fg">{answerLabel(suggestion.answer, trait)}</span>
      </span>
      <span className="min-w-0 basis-full text-fg-3 sm:basis-auto">{suggestion.evidence}</span>
      {!disabled ? (
        <span className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={onAccept}>
            Accept
          </Button>
          {suggestion.source === 'AI' ? (
            <Button size="sm" variant="ghost" onClick={onDismiss}>
              Dismiss
            </Button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

/** How the checklist gets filled: suggestions waiting, the last place scan, and own-agent help. */
function FillPanel({
  data,
  canAnswer,
  onAcceptAll,
}: {
  data: PlaybookCheckDto;
  canAnswer: boolean;
  onAcceptAll: () => void;
}) {
  const waiting = data.suggestions.length;
  const scanned = Boolean(data.placeScannedAt);
  return (
    <Panel
      title="Fill in the checklist"
      description={
        waiting > 0
          ? scanned
            ? `${waiting} ${waiting === 1 ? 'answer' : 'answers'} from your place scan ${waiting === 1 ? 'is' : 'are'} waiting below — accept each to count it.`
            : `${waiting} suggested ${waiting === 1 ? 'answer is' : 'answers are'} waiting below. They count once you accept them.`
          : scanned
            ? 'Your place was scanned. shipLua can suggest more when you use Fill in with AI or Check this place in Studio.'
            : 'shipLua suggests answers from your place’s code and the AI; you accept each one.'
      }
      actions={
        waiting > 1 && canAnswer ? (
          <Button size="sm" variant="secondary" onClick={onAcceptAll}>
            Accept all {waiting}
          </Button>
        ) : null
      }
    >
      <ul className="space-y-3 text-sm text-fg-2">
        <li className="flex gap-2">
          <ScanSearch aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-3" />
          <span>
            {data.placeScannedAt
              ? `Your place was last checked ${new Date(data.placeScannedAt).toLocaleDateString()}. `
              : 'Your place hasn’t been checked yet. '}
            Open it in Studio with the shipLua plugin connected to this game and press{' '}
            <b className="font-medium text-fg">Check this place</b>: what the code shows (selling
            items, random rewards, saved progression) appears here as suggestions.
          </span>
        </li>
        <li className="flex gap-2">
          <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-3" />
          <span>
            <b className="font-medium text-fg">Fill in with AI</b> reads what shipLua knows about
            the game and suggests the rest, then asks you about what it can’t tell.
          </span>
        </li>
        <li className="flex gap-2">
          <Bot aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-3" />
          <details className="group min-w-0 flex-1">
            <summary className="cursor-pointer list-none">
              Use your own agent with Roblox’s Studio MCP to read the open place{' '}
              <span className="text-brand group-open:hidden">Show prompt</span>
            </summary>
            <p className="mt-2 text-xs text-fg-3">
              Connect Roblox’s Studio MCP and shipLua MCP (Operations page) to Claude Code, Cursor
              or Codex, open the place in Studio, and paste this:
            </p>
            <CopyBlock
              className="mt-2"
              value={agentFillPrompt(data.project.id)}
              label="Prompt for your agent"
            />
          </details>
        </li>
      </ul>
    </Panel>
  );
}

export function PlaybookPage() {
  const { org } = useOrg();
  const { project } = useExperience();
  const check = usePlaybookCheck(org.id, project.id);
  return (
    <SectionPage
      title="Playbook"
      description="What to work on next, from your Roblox numbers and proven design ideas. Ideas only show when they fit your game."
      actions={
        <div className="flex flex-wrap gap-2">
          <AskAiButton question={FILL} projectId={project.id} children="Fill in with AI" />
          <AskAiButton question={ASK} projectId={project.id} children="Ask the agent" />
        </div>
      }
    >
      <QueryState
        query={check}
        loading={<LoadingState label="Reading your numbers…" />}
        permission="view this game’s playbook"
      >
        {(data) => <PlaybookBody data={data} />}
      </QueryState>
    </SectionPage>
  );
}

function PlaybookBody({ data }: { data: PlaybookCheckDto }) {
  const { org, csrfToken, can } = useOrg();
  const toast = useToast();
  const save = useSetPlaybookAnswer(org.id, data.project.id, csrfToken);
  const dismiss = useDismissPlaybookSuggestion(org.id, data.project.id, csrfToken);
  const canAnswer = can('project.notes');
  const [showNa, setShowNa] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const toastedSuggestions = useRef<number | null>(null);
  const suggestion = new Map(data.suggestions.map((item) => [item.itemId, item]));

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '');
    const itemMatch = /^item=(.+)$/.exec(hash);
    if (itemMatch?.[1]) setHighlightId(itemMatch[1]);
  }, []);

  useEffect(() => {
    const n = data.suggestions.length;
    if (n > 0 && toastedSuggestions.current !== n) {
      toastedSuggestions.current = n;
      toast({
        title: `${n} suggested ${n === 1 ? 'answer' : 'answers'} from your game`,
        description: 'Review them on the checklist below and accept what fits.',
      });
    }
  }, [data.suggestions.length, toast]);
  const answer = (itemId: string, value: PlaybookAnswerValueDto | null) =>
    save.mutate(
      { itemId, answer: value },
      {
        onError: (error) =>
          toast({
            title: 'The answer was not saved',
            description: error instanceof ApiError ? error.body.message : 'Try again.',
            tone: 'error',
          }),
      },
    );
  const acceptSuggestion = (itemId: string, value: PlaybookAnswerValueDto) =>
    save.mutate(
      { itemId, answer: value },
      {
        onSuccess: () => toast.success('Suggestion accepted'),
        onError: (error) =>
          toast({
            title: 'The answer was not saved',
            description: error instanceof ApiError ? error.body.message : 'Try again.',
            tone: 'error',
          }),
      },
    );
  const traitAnswer = (needs: PlaybookCheckItem['needs']) =>
    needs ? data.answers[needs] : undefined;
  const fits = (item: PlaybookCheckItem) => {
    const trait = traitAnswer(item.needs);
    return trait !== 'NO' && trait !== 'NOT_A_FIT';
  };
  const hiddenCount = PLAYBOOK_CHECKLIST.filter((item) => !fits(item)).length;
  const checklistProgress = useMemo(() => {
    const applicable = PLAYBOOK_CHECKLIST.filter((item) => fits(item));
    const na = applicable.filter((item) => data.answers[item.id] === 'NOT_A_FIT').length;
    const active = applicable.filter((item) => data.answers[item.id] !== 'NOT_A_FIT');
    const done = active.filter((item) => data.answers[item.id] === 'YES').length;
    return { done, total: active.length, na };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fits() derives from data.answers
  }, [data.answers]);
  const suggested = (itemId: string, trait: boolean) => {
    const item = suggestion.get(itemId);
    return item && !data.answers[itemId] ? (
      <SuggestionLine
        suggestion={item}
        trait={trait}
        disabled={!canAnswer}
        onAccept={() => acceptSuggestion(itemId, item.answer)}
        onDismiss={() =>
          dismiss.mutate(itemId, {
            onSuccess: () => toast.success('Suggestion dismissed'),
            onError: (error) =>
              toast({
                title: 'Could not dismiss',
                description: error instanceof ApiError ? error.body.message : 'Try again.',
                tone: 'error',
              }),
          })
        }
      />
    ) : null;
  };
  const acceptAll = async () => {
    let accepted = 0;
    for (const item of data.suggestions) {
      try {
        await save.mutateAsync({ itemId: item.itemId, answer: item.answer });
        accepted += 1;
      } catch {
        // Keep going; toast below reports how many landed.
      }
    }
    if (accepted > 0) toast.success(`Accepted ${accepted} suggestion${accepted === 1 ? '' : 's'}`);
    else toast.error('Could not accept suggestions');
  };

  const fill = <FillPanel data={data} canAnswer={canAnswer} onAcceptAll={() => void acceptAll()} />;
  // Filling in comes first while there is something to accept or no idea fits yet.
  const fillFirst = data.suggestions.length > 0 || data.ideas.length === 0;

  return (
    <>
      {fillFirst ? fill : null}
      <Panel
        title="Where you are"
        description={data.stageText}
        actions={data.isMock ? <DemoDataBadge label="Demo data" /> : null}
      >
        {data.measured.length === 0 ? (
          <p className="text-sm text-fg-3">
            No measured numbers yet. Once shipLua has 7 days of Roblox analytics for this game, they
            appear here next to the bars.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {data.measured.map((signal) => (
              <li
                key={signal.metric}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0"
              >
                <span className="text-sm text-fg">{signal.label}</span>
                <span className="flex flex-wrap items-baseline gap-2 text-sm">
                  <span className="font-medium text-fg tabular-nums">
                    {formatMetric(signal.unit, signal.value)}
                  </span>
                  {signal.bar ? (
                    <span className="text-xs text-fg-3">
                      against {formatMetric(signal.unit, signal.bar.value)}{' '}
                      {signal.bar.source === 'benchmark'
                        ? '(Roblox benchmark, experimental)'
                        : '(playbook rule of thumb)'}
                    </span>
                  ) : null}
                  {signal.band ? (
                    <Tag className={cn(signal.band === 'below' && 'text-status-warn')}>
                      {BAND_LABEL[signal.band]}
                    </Tag>
                  ) : signal.weak !== null ? (
                    <Tag className={cn(signal.weak && 'text-status-warn')}>
                      {signal.weak ? 'Below the bar' : 'At or above the bar'}
                    </Tag>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Ideas that fit"
        description="Most urgent first. Open one to see what it means and what to try."
      >
        {data.ideas.length === 0 ? (
          <EmptyState title="No ideas yet">
            Answer the questions below, or wait for analytics, and the ideas that fit this game will
            show here.
          </EmptyState>
        ) : (
          <ol className="divide-y divide-line">
            {data.ideas.map((idea) => {
              const entry = playbookEntry(idea.entry);
              return (
                <li key={idea.entry} className="py-2.5 first:pt-0 last:pb-0">
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-fg">{idea.title}</span>
                        <span className="mt-0.5 block text-xs text-fg-3">{idea.because}</span>
                      </span>
                      <ChevronDown
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180"
                      />
                    </summary>
                    {entry ? (
                      <div className="mt-2 max-w-3xl text-sm leading-6 text-fg-2">
                        <p>{entry.summary}</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-fg-3">
                          {entry.actions.map((action) => (
                            <li key={action}>{action}</li>
                          ))}
                        </ul>
                        {entry.verify ? (
                          <p className="mt-2 text-xs text-status-warn">
                            Check first: {entry.verify}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </details>
                </li>
              );
            })}
          </ol>
        )}
        <p className="mt-4 text-xs leading-5 text-fg-3">{data.note}</p>
      </Panel>

      {fillFirst ? null : fill}

      <details className="rounded-lg bg-surface hairline shadow-panel" open={fillFirst}>
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-fg hover:bg-surface-2">
          Setup · About your game, checklist, memory
          <span className="mt-0.5 block text-xs font-normal text-fg-3">
            {checklistProgress.done}/{checklistProgress.total} done
            {checklistProgress.na > 0 ? ` · ${checklistProgress.na} N/A` : ''}
            {hiddenCount > 0 ? ` · ${hiddenCount} hidden` : ''}. Expand to edit.
          </span>
        </summary>
        <div className="space-y-4 border-t border-line p-4">
          <GameMemoryPanel projectId={data.project.id} />

          <Panel
            title="About your game"
            description="These decide which ideas apply. A solo game gets no clan advice; a game without random rewards gets no pity advice."
          >
            <ul className="divide-y divide-line">
              {GAME_TRAITS.map((trait) => {
                const status = playbookRowStatus(data.answers[trait.id]);
                return (
                  <li
                    key={trait.id}
                    id={`item-${trait.id}`}
                    className={cn(
                      'flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between',
                      highlightId === trait.id && 'rounded-md bg-brand/5 ring-1 ring-brand/30',
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <StatusChip status={status} />
                      <div className="min-w-0">
                        <span className="text-sm text-fg-2">{trait.question}</span>
                        {suggested(trait.id, true)}
                      </div>
                    </div>
                    <AnswerToggle
                      label={trait.question}
                      options={playbookAnswerOptions(true)}
                      value={data.answers[trait.id]}
                      disabled={!canAnswer}
                      onChange={(value) => answer(trait.id, value)}
                    />
                  </li>
                );
              })}
            </ul>
          </Panel>

          <Panel
            title="Checklist"
            description={`${checklistProgress.done} of ${checklistProgress.total} done${
              checklistProgress.na > 0 ? ` · ${checklistProgress.na} marked N/A` : ''
            }${hiddenCount > 0 ? ` · ${hiddenCount} hidden because they don’t fit` : ''}.`}
            actions={
              checklistProgress.na > 0 ? (
                <Button size="sm" variant="ghost" onClick={() => setShowNa((v) => !v)}>
                  {showNa ? 'Hide N/A' : 'Show N/A'}
                </Button>
              ) : null
            }
          >
            <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-bg-subtle">
              <div
                className="h-full rounded-full bg-brand transition-[width]"
                style={{
                  width:
                    checklistProgress.total === 0
                      ? '0%'
                      : `${Math.round((checklistProgress.done / checklistProgress.total) * 100)}%`,
                }}
              />
            </div>
            <div className="space-y-6">
              {PLAYBOOK_TOPICS.map((topic) => {
                const items = PLAYBOOK_CHECKLIST.filter(
                  (item) =>
                    item.topic === topic.id &&
                    fits(item) &&
                    (showNa || data.answers[item.id] !== 'NOT_A_FIT'),
                );
                if (items.length === 0) return null;
                return (
                  <section key={topic.id} aria-labelledby={`playbook-${topic.id}`}>
                    <h3 id={`playbook-${topic.id}`} className="text-xs font-medium text-fg-3">
                      {topic.title}
                    </h3>
                    <ul className="mt-2 divide-y divide-line">
                      {items.map((item) => {
                        const status = playbookRowStatus(data.answers[item.id]);
                        return (
                          <li
                            key={item.id}
                            id={`item-${item.id}`}
                            className={cn(
                              'flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between',
                              highlightId === item.id &&
                                'rounded-md bg-brand/5 ring-1 ring-brand/30',
                            )}
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-2">
                              <StatusChip status={status} />
                              <div className="min-w-0">
                                <span className="text-sm text-fg-2">{item.question}</span>
                                {suggested(item.id, false)}
                              </div>
                            </div>
                            <AnswerToggle
                              label={item.question}
                              options={playbookAnswerOptions(false)}
                              value={data.answers[item.id]}
                              disabled={!canAnswer}
                              onChange={(value) => answer(item.id, value)}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
            {!canAnswer ? (
              <p className="mt-4 text-xs text-fg-3">
                Your role can read the checklist but not answer it.
              </p>
            ) : null}
          </Panel>
          {traitAnswer('random-items') === 'YES' ? <PityCalculator /> : null}
          {traitAnswer('sells-items') === 'YES' ? <PriceLadderChecker /> : null}
        </div>
      </details>
    </>
  );
}
