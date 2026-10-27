'use client';

import type { PlaybookAnswerValueDto, PlaybookCheckDto } from '@luaflow/contracts';
import {
  GAME_TRAITS,
  PLAYBOOK_CHECKLIST,
  PLAYBOOK_TOPICS,
  playbookEntry,
  type PlaybookCheckItem,
} from '@luaflow/playbook';
import { ChevronDown } from 'lucide-react';
import { AskAiButton } from '@/components/ai/ask-button';
import { GameMemoryPanel } from '@/components/playbook/game-memory';
import { PityCalculator } from '@/components/playbook/pity-calculator';
import { PriceLadderChecker } from '@/components/playbook/price-ladder';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { DemoDataBadge, EmptyState, LoadingState } from '@/components/states';
import { Panel, Tag } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMetric } from '@/lib/insights';
import { usePlaybookCheck, useSetPlaybookAnswer } from '@/lib/playbook';
import { useExperience } from '../experience-context';
import { SectionPage } from '../section';

const ASK =
  'Using the playbook check for this game, what should we work on next? Only suggest ideas that fit how this game plays, and tie each one to our numbers.';

const BAND_LABEL = {
  below: 'Below the bar',
  good: 'Good',
  great: 'Great',
  excellent: 'Excellent',
} as const;

type Option = { value: PlaybookAnswerValueDto; label: string };
const TRAIT_OPTIONS: Option[] = [
  { value: 'YES', label: 'Yes' },
  { value: 'NO', label: 'No' },
];
const ITEM_OPTIONS: Option[] = [
  { value: 'YES', label: 'Have it' },
  { value: 'NO', label: 'Missing' },
  { value: 'NOT_A_FIT', label: 'Not a fit' },
];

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

export function PlaybookPage() {
  const { org } = useOrg();
  const { project } = useExperience();
  const check = usePlaybookCheck(org.id, project.id);
  return (
    <SectionPage
      title="Playbook"
      description="What to work on next, from your Roblox numbers and proven design ideas. Ideas only show when they fit your game."
      actions={<AskAiButton question={ASK} projectId={project.id} children="Ask the agent" />}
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
  const canAnswer = can('project.notes');
  const answer = (itemId: string, value: PlaybookAnswerValueDto | null) =>
    save.mutate(
      { itemId, answer: value },
      {
        onError: (error) =>
          toast({
            title: 'The answer was not saved',
            description: error instanceof ApiError ? error.body.message : 'Try again.',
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

  return (
    <>
      <Panel
        title="Where you are"
        description={data.stageText}
        actions={data.isMock ? <DemoDataBadge label="Demo data" /> : null}
      >
        {data.measured.length === 0 ? (
          <p className="text-sm text-fg-3">
            No measured numbers yet. Once ShipLua has 7 days of Roblox analytics for this game, they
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
                    <Tag className={cn(signal.band === 'below' && 'text-warn')}>
                      {BAND_LABEL[signal.band]}
                    </Tag>
                  ) : signal.weak !== null ? (
                    <Tag className={cn(signal.weak && 'text-warn')}>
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
                          <p className="mt-2 text-xs text-warn">Check first: {entry.verify}</p>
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

      <GameMemoryPanel projectId={data.project.id} />

      <Panel
        title="About your game"
        description="These decide which ideas apply. A solo game gets no clan advice; a game without random rewards gets no pity advice."
      >
        <ul className="divide-y divide-line">
          {GAME_TRAITS.map((trait) => (
            <li
              key={trait.id}
              className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="text-sm text-fg-2">{trait.question}</span>
              <AnswerToggle
                label={trait.question}
                options={TRAIT_OPTIONS}
                value={data.answers[trait.id]}
                disabled={!canAnswer}
                onChange={(value) => answer(trait.id, value)}
              />
            </li>
          ))}
        </ul>
      </Panel>

      <Panel
        title="Checklist"
        description={
          hiddenCount > 0
            ? `${data.have.length} in place. ${hiddenCount} hidden because they don’t fit this game.`
            : `${data.have.length} in place.`
        }
      >
        <div className="space-y-6">
          {PLAYBOOK_TOPICS.map((topic) => {
            const items = PLAYBOOK_CHECKLIST.filter(
              (item) => item.topic === topic.id && fits(item),
            );
            if (items.length === 0) return null;
            return (
              <section key={topic.id} aria-labelledby={`playbook-${topic.id}`}>
                <h3 id={`playbook-${topic.id}`} className="text-xs font-medium text-fg-3">
                  {topic.title}
                </h3>
                <ul className="mt-2 divide-y divide-line">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span className="text-sm text-fg-2">{item.question}</span>
                      <AnswerToggle
                        label={item.question}
                        options={ITEM_OPTIONS}
                        value={data.answers[item.id]}
                        disabled={!canAnswer}
                        onChange={(value) => answer(item.id, value)}
                      />
                    </li>
                  ))}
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
    </>
  );
}
