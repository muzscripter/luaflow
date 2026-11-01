'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { cn } from '@/lib/cn';
import type { AnswerTone, HomeAnswer, HomeQuestionId } from '@/lib/home-questions';

const DOT: Record<AnswerTone, string> = {
  ok: 'bg-status-done',
  warn: 'bg-status-warn',
  danger: 'bg-status-overdue',
  neutral: 'bg-fg-4',
};

const TONE_TEXT: Record<AnswerTone, string> = {
  ok: 'Good. ',
  warn: 'Needs a look. ',
  danger: 'Urgent. ',
  neutral: '',
};

function readOpen(key: string): boolean | null {
  try {
    const saved = window.localStorage.getItem(key);
    return saved === '1' ? true : saved === '0' ? false : null;
  } catch {
    return null;
  }
}

function writeOpen(key: string, open: boolean): void {
  try {
    window.localStorage.setItem(key, open ? '1' : '0');
  } catch {
    // A convenience; losing it is fine.
  }
}

/**
 * One Home question: the question, a one-line plain answer with a status dot, and the cards
 * that back it up behind "Show more". Open or closed is remembered on this browser; `forceOpen`
 * (a link to one of its cards) opens it and scrolls it into view.
 */
export function QuestionSection({
  id,
  title,
  answer,
  action,
  forceOpen,
  hasDetails,
  children,
}: {
  id: HomeQuestionId;
  title: string;
  answer: HomeAnswer;
  /** A link shown next to the answer, always visible. */
  action?: ReactNode;
  forceOpen?: boolean;
  /** False when every card under it is hidden: no "Show more" then. */
  hasDetails: boolean;
  children: ReactNode;
}) {
  const { org } = useOrg();
  const key = `lf:home-question:${org.id}:${id}`;
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  useEffect(() => {
    const saved = readOpen(key);
    if (saved !== null) setOpen(saved);
  }, [key]);

  useEffect(() => {
    if (!forceOpen) return;
    setOpen(true);
    document.getElementById(`q-${id}`)?.scrollIntoView({ block: 'start' });
  }, [forceOpen, id]);

  const toggle = () =>
    setOpen((value) => {
      writeOpen(key, !value);
      return !value;
    });

  const shown = open && hasDetails;
  return (
    <section
      id={`q-${id}`}
      aria-labelledby={`q-${id}-title`}
      className="scroll-mt-20 rounded-lg bg-surface hairline"
    >
      <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden
            className={cn('mt-[7px] size-2 shrink-0 rounded-full', DOT[answer.tone])}
          />
          <div className="min-w-0">
            <h2 id={`q-${id}-title`} className="text-xs font-medium text-fg-3">
              {title}
            </h2>
            <p className="mt-0.5 text-sm text-pretty text-fg">
              <span className="sr-only">{TONE_TEXT[answer.tone]}</span>
              {answer.text}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3 pl-5 sm:pl-0">
          {action}
          {hasDetails ? (
            <button
              type="button"
              aria-expanded={shown}
              aria-controls={bodyId}
              onClick={toggle}
              className="inline-flex min-h-8 items-center gap-1 rounded-sm text-xs text-fg-2 hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            >
              {shown ? 'Show less' : 'Show more'}
              <ChevronDown
                aria-hidden
                className={cn('size-3.5 transition-transform duration-200', shown && 'rotate-180')}
              />
            </button>
          ) : null}
        </div>
      </div>
      <div id={bodyId} hidden={!shown} className="space-y-4 border-t border-line p-3 sm:p-4">
        {shown ? children : null}
      </div>
    </section>
  );
}
