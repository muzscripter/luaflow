'use client';

import type { AcceptTaskDraftRequest, PlanDoc, PlanTask, TaskDraftDto } from '@luaflow/contracts';
import { FileText } from 'lucide-react';
import { useState } from 'react';
import { DocCard } from '@/components/library/doc-card';
import { Input, Select } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { DOC_KIND_LABEL } from '@/lib/docs';
import { useWorkLookups } from './task-parts';

/*
 * What a person changes on an AI plan before accepting it: steps left out, step titles reworded,
 * who does each step (or nobody), and which of the plan's docs to keep. Nothing is saved until
 * they accept; the server checks every pick again.
 */

export interface PlanReview {
  skipped: number[];
  /** Step → member id, or null for "nobody". Steps not here keep the plan's suggestion. */
  assignees: Record<number, string | null>;
  noAssign: boolean;
  titles: Record<number, string>;
  skippedDocs: number[];
  editing: boolean;
}

const EMPTY: PlanReview = {
  skipped: [],
  assignees: {},
  noAssign: false,
  titles: {},
  skippedDocs: [],
  editing: false,
};

/** Review state for every draft on screen, keyed by draft id. */
export function usePlanReviews() {
  const [all, setAll] = useState<Record<string, PlanReview>>({});
  const of = (draftId: string) => all[draftId] ?? EMPTY;
  const change = (draftId: string, patch: (review: PlanReview) => Partial<PlanReview>) =>
    setAll((current) => {
      const review = current[draftId] ?? EMPTY;
      return { ...current, [draftId]: { ...review, ...patch(review) } };
    });
  return { of, change };
}

export function toggled(list: number[], value: number) {
  return list.includes(value) ? list.filter((n) => n !== value) : [...list, value];
}

/** The docs a plan offers, or none. */
export function planDocs(draft: TaskDraftDto): PlanDoc[] {
  const payload = draft.payload;
  if (!payload || payload.kind === 'TASK_UPDATE') return [];
  return payload.plan.docs ?? [];
}

/** The accept request for a plan, with only what the person changed. */
export function acceptRequest(
  draft: TaskDraftDto,
  tasks: readonly PlanTask[],
  chosen: number[],
  review: PlanReview,
): AcceptTaskDraftRequest {
  const request: AcceptTaskDraftRequest = {};
  if (chosen.length < tasks.length) request.steps = chosen;
  const docs = planDocs(draft);
  if (docs.length > 0 && review.skippedDocs.length > 0) {
    request.docs = docs.map((_, index) => index + 1).filter((n) => !review.skippedDocs.includes(n));
  }
  if (review.noAssign) request.assign = 'NONE';
  const assignees = Object.entries(review.assignees)
    .map(([step, assigneeId]) => ({ step: Number(step), assigneeId }))
    .filter((item) => chosen.includes(item.step));
  if (assignees.length > 0 && !review.noAssign) request.assignees = assignees;
  const titles = Object.entries(review.titles)
    .map(([step, title]) => ({ step: Number(step), title: title.trim() }))
    .filter(
      (item) =>
        chosen.includes(item.step) &&
        item.title.length > 0 &&
        item.title !== tasks[item.step - 1]?.title,
    );
  if (titles.length > 0) request.titles = titles;
  return request;
}

/** A step title as an input while the plan is being edited. */
export function StepTitleInput({
  step,
  title,
  value,
  onChange,
}: {
  step: number;
  title: string;
  value: string | undefined;
  onChange: (title: string) => void;
}) {
  return (
    <Input
      aria-label={`Title of step ${step}`}
      value={value ?? title}
      maxLength={200}
      onChange={(event) => onChange(event.target.value)}
      className="h-7 text-xs"
    />
  );
}

const SUGGESTED = '__suggested';
const NOBODY = '__nobody';

/** Who does one step: the plan's suggestion, nobody, or any member. */
export function StepAssignee({
  step,
  suggested,
  value,
  noAssign,
  onChange,
}: {
  step: number;
  suggested: string | undefined;
  /** undefined keeps the suggestion. */
  value: string | null | undefined;
  noAssign: boolean;
  onChange: (assigneeId: string | null | undefined) => void;
}) {
  const lookups = useWorkLookups();
  const suggestedName = suggested
    ? (lookups.members.find((m) => m.userId === suggested)?.displayName ?? 'A member')
    : null;
  const current = noAssign ? NOBODY : value === undefined ? SUGGESTED : (value ?? NOBODY);
  return (
    <span className="mt-1 flex items-center gap-1.5 text-2xs text-fg-3">
      <span>Assignee</span>
      <Select
        aria-label={`Assignee for step ${step}`}
        value={current}
        disabled={noAssign}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next === SUGGESTED ? undefined : next === NOBODY ? null : next);
        }}
        className="[&_.field-select]:h-6 [&_.field-select]:py-0 [&_.field-select]:text-2xs"
      >
        <option value={SUGGESTED}>
          {suggestedName ? `Suggested: ${suggestedName}` : 'No suggestion'}
        </option>
        <option value={NOBODY}>Nobody</option>
        {lookups.members
          .filter((member) => member.userId !== suggested)
          .map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.displayName}
            </option>
          ))}
      </Select>
    </span>
  );
}

/**
 * The docs that come with a plan, usually the update spec. Before accepting, each can be kept or
 * skipped and read in full as plain text; afterwards they are cards that open the saved doc.
 */
export function PlanDocsReview({
  draft,
  skipped,
  onToggle,
}: {
  draft: TaskDraftDto;
  skipped: number[];
  onToggle: ((doc: number) => void) | undefined;
}) {
  const docs = planDocs(draft);
  if (draft.status !== 'PENDING') {
    if (draft.createdDocs.length === 0) return null;
    return (
      <div className="mt-2 space-y-1.5">
        <p className="text-2xs text-fg-3">Saved to the Library</p>
        {draft.createdDocs.map((doc) => (
          <DocCard
            key={doc.id}
            doc={{ ...doc, kind: doc.kind as keyof typeof DOC_KIND_LABEL, excerpt: '' }}
          />
        ))}
      </div>
    );
  }
  if (docs.length === 0) return null;
  return (
    <div className="mt-2 space-y-1.5">
      <p className="text-2xs text-fg-3">
        {docs.length === 1 ? 'Comes with a doc' : `Comes with ${docs.length} docs`}, saved to the
        Library when you accept
      </p>
      {docs.map((doc, index) => {
        const number = index + 1;
        const kept = !skipped.includes(number);
        return (
          <details key={number} className="group rounded-md bg-bg-subtle hairline">
            <summary className="flex cursor-pointer list-none items-start gap-2.5 px-3 py-2">
              <input
                type="checkbox"
                checked={kept}
                disabled={!onToggle}
                onChange={() => onToggle?.(number)}
                onClick={(event) => event.stopPropagation()}
                aria-label={`Keep the doc ${doc.title}`}
                className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]"
              />
              <FileText className="mt-0.5 size-3.5 shrink-0 text-fg-3" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className={cn('block text-xs', kept ? 'text-fg' : 'text-fg-3 line-through')}>
                  {doc.title}
                </span>
                <span className="block text-2xs text-fg-3">
                  {DOC_KIND_LABEL[doc.kind]} · <span className="group-open:hidden">Preview</span>
                  <span className="hidden group-open:inline">Hide</span>
                </span>
              </span>
            </summary>
            <div className="max-h-64 overflow-y-auto border-t border-line px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap text-fg-2">
              {doc.body}
            </div>
          </details>
        );
      })}
    </div>
  );
}
