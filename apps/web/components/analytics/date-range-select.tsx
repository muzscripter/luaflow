'use client';

import { useId, type ReactNode } from 'react';
import { Input, Label, Select } from '@/components/ui/field';
import {
  DATE_PRESETS,
  PRESET_LABEL,
  addDays,
  resolveRange,
  utcDay,
  type DatePreset,
  type DateRangeState,
} from '@/lib/analytics-format';
import { cn } from '@/lib/cn';

/** A labelled control in the controls row: small label above, compact control below. */
export function ControlField({
  label,
  htmlFor,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

/** One row of page controls that wraps on narrow screens. */
export function ControlsRow({ children }: { children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label="Controls"
      className="flex flex-wrap items-end gap-x-3 gap-y-3 [&_.field-select]:h-8 [&_.field-select]:text-xs [&_input]:h-8 [&_input]:text-xs"
    >
      {children}
    </div>
  );
}

/** Past 7 / 14 / 30 days or a custom UTC range, plus "Include current day". */
export function DateRangeSelect({
  value,
  onChange,
  allowToday = true,
}: {
  value: DateRangeState;
  onChange: (value: DateRangeState) => void;
  allowToday?: boolean;
}) {
  const id = useId();
  const today = utcDay();
  function setPreset(preset: DatePreset) {
    if (preset === 'custom') {
      // Start the custom range from what was showing.
      const current = resolveRange(value);
      onChange({ ...value, preset, from: current.from, to: current.to });
    } else {
      onChange({ ...value, preset });
    }
  }
  return (
    <>
      <ControlField label="Date range" htmlFor={`${id}-preset`} className="w-40">
        <Select
          id={`${id}-preset`}
          value={value.preset}
          onChange={(event) => setPreset(event.target.value as DatePreset)}
        >
          {DATE_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {PRESET_LABEL[preset]}
            </option>
          ))}
        </Select>
      </ControlField>
      {value.preset === 'custom' ? (
        <>
          <ControlField label="From" htmlFor={`${id}-from`} className="w-36">
            <Input
              id={`${id}-from`}
              type="date"
              value={value.from}
              min={addDays(today, -365)}
              max={value.to || today}
              onChange={(event) => onChange({ ...value, from: event.target.value })}
            />
          </ControlField>
          <ControlField label="To" htmlFor={`${id}-to`} className="w-36">
            <Input
              id={`${id}-to`}
              type="date"
              value={value.to}
              min={value.from}
              max={today}
              onChange={(event) => onChange({ ...value, to: event.target.value })}
            />
          </ControlField>
        </>
      ) : allowToday ? (
        <label className="flex h-8 cursor-pointer items-center gap-2 text-xs text-fg-2">
          <input
            type="checkbox"
            checked={value.includeToday}
            onChange={(event) => onChange({ ...value, includeToday: event.target.checked })}
            className="size-4 accent-[var(--color-accent)]"
          />
          Include current day
        </label>
      ) : null}
    </>
  );
}
