'use client';

import type { AgentRunDetailDto, AgentRunStepDto } from '@luaflow/contracts';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Flag,
  ListPlus,
  ShieldX,
  Sparkles,
} from 'lucide-react';
import { ChainOfThought, type ThoughtStep } from '@/components/ai/chain-of-thought';
import { Message } from '@/components/ai/message';
import { ToolCalls } from '@/components/ai/tool';
import { useOrg } from '@/components/app/org-context';
import { DemoDataBadge, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Tag } from '@/components/ui/misc';
import { ThoughtLine } from '@/components/ui/thought-line';
import { DraftList } from '@/components/work/task-drafts';
import { isActiveRun, useAgentRun } from '@/lib/agents';
import { formatDateTime, plural, timeAgo } from '@/lib/format';
import type { TraceStep } from '@/components/ai/thinking-trace';
import { CONFIDENCE_LABEL, TOOL_LABEL, TOOL_STEP, TRIGGER_LABEL } from './labels';
import { OrchestratorStrip } from './orchestrator-strip';

export const toolLabel = (name: string | null) => (name ? (TOOL_LABEL[name] ?? name) : 'tool');

function describeInput(summary: AgentRunStepDto['inputSummary']): string {
  if (!summary) return '';
  return Object.entries(summary)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(', ');
}

/** One recorded step as a line in the chain. Everything here was recorded, nothing is inferred. */
export function thoughtStep(step: AgentRunStepDto): ThoughtStep & { label: string } {
  const ms = step.durationMs !== null ? `${(step.durationMs / 1000).toFixed(1)} s` : null;
  if (step.kind === 'MODEL') {
    const tokens =
      step.inputSummary && typeof step.inputSummary.outputTokens === 'number'
        ? `${Number(step.inputSummary.inputTokens ?? 0) + Number(step.inputSummary.outputTokens)} tokens`
        : null;
    return {
      icon: Sparkles,
      label: step.outputSummary ?? 'Decided what to read next',
      description: [tokens, ms].filter(Boolean).join(' · ') || undefined,
    };
  }
  if (step.decision === 'DENIED') {
    return {
      icon: ShieldX,
      label: `Not allowed: ${toolLabel(step.toolName)}`,
      description: step.outputSummary ?? undefined,
      status: 'pending',
    };
  }
  if (step.isError) {
    return {
      icon: AlertTriangle,
      label: `${toolLabel(step.toolName)} did not work`,
      description: step.outputSummary ?? undefined,
    };
  }
  const input = describeInput(step.inputSummary);
  if (step.kind === 'PROPOSAL') {
    return {
      icon: ListPlus,
      label: `${step.toolName === 'draft_task' || !step.toolName ? 'Proposed a task' : toolLabel(step.toolName).replace(/^Propose/, 'Proposed')}: ${step.outputSummary ?? ''}`,
      description: 'Waits for a person to accept it',
    };
  }
  return {
    icon: BookOpen,
    label: `Read ${toolLabel(step.toolName).toLowerCase()}`,
    description: [input, step.outputSummary, ms].filter(Boolean).join(' · ') || undefined,
  };
}

/**
 * A recorded step as a thinking-trace row, in plain words about the game ("Checked game stats").
 * Model turns are left out: they are the gaps between reads, shown by the live header instead.
 */
export function traceStep(step: AgentRunStepDto, live: boolean): TraceStep | null {
  if (step.kind === 'MODEL') return null;
  const phrase = step.toolName ? TOOL_STEP[step.toolName] : undefined;
  const running = live && step.durationMs === null;
  if (step.decision === 'DENIED') {
    return {
      label: `Not allowed: ${toolLabel(step.toolName)}`,
      detail: step.outputSummary ?? undefined,
      status: 'pending',
    };
  }
  if (step.isError) {
    return {
      label: phrase?.[0] ?? toolLabel(step.toolName),
      detail: step.outputSummary ?? undefined,
      status: 'error',
    };
  }
  return {
    label: phrase ? phrase[running ? 0 : 1] : thoughtStep(step).label,
    // "ok" says nothing a check mark doesn't.
    detail: step.outputSummary && step.outputSummary !== 'ok' ? step.outputSummary : undefined,
    status: running ? 'running' : 'done',
  };
}

/** From the first recorded step to the end of the last, or null before any. */
export function runDurationMs(steps: AgentRunStepDto[]): number | null {
  const first = steps[0];
  const last = steps.at(-1);
  if (!first || !last) return null;
  return Date.parse(last.createdAt) + (last.durationMs ?? 0) - Date.parse(first.createdAt);
}

export function RunView({ runId, onBack }: { runId: string; onBack: () => void }) {
  const { org } = useOrg();
  const run = useAgentRun(org.id, runId);
  return (
    <div className="space-y-3">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft aria-hidden />
        All runs
      </Button>
      {run.isPending ? (
        <LoadingState />
      ) : run.isError ? (
        <ErrorState title="This run could not be loaded">{run.error.message}</ErrorState>
      ) : (
        <RunBody run={run.data} />
      )}
    </div>
  );
}

