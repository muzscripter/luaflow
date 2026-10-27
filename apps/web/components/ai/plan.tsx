'use client';

import type { TaskDraftDto } from '@luaflow/contracts';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { StatusIcon } from '@/components/work/icons';
import { cn } from '@/lib/cn';

/*
 * A proposed plan as steps the owner can tick before accepting. After the Plan and Task patterns
 * in Vercel's AI Elements (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our tokens. Once
 * accepted, each step shows the real task it became and that task's live status.
 */

export interface PlanStep {
  title: string;
  description?: string | undefined;
  size?: 'SMALL' | 'MEDIUM' | 'LARGE' | undefined;
  dependsOn?: number[] | undefined;
}

const SIZE_LABEL = { SMALL: 'Small', MEDIUM: 'Medium', LARGE: 'Large' } as const;

export function PlanSteps({
  steps,
  selected,
  onToggle,
  created,
  decided,
}: {
  steps: PlanStep[];
  /** 1-based step numbers ticked for accepting. */
  selected: number[];
  onToggle?: (step: number) => void;
  created: TaskDraftDto['createdTasks'];
  decided: boolean;
}) {
  const { href } = useOrg();
  return (
    <ol className="mt-2 divide-y divide-line overflow-hidden rounded-md bg-bg-subtle hairline">
      {steps.map((step, index) => {
        const number = index + 1;
        const ticked = selected.includes(number);
        const task = created[index];
        const waitsOn = (step.dependsOn ?? []).filter((n) => n < number);
        const missing = !decided && ticked && waitsOn.some((n) => !selected.includes(n));
        const body = (
          <span className="min-w-0 flex-1">
            <span
              className={cn(
                'block text-xs',
                decided && !task ? 'text-fg-3 line-through' : 'text-fg',
              )}
            >
              {step.title}
            </span>
            <span className="mt-0.5 flex flex-wrap gap-x-2 text-2xs text-fg-3">
              {step.size ? <span>{SIZE_LABEL[step.size]}</span> : null}
              {waitsOn.length > 0 ? (
                <span className={cn(missing && 'text-warn')}>
                  After step {waitsOn.join(', ')}
                  {missing ? ', which is left out' : ''}
                </span>
              ) : null}
              {decided && !task ? <span>Not created</span> : null}
            </span>
          </span>
        );
        return (
          <li key={index} className="flex items-start gap-2.5 px-3 py-2">
            {decided ? (
              task ? (
                <StatusIcon status={task.status} title className="mt-0.5 shrink-0" />
              ) : (
                <span className="mt-0.5 size-4 shrink-0" aria-hidden />
              )
            ) : (
              <input
                type="checkbox"
                checked={ticked}
                onChange={() => onToggle?.(number)}
                disabled={!onToggle}
                aria-label={`Include step ${number}: ${step.title}`}
                className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
              />
            )}
            <span className="w-4 shrink-0 pt-px font-mono text-2xs text-fg-4">{number}</span>
            {body}
            {task ? (
              <Link
                href={href(`/tasks?task=${task.number}`)}
                className="shrink-0 font-mono text-2xs text-fg-3 hover:text-fg"
              >
                #{task.number}
              </Link>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
