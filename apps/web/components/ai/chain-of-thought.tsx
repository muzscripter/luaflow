'use client';

import { ChevronDown, ListTree, type LucideIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * What an AI run looked at, step by step, folded away under one line. After the Chain of Thought
 * pattern in Vercel's AI Elements (https://elements.ai-sdk.dev, Apache-2.0), rebuilt on our tokens.
 * Steps must come from what the run really did (its recorded inputs), never made-up reasoning, so
 * the header says "steps", not "thoughts", and nothing here is the model's hidden reasoning.
 */

export interface ThoughtStep {
  icon: LucideIcon;
  label: ReactNode;
  description?: ReactNode;
  status?: 'complete' | 'active' | 'pending';
}

export function ChainOfThought({
  title = 'How this answer was made',
  steps,
  defaultOpen = false,
  className,
}: {
  title?: ReactNode;
  steps: ThoughtStep[];
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className={cn('text-sm', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 text-left text-fg-3 transition-colors hover:text-fg-2"
      >
        <ListTree aria-hidden className="size-4" />
        <span className="flex-1">{title}</span>
        <ChevronDown
          aria-hidden
          className={cn('size-4 transition-transform', open && 'rotate-180')}
        />
      </button>
      <div
        id={id}
        className={cn(
          'grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none',
          open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <ol className="min-h-0 overflow-hidden" aria-hidden={!open}>
          {steps.map((step, index) => {
            const Icon = step.icon;
            const last = index === steps.length - 1;
            return (
              <li key={index} className="flex gap-2.5 pt-3">
                <div className="relative mt-0.5 flex flex-col items-center">
                  <Icon
                    aria-hidden
                    className={cn(
                      'size-4',
                      step.status === 'active'
                        ? 'text-fg'
                        : step.status === 'pending'
                          ? 'text-fg-3/50'
                          : 'text-fg-3',
                    )}
                  />
                  {last ? null : (
                    <span aria-hidden className="absolute top-6 -bottom-3 w-px bg-line" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className={cn(step.status === 'pending' ? 'text-fg-3' : 'text-fg-2')}>
                    {step.label}
                  </p>
                  {step.description ? (
                    <p className="mt-0.5 text-xs text-fg-3">{step.description}</p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
