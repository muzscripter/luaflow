'use client';

import { cn } from '@/lib/cn';

/** A row of pressed/unpressed filter buttons, styled like the findings status filter. */
export function PillGroup<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string; count?: number | undefined }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs transition-colors',
            value === option.value
              ? 'bg-surface-3 text-fg hairline'
              : 'text-fg-3 hover:bg-surface-2 hover:text-fg',
          )}
        >
          {option.label}
          {option.count !== undefined ? (
            <span className="font-mono text-2xs text-fg-3 tabular-nums">{option.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
