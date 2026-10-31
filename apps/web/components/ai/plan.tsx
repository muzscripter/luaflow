'use client';

import type { TaskDraftDto, UpdateCategory } from '@luaflow/contracts';
import { ListChecks } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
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
  category?: UpdateCategory | undefined;
}

const SIZE_LABEL = { SMALL: 'Small', MEDIUM: 'Medium', LARGE: 'Large' } as const;

/** Patch-note words for the kind of work a step of a game update is. */
export const UPDATE_CATEGORY_LABEL: Record<UpdateCategory, string> = {
  CONTENT: 'New content',
  FEATURE: 'Feature',
  QOL: 'Quality of life',
  SETTINGS: 'Settings',
  BALANCE: 'Balance',
  FIX: 'Fix',
  CODES: 'Codes',
  EVENT: 'Event',
  PROMOTION: 'Promotion',
};

/** "6 steps: 3 small, 2 medium, 1 large. 2 depend on others." Only sizes the plan gave. */
export function planScope(steps: PlanStep[]): string {
  const sizes = (['SMALL', 'MEDIUM', 'LARGE'] as const)
    .map((size) => [size, steps.filter((step) => step.size === size).length] as const)
    .filter(([, count]) => count > 0)
    .map(([size, count]) => `${count} ${SIZE_LABEL[size].toLowerCase()}`);
  const linked = steps.filter((step) => (step.dependsOn ?? []).length > 0).length;
  return [
    `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${sizes.length ? `: ${sizes.join(', ')}` : ''}.`,
    linked > 0 ? `${linked} ${linked === 1 ? 'depends' : 'depend'} on others.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export type PlanState = 'review' | 'accepted' | 'dismissed';

const STATE_LABEL: Record<PlanState, { text: string; tone: string }> = {
  review: { text: 'Waiting for review', tone: 'text-accent' },
  accepted: { text: 'Accepted', tone: 'text-ok' },
  dismissed: { text: 'Dismissed', tone: 'text-fg-3' },
};

/**
 * A structured plan from an AI tool: what it is for, how big it is, its steps, and the review
 * controls. Nothing in it becomes real work until a person accepts it.
 */
export function Plan({
  kind,
  title,
  objective,
  meta,
  state,
  requester,
  children,
  actions,
  className,
}: {
  kind: ReactNode;
  title: ReactNode;
  objective?: ReactNode;
  /** Scope and dates, one line. */
  meta?: ReactNode;
  state: PlanState;
  /** Who proposed it and when. */
  requester?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  const s = STATE_LABEL[state];
  return (
    <article
      className={cn(
        'overflow-hidden rounded-lg bg-surface hairline shadow-panel',
        state === 'review' && 'gloss edge-lit',
        className,
      )}
    >
      <header className="px-3.5 pt-3">
        <p className="flex items-center gap-1.5 text-2xs text-fg-3">
          <ListChecks aria-hidden className="size-3.5" />
          <span className="min-w-0 flex-1 truncate">{kind}</span>
          <span className={s.tone}>{s.text}</span>
        </p>
        <h3 className="mt-1.5 text-sm font-medium text-fg">{title}</h3>
        {objective ? <p className="mt-1 text-xs text-fg-2">{objective}</p> : null}
        {meta ? <p className="mt-1 text-2xs text-fg-3">{meta}</p> : null}
      </header>
      <div className="px-3.5 pb-3">{children}</div>
      {actions || requester ? (
        <footer className="flex flex-wrap items-center gap-2 border-t border-line bg-bg-subtle/60 px-3.5 py-2">
          {requester ? (
            <p className="min-w-0 flex-1 truncate text-2xs text-fg-3">{requester}</p>
          ) : null}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </footer>
      ) : null}
    </article>
  );
}

export function PlanSteps({
  steps,
  selected,
  onToggle,
  created,
  decided,
  renderTitle,
  aside,
}: {
  steps: PlanStep[];
  /** 1-based step numbers ticked for accepting. */
  selected: number[];
  onToggle?: (step: number) => void;
  created: TaskDraftDto['createdTasks'];
  decided: boolean;
  /** Replaces a step's title, e.g. with an input while the plan is being edited. */
  renderTitle?: ((step: number, title: string) => ReactNode) | undefined;
  /** Extra controls under a step, e.g. who it is assigned to. */
  aside?: ((step: number) => ReactNode) | undefined;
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
              {renderTitle && !decided ? renderTitle(number, step.title) : step.title}
            </span>
            <span className="mt-0.5 flex flex-wrap gap-x-2 text-2xs text-fg-3">
              {step.category ? (
                <span className="font-medium text-fg-2">
                  {UPDATE_CATEGORY_LABEL[step.category]}
                </span>
              ) : null}
              {step.size ? <span>{SIZE_LABEL[step.size]}</span> : null}
              {waitsOn.length > 0 ? (
                <span className={cn(missing && 'text-status-warn')}>
                  After step {waitsOn.join(', ')}
                  {missing ? ', which is left out' : ''}
                </span>
              ) : null}
              {decided && !task ? <span>Not created</span> : null}
            </span>
            {aside && !decided && ticked ? aside(number) : null}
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