function RunBody({ run }: { run: AgentRunDetailDto }) {
  const steps = run.steps.map(thoughtStep);
  const ask = run.question ?? `${run.agent?.name ?? 'Agent'} · ${TRIGGER_LABEL[run.trigger]}`;
  if (isActiveRun(run.status)) {
    const latest = run.steps.at(-1);
    return (
      <div className="space-y-3">
        <Message from="user">{ask}</Message>
        <OrchestratorStrip
          steps={run.steps}
          live
          title="Investigation in progress"
          description={`Acting for ${run.actor.displayName}. Specialist lanes update from real tool steps only.`}
        />
        <Message from="assistant" className="rounded-lg bg-surface px-4 py-4 hairline">
          <ThoughtLine
            label={
              run.status === 'QUEUED'
                ? 'Waiting for a worker'
                : latest?.kind === 'TOOL' || latest?.kind === 'PROPOSAL'
                  ? `Reading ${toolLabel(latest.toolName).toLowerCase()}`
                  : 'Deciding what to read'
            }
            steps={steps.map((step) => step.label)}
            collapsible={steps.length > 0}
            showTimer={false}
            fontSize={14}
          />
          <p className="mt-2 text-xs text-fg-3">
            Acting for {run.actor.displayName}, with their role. Up to 12 reads, then a conclusion.
          </p>
        </Message>
      </div>
    );
  }
  if (run.status !== 'SUCCEEDED') {
    return (
      <div className="space-y-3">
        <Message from="user">{ask}</Message>
        <ErrorState title="The run did not finish">
          {run.errorMessage ?? 'The run stopped before it finished. Run it again.'}
        </ErrorState>
        {run.steps.length > 0 ? (
          <OrchestratorStrip
            steps={run.steps}
            title="Specialists reached before stop"
            description="Lanes reflect recorded steps only — no estimated progress."
          />
        ) : null}
        {steps.length > 0 ? (
          <div className="space-y-3 rounded-lg bg-surface px-4 py-3 hairline">
            <ChainOfThought title="What it did before stopping" steps={steps} />
            <ToolCalls steps={run.steps} label={toolLabel} />
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Message from="user">{ask}</Message>
      <OrchestratorStrip
        steps={run.steps}
        title="Specialists used"
        description="Deterministic toolkits this run actually called."
      />
      <article className="rounded-lg bg-surface hairline shadow-panel">
        <header className="space-y-2 border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-2xs text-fg-3">
            <span>{run.agent?.name ?? TRIGGER_LABEL[run.trigger]}</span>
            <span aria-hidden>·</span>
            <time dateTime={run.createdAt} title={formatDateTime(run.createdAt)}>
              {timeAgo(run.createdAt)}
            </time>
            <span aria-hidden>·</span>
            <span>for {run.actor.displayName}</span>
            {run.isMock ? <DemoDataBadge label="Demo run" /> : null}
          </div>
          <h2 className="text-base font-medium text-fg">{run.headline}</h2>
          <div className="flex flex-wrap gap-1.5">
            {run.confidence ? (
              <Tag>
                <Flag aria-hidden className="size-3" />
                {CONFIDENCE_LABEL[run.confidence]}
              </Tag>
            ) : null}
            <Tag>{plural(run.toolCalls, 'read')}</Tag>
            {run.proposals > 0 ? <Tag>{plural(run.proposals, 'proposal')}</Tag> : null}
            {run.model ? (
              <Tag>
                <Sparkles aria-hidden className="size-3" />
                {run.model}
              </Tag>
            ) : null}
          </div>
          {steps.length > 0 ? (
            <ChainOfThought title="What it read, step by step" steps={steps} className="pt-1" />
          ) : null}
        </header>
        <div className="space-y-5 p-4">
          <p className="text-sm whitespace-pre-line text-fg-2">{run.conclusion}</p>
          {run.drafts.length > 0 ? (
            <section>
              <h3 className="mb-2 text-2xs font-medium text-fg-3">Proposed tasks</h3>
              <DraftList items={run.drafts} />
            </section>
          ) : null}
          {run.steps.some((step) => step.kind !== 'MODEL') ? (
            <section>
              <h3 className="mb-2 text-2xs font-medium text-fg-3">Tool calls</h3>
              <ToolCalls steps={run.steps} label={toolLabel} />
            </section>
          ) : null}
          {run.nextProposals.length > 0 ? (
            <section>
              <h3 className="mb-1 text-2xs font-medium text-fg-3">
                Would propose, if a person agrees
              </h3>
              <ul className="list-disc space-y-0.5 pl-5 text-sm text-fg-2">
                {run.nextProposals.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
        <footer className="border-t border-line px-4 py-2.5 text-2xs text-fg-3">
          Every read went through {run.actor.displayName}’s permissions. Nothing in your game,
          prices or tasks was changed by this run.
        </footer>
      </article>
    </div>
  );
}
