'use client';

import type { AgentRunStepDto } from '@luaflow/contracts';
import { ChevronDown, Wrench } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * One tool call an AI run made: what it called, with which inputs, and what came back. After the
 * Tool pattern in Vercel's AI Elements (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our
 * tokens. Inputs are the run's recorded summary (ids and counts), and anything whose name looks
 * like a secret is masked again here in case a tool ever records one.
 */

export type ToolState = 'running' | 'done' | 'error' | 'denied' | 'proposed';

const STATE: Record<ToolState, { label: string; tone: string }> = {
  running: { label: 'Running', tone: 'text-fg-2' },
  done: { label: 'Done', tone: 'text-ok' },
  error: { label: 'Error', tone: 'text-danger' },
  denied: { label: 'Not allowed', tone: 'text-status-warn' },
  proposed: { label: 'Waiting for approval', tone: 'text-accent' },
};

const SECRET_KEY = /secret|token|password|passwd|api[-_]?key|cookie|authorization|credential/i;

/** Masks values whose key names a secret, and long opaque strings that look like one. */
export function redact(key: string, value: string | number | boolean): string {
  if (SECRET_KEY.test(key)) return '••••••';
  const text = String(value);
  if (/^[A-Za-z0-9_\-+/=.]{40,}$/.test(text) && !/^[0-9a-f-]{36}$/i.test(text)) return '••••••';
  return text;
}

export function Tool({
  name,
  state,
  input,
  output,
  error,
  durationMs,
  defaultOpen = false,
  className,
}: {
  name: ReactNode;
  state: ToolState;
  input?: Record<string, string | number | boolean> | null;
  output?: ReactNode;
  error?: ReactNode;
  durationMs?: number | null;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const entries = Object.entries(input ?? {});
  const hasBody = entries.length > 0 || Boolean(output) || Boolean(error);
  const s = STATE[state];
  return (
    <div className={cn('rounded-md bg-bg-subtle hairline', className)}>
      <button
        type="button"
        aria-expanded={hasBody ? open : undefined}
        aria-controls={hasBody ? id : undefined}
        disabled={!hasBody}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs disabled:cursor-default"
      >
        <Wrench aria-hidden className="size-3.5 shrink-0 text-fg-3" />
        <span className={cn('min-w-0 flex-1 truncate text-fg-2', state === 'running' && 'shimmer')}>
          {name}
        </span>
        {durationMs !== null && durationMs !== undefined ? (
          <span className="shrink-0 text-2xs text-fg-4 tabular-nums">
            {(durationMs / 1000).toFixed(1)} s
          </span>
        ) : null}
        <span className={cn('shrink-0 text-2xs', s.tone)}>{s.label}</span>
        {hasBody ? (
          <ChevronDown
            aria-hidden
            className={cn('size-3.5 shrink-0 text-fg-3 transition-transform', open && 'rotate-180')}
          />
        ) : null}
      </button>
      {hasBody && open ? (
        <div id={id} className="space-y-2 border-t border-line px-2.5 py-2 text-xs">
          {entries.length > 0 ? (
            <div>
              <p className="mb-1 text-2xs font-medium text-fg-3">Input</p>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 font-mono text-2xs">
                {entries.map(([key, value]) => (
                  <div key={key} className="contents">
                    <dt className="text-fg-3">{key}</dt>
                    <dd className="truncate text-fg-2">{redact(key, value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
          {output ? (
            <div>
              <p className="mb-1 text-2xs font-medium text-fg-3">Result</p>
              <p className="whitespace-pre-wrap text-fg-2">{output}</p>
            </div>
          ) : null}
          {error ? (
            <div>
              <p className="mb-1 text-2xs font-medium text-danger">Error</p>
              <p className="whitespace-pre-wrap text-fg-2">{error}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** A run's tool calls (not its model turns), newest last. */
export function ToolCalls({
  steps,
  label,
  running = false,
  className,
}: {
  steps: AgentRunStepDto[];
  /** Turns a tool name into words, e.g. "list_tasks" into "Tasks". */
  label: (name: string | null) => string;
  /** The run is still going, so its newest call may not have returned. */
  running?: boolean;
  className?: string;
}) {
  const calls = steps.filter((step) => step.kind !== 'MODEL');
  if (calls.length === 0) return null;
  return (
    <ul className={cn('space-y-1', className)}>
      {calls.map((step, index) => {
        const state: ToolState =
          step.decision === 'DENIED'
            ? 'denied'
            : step.isError
              ? 'error'
              : step.kind === 'PROPOSAL'
                ? 'proposed'
                : running && index === calls.length - 1 && step.durationMs === null
                  ? 'running'
                  : 'done';
        return (
          <li key={step.index}>
            <Tool
              name={label(step.toolName)}
              state={state}
              input={step.inputSummary}
              output={state === 'error' || state === 'denied' ? undefined : step.outputSummary}
              error={state === 'error' || state === 'denied' ? step.outputSummary : undefined}
              durationMs={step.durationMs}
            />
          </li>
        );
      })}
    </ul>
  );
}
