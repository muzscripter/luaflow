'use client';

import { Fragment, useId, useRef, useState, type ChangeEvent } from 'react';
import { cn } from '@/lib/cn';

type Props = {
  /** Characters per group, e.g. [3, 3] for a 6-digit code or [4, 4] for a Studio code. */
  groups: number[];
  /** Keeps only allowed characters and applies casing; the default keeps digits. */
  normalize?: (raw: string) => string;
  /** Controlled value, without separators. Leave out to let a form read it by `name`. */
  value?: string;
  onChange?: (value: string) => void;
  /** Called once every box is filled. */
  onComplete?: (value: string) => void;
  id?: string;
  name?: string;
  numeric?: boolean;
  autoFocus?: boolean;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  placeholder?: string;
  size?: 'md' | 'lg';
  'aria-label'?: string;
  'aria-describedby'?: string;
};

const digits = (raw: string) => raw.replace(/\D/g, '');

/**
 * A code split into boxes, after the Untitled UI verification-code layout. Underneath is one
 * ordinary input stretched over the boxes, so typing, pasting a whole code, the phone's
 * one-time-code autofill, form submission and screen readers all behave like a text field.
 */
export function CodeInput({
  groups,
  normalize = digits,
  value,
  onChange,
  onComplete,
  id,
  name,
  numeric = true,
  autoFocus,
  required,
  disabled,
  invalid,
  placeholder,
  size = 'lg',
  ...aria
}: Props) {
  const fallbackId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [own, setOwn] = useState('');
  const [focused, setFocused] = useState(false);
  const length = groups.reduce((sum, n) => sum + n, 0);
  const current = (value ?? own).slice(0, length);

  function change(event: ChangeEvent<HTMLInputElement>) {
    const next = normalize(event.target.value).slice(0, length);
    if (value === undefined) setOwn(next);
    onChange?.(next);
    if (next.length === length && current.length !== length) onComplete?.(next);
  }

  // Index of the box the caret is in: the first empty one, or the last when full.
  const active = Math.min(current.length, length - 1);
  let offset = 0;
  return (
    <div
      className={cn(
        'relative flex w-full items-center',
        size === 'lg' ? 'max-w-md gap-2 sm:gap-3' : 'max-w-lg gap-1.5 sm:gap-2',
      )}
      onMouseDown={(event) => {
        // Clicking any box puts the caret at the end, like the boxes were one field.
        event.preventDefault();
        input.current?.focus();
        const end = input.current?.value.length ?? 0;
        input.current?.setSelectionRange(end, end);
      }}
    >
      {groups.map((count, groupIndex) => {
        const start = offset;
        offset += count;
        return (
          <Fragment key={groupIndex}>
            {groupIndex > 0 ? (
              <span aria-hidden className="shrink-0 text-2xl font-medium text-fg-4 select-none">
                –
              </span>
            ) : null}
            <span
              className={cn('flex flex-1', size === 'lg' ? 'gap-2 sm:gap-3' : 'gap-1.5 sm:gap-2')}
            >
              {Array.from({ length: count }, (_, i) => {
                const index = start + i;
                const char = current[index];
                const isActive = focused && index === active && !disabled;
                return (
                  <span
                    key={index}
                    aria-hidden
                    className={cn(
                      'relative flex items-center justify-center rounded-lg bg-bg-subtle font-medium tabular-nums shadow-panel transition-[box-shadow,transform] duration-150 select-none',
                      // Boxes share the width, square, never wider than Untitled's 64px.
                      'aspect-square max-w-16 min-w-0 flex-1',
                      size === 'lg' ? 'text-3xl sm:text-4xl' : 'text-2xl',
                      char ? 'text-fg' : 'text-fg-4',
                      isActive &&
                        'shadow-[inset_0_0_0_1px_var(--color-accent),0_0_0_4px_color-mix(in_srgb,var(--color-accent)_20%,transparent)]',
                      invalid &&
                        'shadow-[inset_0_0_0_1px_var(--color-danger),0_0_0_4px_color-mix(in_srgb,var(--color-danger)_15%,transparent)]',
                      disabled && 'opacity-60',
                    )}
                  >
                    {char ?? placeholder?.[index] ?? ''}
                    {isActive && !char ? (
                      <span className="absolute h-1/2 w-px animate-pulse bg-fg" />
                    ) : null}
                  </span>
                );
              })}
            </span>
          </Fragment>
        );
      })}
      <input
        ref={input}
        id={id ?? fallbackId}
        name={name}
        value={current}
        onChange={change}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus={autoFocus}
        required={required}
        minLength={length}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        autoComplete="one-time-code"
        autoCapitalize="characters"
        spellCheck={false}
        inputMode={numeric ? 'numeric' : 'text'}
        maxLength={length}
        // Transparent text and caret: the boxes draw both. The input still owns focus and selection.
        className="absolute inset-0 size-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent"
        {...aria}
      />
    </div>
  );
}
