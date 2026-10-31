'use client';

import type { LucideIcon } from 'lucide-react';
import { ToggleGroup as RadixToggleGroup } from 'radix-ui';
import { cn } from '@/lib/cn';

export interface ToggleOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  /** Longer text for the tooltip and screen readers, e.g. "Last 28 days". */
  title?: string;
  disabled?: boolean;
}

/**
 * A segmented single choice for in-page switches (metric, view, range). One tab stop; arrow keys
 * move between options (roving focus). A choice cannot be cleared by pressing it again.
 */
export function ToggleGroup<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'sm',
  iconOnly = false,
  className,
}: {
  options: readonly ToggleOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name for the group. */
  label: string;
  size?: 'xs' | 'sm' | 'md';
  /** Show only icons; labels stay as accessible names. */
  iconOnly?: boolean;
  className?: string;
}) {
  return (
    <RadixToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(next) => {
        const option = options.find((o) => o.value === next);
        if (option) {
          onChange(option.value);
        }
      }}
      aria-label={label}
      loop
      className={cn(
        'inline-flex max-w-full shrink-0 items-center gap-px overflow-x-auto rounded-md bg-bg-subtle p-0.5 hairline',
        className,
      )}
    >
      {options.map((option) => {
        const Icon = option.icon;
        return (
          <RadixToggleGroup.Item
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            title={option.title}
            aria-label={iconOnly || option.title ? (option.title ?? option.label) : undefined}
            className={cn(
              'inline-flex items-center justify-center gap-1 rounded-[5px] font-medium text-fg-3 transition-colors outline-none',
              'hover:text-fg focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40',
              'data-[state=on]:bg-surface-3 data-[state=on]:text-fg data-[state=on]:shadow-panel',
              size === 'xs'
                ? 'h-5 px-1.5 text-2xs'
                : size === 'md'
                  ? 'h-8 px-3 text-sm'
                  : 'h-6 px-2 text-xs',
            )}
          >
            {Icon ? <Icon aria-hidden className="size-3.5" /> : null}
            {iconOnly && Icon ? null : option.label}
          </RadixToggleGroup.Item>
        );
      })}
    </RadixToggleGroup.Root>
  );
}
