import { Ban, Check, CircleDashed, Loader2, X, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * An agent's work as a short list of steps, each with where it stands. After the Task pattern in
 * Vercel's AI Elements (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our tokens. Steps
 * come from what the run recorded; a step is only "running" while the run is.
 */

export type TaskStepStatus = 'queued' | 'running' | 'complete' | 'blocked' | 'failed';

const STATUS: Record<TaskStepStatus, { icon: LucideIcon; tone: string; label: string }> = {
  queued: { icon: CircleDashed, tone: 'text-fg-4', label: 'Not started' },
  running: { icon: Loader2, tone: 'text-fg-2', label: 'Running' },
  complete: { icon: Check, tone: 'text-fg-3', label: 'Done' },
  blocked: { icon: Ban, tone: 'text-status-warn', label: 'Blocked' },
  failed: { icon: X, tone: 'text-danger', label: 'Failed' },
};

export interface TaskStep {
  label: ReactNode;
  status: TaskStepStatus;
  detail?: ReactNode;
}

export function TaskSteps({
  title,
  steps,
  footer,
  className,
}: {
  title?: ReactNode;
  steps: TaskStep[];
  footer?: ReactNode;
  className?: string;
}) {
  const running = steps.some((step) => step.status === 'running');
  return (
    <div className={cn('rounded-lg bg-surface px-3.5 py-3 hairline', className)}>
      {title ? (
        <p className={cn('text-sm', running ? 'shimmer' : 'text-fg-2')} aria-live="polite">
          {title}
        </p>
      ) : null}
      {steps.length > 0 ? (
        <ol className={cn('space-y-1.5 text-xs', title && 'mt-2.5')}>
          {steps.map((step, index) => {
            const s = STATUS[step.status];
            const Icon = s.icon;
            return (
              <li key={index} className="flex items-start gap-2">
                <Icon
                  aria-label={s.label}
                  className={cn(
                    'mt-0.5 size-3.5 shrink-0',
                    s.tone,
                    step.status === 'running' && 'animate-spin',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'block',
                      step.status === 'complete'
                        ? 'text-fg-3'
                        : step.status === 'queued'
                          ? 'text-fg-4'
                          : 'text-fg-2',
                    )}
                  >
                    {step.label}
                  </span>
                  {step.detail ? (
                    <span className="mt-0.5 block text-2xs text-fg-3">{step.detail}</span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
      {footer ? <div className="mt-2.5 text-2xs text-fg-3">{footer}</div> : null}
    </div>
  );
}
