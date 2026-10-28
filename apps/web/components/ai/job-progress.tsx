'use client';

import { CheckCircle2, Loader2 } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/*
 * A job in stages with one segmented bar, after the Job Progress block from Pasta UI on 21st.dev,
 * rebuilt on our tokens and lucide icons (no new dependency). Stages come from real status the
 * server reports; nothing here estimates or animates progress on its own.
 */

export interface JobStage {
  id: string;
  label: string;
  status: 'complete' | 'running' | 'pending';
  /** Shown under a running stage, e.g. "Press Play in Studio". */
  detail?: string | undefined;
  /** Shown after a complete stage, e.g. "2 min ago". */
  note?: string | undefined;
  /** 0 to 1 for a running stage that knows how far it is. */
  progress?: number | undefined;
  /** Relative width in the bar. */
  weight?: number | undefined;
}

const LABEL_TONE: Record<JobStage['status'], string> = {
  complete: 'text-fg-2',
  running: 'text-fg',
  pending: 'text-fg-3',
};

function fill(stage: JobStage) {
  if (stage.status === 'complete') return 1;
  if (stage.status === 'running') return Math.min(Math.max(stage.progress ?? 0, 0), 1);
  return 0;
}

export function jobPercent(stages: JobStage[]) {
  const total = stages.reduce((sum, stage) => sum + (stage.weight ?? 1), 0);
  const done = stages.reduce((sum, stage) => sum + (stage.weight ?? 1) * fill(stage), 0);
  return total ? Math.round((done / total) * 100) : 0;
}

export function JobProgress({
  title,
  stages,
  className,
  ...props
}: { title: string; stages: JobStage[] } & ComponentProps<'section'>) {
  const finished = stages.every((stage) => stage.status === 'complete');
  const percent = jobPercent(stages);
  return (
    <section className={cn('rounded-lg bg-surface p-4 hairline', className)} {...props}>
      <h3 className="text-sm font-medium text-fg">{title}</h3>
      <p className="mt-0.5 text-xs text-fg-3 tabular-nums">
        {finished ? 'Finished' : `${percent}% complete`}
      </p>
      <progress aria-label={`${title} progress`} className="sr-only" max={100} value={percent} />
      <div aria-hidden className="mt-3 flex gap-1">
        {stages.map((stage) => (
          <span
            key={stage.id}
            className="h-1.5 overflow-hidden rounded-full bg-surface-3"
            style={{ flexGrow: stage.weight ?? 1, flexBasis: 0 }}
          >
            <span
              className="block h-full origin-left rounded-full bg-accent transition-transform duration-300 ease-linear motion-reduce:transition-none"
              style={{ transform: `scaleX(${fill(stage)})` }}
            />
          </span>
        ))}
      </div>
      <ol className="mt-4 space-y-2.5">
        {stages.map((stage) => (
          <li key={stage.id} className="flex items-start gap-2.5">
            <span className="flex h-5 w-4 shrink-0 items-center justify-center">
              {stage.status === 'complete' ? (
                <CheckCircle2 aria-label="Done" className="size-4 text-ok" />
              ) : stage.status === 'running' ? (
                <Loader2
                  aria-label="In progress"
                  className="size-4 animate-spin text-accent motion-reduce:animate-none"
                />
              ) : (
                <>
                  <span aria-hidden className="size-3.5 rounded-full border-[1.5px] border-fg-4" />
                  <span className="sr-only">Not started</span>
                </>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-3">
                <span className={cn('min-w-0 flex-1 text-sm', LABEL_TONE[stage.status])}>
                  {stage.label}
                </span>
                {stage.status === 'complete' && stage.note ? (
                  <span className="shrink-0 text-xs text-fg-3 tabular-nums">{stage.note}</span>
                ) : null}
              </span>
              {stage.status === 'running' && stage.detail ? (
                <span className="mt-0.5 block text-xs text-fg-3">{stage.detail}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
