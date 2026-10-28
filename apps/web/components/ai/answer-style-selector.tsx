'use client';

import type { AgentToneDto } from '@luaflow/contracts';
import { BookOpen, Check, ChevronDown, FlaskConical, GraduationCap, Sparkles } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { cn } from '@/lib/cn';

/*
 * How Brain writes answers for this member. Persisted on member preferences (agent.tone).
 * Tools and citations stay the same; only the writing style changes.
 */

export const ANSWER_STYLES: {
  value: AgentToneDto;
  label: string;
  detail: string;
  icon: typeof Sparkles;
}[] = [
  {
    value: 'UNDERSTANDING',
    label: 'Understanding',
    detail: 'Very simple words; easy for someone new',
    icon: Sparkles,
  },
  {
    value: 'PROFESSIONAL',
    label: 'Professional',
    detail: 'Concise and direct — the default',
    icon: BookOpen,
  },
  {
    value: 'SCIENTIST',
    label: 'Scientist',
    detail: 'Stats, confidence, methods, and sources',
    icon: FlaskConical,
  },
  {
    value: 'LEARNING',
    label: 'Learning',
    detail: 'Teaches why, step by step',
    icon: GraduationCap,
  },
];

export function AnswerStyleSelector({
  value,
  onChange,
  disabled,
  className,
}: {
  value: AgentToneDto;
  onChange: (style: AgentToneDto) => void;
  disabled?: boolean;
  className?: string;
}) {
  const current = ANSWER_STYLES.find((option) => option.value === value) ?? ANSWER_STYLES[1]!;
  const Icon = current.icon;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        disabled={disabled}
        aria-label={`Answer style: ${current.label}`}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-fg-2 hover:bg-surface-2 hover:text-fg disabled:hover:bg-transparent',
          className,
        )}
      >
        <Icon aria-hidden className="size-3.5 text-fg-3" />
        <span className="truncate">{current.label}</span>
        <ChevronDown aria-hidden className="size-3 text-fg-3" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="z-50 w-72 rounded-lg bg-surface-2 p-1 shadow-pop data-[state=open]:animate-fade-up"
        >
          <DropdownMenu.Label className="px-2 pt-1.5 pb-1 text-2xs font-medium text-fg-3">
            Answer style
          </DropdownMenu.Label>
          {ANSWER_STYLES.map((option) => {
            const OptionIcon = option.icon;
            return (
              <DropdownMenu.Item
                key={option.value}
                onSelect={() => onChange(option.value)}
                className="flex cursor-default items-start gap-2.5 rounded-md px-2 py-2 outline-none data-[highlighted]:bg-surface-3"
              >
                <OptionIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-fg-3" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-fg">{option.label}</span>
                  <span className="mt-0.5 block text-2xs text-fg-3">{option.detail}</span>
                </span>
                {option.value === current.value ? (
                  <Check aria-label="Selected" className="mt-1 size-3.5 text-fg-2" />
                ) : (
                  <span className="size-3.5" aria-hidden />
                )}
              </DropdownMenu.Item>
            );
          })}
          <p className="mt-1 border-t border-line px-2 pt-2 pb-1.5 text-2xs text-fg-4">
            Same data and citations in every mode. Saved for you in this studio.
          </p>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
