'use client';

import type { ChangeEvent, SelectHTMLAttributes } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { fieldControl } from './field-control';
import { flatSelectOptions, readSelectOptions } from './select-options';

type SelectValue = string | number | readonly string[];

function toValue(value: SelectValue | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value;
  const first = value[0];
  return first === undefined ? '' : String(first);
}

/**
 * Drop-in for `<select>` whose menu uses the same surface and text tokens as other menus.
 * The native popup ignores `color-scheme` on Linux and paints light option text on white.
 * A hidden select still submits with the form. Native `required` is ignored so the browser
 * never shows "Please select an item in the list" on the off-screen control — validate in the
 * form instead and pass `aria-invalid` when empty.
 */
export function Select({
  className,
  children,
  value,
  defaultValue,
  onChange,
  name,
  required: _required,
  disabled,
  id,
  form,
  autoFocus,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  'aria-errormessage': ariaErrorMessage,
  multiple: _multiple,
  size: _size,
  ..._rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  const hiddenRef = useRef<HTMLSelectElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const controlled = value !== undefined;
  const fallback = toValue(defaultValue);
  const groups = readSelectOptions(children);
  const options = flatSelectOptions(groups);
  const [inner, setInner] = useState(() => fallback ?? options[0]?.value ?? '');
  const selected = controlled ? (toValue(value) ?? '') : inner;
  const current = options.find((option) => option.value === selected);
  const label = current?.label ?? (selected || 'Select');
  const firstValue = options[0]?.value ?? '';
  const seeded = useRef(fallback !== undefined || options.length > 0);

  useEffect(() => {
    if (controlled || fallback !== undefined || seeded.current) return;
    if (!firstValue) return;
    seeded.current = true;
    setInner(firstValue);
  }, [controlled, fallback, firstValue]);

  useEffect(() => {
    if (controlled) return undefined;
    const formEl = hiddenRef.current?.form;
    if (!formEl) return undefined;
    const next = fallback ?? firstValue;
    const onReset = () => setInner(next);
    formEl.addEventListener('reset', onReset);
    return () => formEl.removeEventListener('reset', onReset);
  }, [controlled, fallback, firstValue]);

  useEffect(() => {
    if (!open) return;
    const selectedItem = menuRef.current?.querySelector('[data-selected="true"]');
    if (selectedItem instanceof HTMLElement) selectedItem.focus({ preventScroll: true });
  }, [open]);

  function pick(next: string) {
    if (!controlled) setInner(next);
    onChange?.({
      target: { value: next, name: name ?? '' },
      currentTarget: { value: next, name: name ?? '' },
    } as ChangeEvent<HTMLSelectElement>);
  }

  return (
    <span className={cn('relative block', className)}>
      <DropdownMenu.Root open={open} onOpenChange={setOpen}>
        <DropdownMenu.Trigger asChild disabled={disabled}>
          <button
            type="button"
            id={id}
            autoFocus={autoFocus}
            disabled={disabled}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            aria-describedby={ariaDescribedBy}
            aria-invalid={ariaInvalid}
            aria-errormessage={ariaErrorMessage}
            className={cn(
              fieldControl,
              'field-select inline-flex h-9 min-w-0 items-center pr-8 text-left',
            )}
          >
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            ref={menuRef}
            align="start"
            sideOffset={4}
            collisionPadding={8}
            className="z-[80] max-h-[min(16rem,var(--radix-dropdown-menu-content-available-height))] w-max min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[min(24rem,calc(100vw-1rem))] overflow-y-auto rounded-md bg-surface-2 p-1 text-fg shadow-pop hairline"
          >
            {groups.map((group, groupIndex) => (
              <DropdownMenu.Group key={group.label ?? `group-${groupIndex}`}>
                {group.label ? (
                  <DropdownMenu.Label className="px-2 pt-1.5 pb-1 text-2xs font-medium text-fg-3">
                    {group.label}
                  </DropdownMenu.Label>
                ) : null}
                {group.options.map((option, optionIndex) => (
                  <DropdownMenu.Item
                    key={`${groupIndex}-${optionIndex}`}
                    disabled={option.disabled}
                    data-selected={option.value === selected ? 'true' : undefined}
                    className={cn(
                      'flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm text-fg outline-none data-[disabled]:pointer-events-none data-[disabled]:text-fg-4',
                      option.value === selected
                        ? 'bg-accent/15 data-[highlighted]:bg-accent/25'
                        : 'data-[highlighted]:bg-surface-3',
                    )}
                    onSelect={() => pick(option.value)}
                  >
                    <span className="min-w-0 flex-1">{option.label}</span>
                    {option.value === selected ? (
                      <Check aria-hidden className="size-3.5 shrink-0 text-accent" />
                    ) : null}
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Group>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-fg-3"
      />
      <select
        ref={hiddenRef}
        name={name}
        form={form}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        value={selected}
        onChange={() => undefined}
      >
        {children}
      </select>
    </span>
  );
}
