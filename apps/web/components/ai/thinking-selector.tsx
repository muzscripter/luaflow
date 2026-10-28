'use client';

import type { ThinkingEffort } from '@luaflow/contracts';
import { Brain, Check, ChevronDown } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { cn } from '@/lib/cn';

/*
 * Adaptive thinking effort for models that support it. Maps 1:1 to the Messages API
 * `output_config.effort` (with `thinking: {type:'adaptive'}`). Hidden when the picked model
 * does not support thinking — never a decorative control.
 */

const OPTIONS: { value: ThinkingEffort; label: string; detail: string }[] = [
  { value: 'low', label: 'Quick', detail: 'Short answers, less deliberation' },
  { value: 'medium', label: 'Standard', detail: 'Default balance of depth and speed' },
  { value: 'high', label: 'Deep', detail: 'More thorough planning and checks' },
  { value: 'max', label: 'Maximum', detail: 'Slowest; fullest reasoning budget' },
];

export function ThinkingSelector({
  value,
  onChange,
  disabled,
  className,
}: {
  /** Null means server default (medium). */
  value: ThinkingEffort | null;
  onChange: (effort: ThinkingEffort | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const current = OPTIONS.find((option) => option.value === (value ?? 'medium')) ?? OPTIONS[1]!;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        disabled={disabled}
        aria-label={`Thinking: ${current.label}`}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-fg-2 hover:bg-surface-2 hover:text-fg disabled:hover:bg-transparent',
          className,
        )}
      >
        <Brain aria-hidden className="size-3.5 text-fg-3" />
        <span className="truncate">{current.label}</span>
        <ChevronDown aria-hidden className="size-3 text-fg-3" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="z-50 w-64 rounded-lg bg-surface-2 p-1 shadow-pop data-[state=open]:animate-fade-up"
        >
          <DropdownMenu.Label className="px-2 pt-1.5 pb-1 text-2xs font-medium text-fg-3">
            Thinking mode
          </DropdownMenu.Label>
          {OPTIONS.map((option) => (
            <DropdownMenu.Item
              key={option.value}
              onSelect={() => onChange(option.value === 'medium' ? null : option.value)}
              className="flex cursor-default items-start gap-2.5 rounded-md px-2 py-2 outline-none data-[highlighted]:bg-surface-3"
            >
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
          ))}
          <p className="mt-1 border-t border-line px-2 pt-2 pb-1.5 text-2xs text-fg-4">
            Sent to Claude as adaptive thinking effort. Only listed for models that support it.
          </p>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
