'use client';

import { AlertTriangle, Check, ChevronDown, Loader2, Sparkles, X } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * An agent at work, then the record of it. While it runs, a light sweeps the header and the
 * seconds count up; rows arrive as the run records them. When it settles the header turns into a
 * summary ("Thought for 6 s") and the list folds into that line. On error it stays open.
 * Rows are what the run really did (its recorded steps), never the model's hidden reasoning.
 * After Hairline UI's Thinking trace pattern (MIT), rebuilt on our tokens without new packages.
 */

export type TraceStatus = 'running' | 'done' | 'error';
export type TraceStepStatus = 'pending' | 'running' | 'done' | 'error';

export interface TraceStep {
  label: ReactNode;
  detail?: ReactNode;
  status?: TraceStepStatus;
}

const seconds = (ms: number) => `${Math.max(1, Math.round(ms / 1000))} s`;

export function ThinkingTrace({
  steps,
  status,
  startedAt,
  durationMs,
  label = 'Thinking',
  doneLabel,
  className,
}: {
  steps: TraceStep[];
  status: TraceStatus;
  /** Start time in ms; shows a live timer while running. */
  startedAt?: number;
  /** How long it took, for the settled header. */
  durationMs?: number | null;
  label?: ReactNode;
  doneLabel?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const now = useTicker(status === 'running' && startedAt !== undefined);
  const [open, setOpen] = useState<boolean | null>(null);
  // Open while working or failed, folded once done, unless the member chose.
  const expanded = open ?? status !== 'done';
  const elapsed = startedAt !== undefined ? now - startedAt : null;
  const header =
    status === 'running'
      ? label
      : status === 'error'
        ? 'Couldn’t finish'
        : (doneLabel ?? (durationMs ? `Thought for ${seconds(durationMs)}` : 'Thought it through'));
  const Mark = status === 'error' ? AlertTriangle : Sparkles;
  return (
    <div className={cn('text-xs', className)}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setOpen(!expanded)}
        className="flex w-full items-center gap-2 text-left text-fg-3 transition-colors hover:text-fg-2"
      >
        <Mark
          aria-hidden
          className={cn(
            'size-3.5 shrink-0',
            status === 'error' ? 'text-danger' : 'text-brand',
            status === 'running' && 'motion-safe:animate-pulse',
          )}
        />
        <span
          className={cn('min-w-0 flex-1 truncate', status === 'running' && 'shimmer')}
          aria-live="polite"
        >
          {header}
        </span>
        {status === 'running' && elapsed !== null ? (
          <span aria-hidden className="shrink-0 text-fg-4 tabular-nums">
            {seconds(elapsed)}
          </span>
        ) : null}
        <ChevronDown
          aria-hidden
          className={cn(
            'size-3.5 shrink-0 transition-transform motion-reduce:transition-none',
            expanded && 'rotate-180',
          )}
        />
      </button>
      <div
        id={id}
        className={cn(
          'grid transition-[grid-template-rows] duration-[420ms] ease-out motion-reduce:transition-none',
          expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <ol className="min-h-0 overflow-hidden" inert={!expanded}>
          {steps.map((step, index) => (
            <Row key={index} step={step} last={index === steps.length - 1} />
          ))}
        </ol>
      </div>
    </div>
  );
}

function Row({ step, last }: { step: TraceStep; last: boolean }) {
  const status = step.status ?? 'done';
  return (
    <li className="flex gap-2.5 pt-2.5 motion-safe:animate-[trace-in_240ms_ease-out]">
      <div className="relative mt-px flex flex-col items-center">
        {status === 'running' ? (
          <Loader2 aria-label="Working" className="size-3.5 animate-spin text-fg-2" />
        ) : status === 'error' ? (
          <X aria-label="Failed" className="size-3.5 text-danger" />
        ) : status === 'pending' ? (
          <span aria-label="Not allowed" className="mt-1 size-1.5 rounded-full bg-fg-4" />
        ) : (
          <Check aria-label="Done" className="size-3.5 text-fg-3" />
        )}
        {last ? null : <span aria-hidden className="absolute top-5 -bottom-2.5 w-px bg-line" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate', status === 'running' ? 'text-fg' : 'text-fg-2')}>
          {step.label}
          {status === 'error' ? <span className="ml-1.5 text-danger">Failed</span> : null}
        </p>
        {step.detail ? <p className="mt-0.5 truncate text-fg-3">{step.detail}</p> : null}
      </div>
    </li>
  );
}

/** The current time, once a second while `on`. */
function useTicker(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}
