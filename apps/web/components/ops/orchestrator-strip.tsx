'use client';

import type { AgentRunStepDto } from '@luaflow/contracts';
import { Bot, Check, CheckCircle2, Circle, Loader2, ShieldX, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { StatusLivePill, type StatusLiveTone } from '@/components/dash/status-live-pill';
import {
  SPECIALIST_TOOLKITS,
  specialistProgressFromSteps,
  type SpecialistProgress,
  type SpecialistStatus,
  type SpecialistToolkit,
} from './specialist-toolkits';

const TONE: Record<SpecialistStatus, StatusLiveTone> = {
  pending: 'idle',
  running: 'accent',
  complete: 'ok',
  error: 'danger',
  denied: 'warn',
};

const LABEL: Record<SpecialistStatus, string> = {
  pending: 'Waiting',
  running: 'Working',
  complete: 'Done',
  error: 'Failed',
  denied: 'Not allowed',
};

function StatusIcon({ status }: { status: SpecialistStatus }) {
  if (status === 'complete') return <CheckCircle2 aria-hidden className="size-3.5 text-ok" />;
  if (status === 'running') {
    return (
      <Loader2
        aria-hidden
        className="size-3.5 animate-spin text-accent motion-reduce:animate-none"
      />
    );
  }
  if (status === 'error') return <TriangleAlert aria-hidden className="size-3.5 text-danger" />;
  if (status === 'denied') return <ShieldX aria-hidden className="size-3.5 text-status-warn" />;
  return <Circle aria-hidden className="size-3.5 text-fg-4" />;
}

/**
 * One orchestrator + specialist lanes. Progress is derived only from recorded run steps — never a
 * fake percentage. Use on run views and as a quiet legend on the Brain empty state.
 */
export function OrchestratorStrip({
  steps = [],
  live = false,
  title = 'Brain orchestrator',
  description = 'Six specialists. Nothing changes without your approval.',
  onPickSpecialist,
  selectedId,
  className,
}: {
  steps?: readonly AgentRunStepDto[];
  live?: boolean;
  title?: string;
  description?: string;
  /** When set, specialist tiles toggle a selection; the caller decides what a selection does. */
  onPickSpecialist?: (toolkit: SpecialistToolkit) => void;
  /** The selected specialist, if any (single select). */
  selectedId?: SpecialistToolkit['id'] | null;
  className?: string;
}) {
  const progress = specialistProgressFromSteps(steps, live);
  const orch = progress.find((p) => p.id === 'orchestrator')!;
  const specialists = progress.filter((p) => p.id !== 'orchestrator');

  return (
    <section
      className={cn('rounded-lg bg-surface px-3 py-2.5 hairline shadow-panel', className)}
      aria-label={title}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-[13px] font-medium text-fg">
            <Bot aria-hidden className="size-3.5 text-fg-3" />
            {title}
          </h3>
          <p className="mt-0.5 text-2xs text-fg-3">{description}</p>
        </div>
        <StatusLivePill
          label={LABEL[orch.status]}
          tone={TONE[orch.status]}
          pulse={orch.status === 'running'}
          detail={orch.toolsUsed.length ? orch.toolsUsed.slice(0, 2).join(', ') : undefined}
        />
      </header>
      <ul className="mt-2.5 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {SPECIALIST_TOOLKITS.map((toolkit) => {
          const lane = specialists.find((p) => p.id === toolkit.id) ?? {
            id: toolkit.id,
            label: toolkit.label,
            status: 'pending' as const,
            toolsUsed: [],
          };
          return (
            <li key={toolkit.id}>
              <SpecialistTile
                toolkit={toolkit}
                progress={lane}
                selected={selectedId === toolkit.id}
                onPick={onPickSpecialist ? () => onPickSpecialist(toolkit) : undefined}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SpecialistTile({
  toolkit,
  progress,
  selected,
  onPick,
}: {
  toolkit: SpecialistToolkit;
  progress: SpecialistProgress;
  selected: boolean;
  onPick?: () => void;
}) {
  const Icon = toolkit.icon;
  const body: ReactNode = (
    <>
      <span className="flex items-start gap-2">
        <Icon
          aria-hidden
          className={cn('mt-0.5 size-3.5 shrink-0', selected ? 'text-fg' : 'text-fg-3')}
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium text-fg">{toolkit.label}</span>
            {/* An empty circle on a pickable tile reads as an unchecked box, so idle tiles skip it. */}
            {onPick && progress.status === 'pending' ? null : (
              <StatusIcon status={progress.status} />
            )}
          </span>
          <span className="mt-0.5 line-clamp-2 block text-2xs text-fg-3">{toolkit.pitch}</span>
          {selected ? <span className="sr-only">Selected</span> : null}
          {onPick && progress.status === 'pending' ? (
            <span className="sr-only">Not started</span>
          ) : null}
          {progress.toolsUsed.length > 0 ? (
            <span className="mt-1 block truncate text-2xs text-fg-3 tabular-nums">
              {progress.toolsUsed.join(' · ')}
            </span>
          ) : null}
        </span>
      </span>
    </>
  );

  if (onPick) {
    return (
      <button
        type="button"
        aria-pressed={selected}
        onClick={onPick}
        className={cn(
          'w-full rounded-md px-2.5 py-2 text-left ring-1 ring-inset transition-colors',
          'relative focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          selected
            ? 'bg-surface-3 ring-2 ring-selected-ring'
            : 'bg-bg-subtle ring-line hover:bg-surface-2 hover:ring-line-strong',
        )}
      >
        {selected ? (
          <span
            aria-hidden
            className="absolute -top-1.5 -right-1.5 grid size-4 place-items-center rounded-full bg-selected-ring text-bg"
          >
            <Check className="size-2.5" strokeWidth={3} />
          </span>
        ) : null}
        {body}
      </button>
    );
  }

  return <div className="rounded-md bg-bg-subtle px-2.5 py-2 hairline">{body}</div>;
}
