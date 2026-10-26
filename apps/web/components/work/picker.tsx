'use client';

import { Check } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface PickerOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  hint?: string;
}

/**
 * A compact menu for one task property. The trigger shows the current value; without
 * `onChange` it renders as plain text so read-only members see the same layout.
 */
export function Picker<T extends string>({
  value,
  options,
  onChange,
  label,
  trigger,
  align = 'start',
  className,
}: {
  value: T;
  options: PickerOption<T>[];
  onChange?: ((value: T) => void) | undefined;
  /** Accessible name, e.g. "Change status". */
  label: string;
  trigger: ReactNode;
  align?: 'start' | 'end';
  className?: string;
}) {
  if (!onChange) {
    return <span className={cn('inline-flex items-center gap-2', className)}>{trigger}</span>;
  }
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={label}
        className={cn(
          'inline-flex min-w-0 items-center gap-2 rounded-md text-left outline-none hover:bg-surface-3 focus-visible:shadow-[inset_0_0_0_1px_var(--color-accent)] data-[state=open]:bg-surface-3',
          className,
        )}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {trigger}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={4}
          onClick={(event) => event.stopPropagation()}
          className="z-50 max-h-80 min-w-48 overflow-y-auto rounded-md bg-surface-2 p-1 shadow-[0_12px_32px_rgb(0_0_0/0.5)] hairline"
        >
          {options.map((option) => (
            <DropdownMenu.Item
              key={option.value}
              onSelect={() => {
                if (option.value !== value) onChange(option.value);
              }}
              className="flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-surface-3"
            >
              {option.icon ?? null}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.hint ? <span className="text-xs text-fg-3">{option.hint}</span> : null}
              <Check
                aria-hidden
                className={cn('size-3.5 text-fg-2', option.value !== value && 'invisible')}
              />
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
