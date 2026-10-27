'use client';

import { useId } from 'react';
import { ControlField } from '@/components/analytics/date-range-select';
import { Select } from '@/components/ui/field';

export const SPLIT_LABEL: Record<string, string> = {
  none: 'No split',
  platform: 'Platform',
  country: 'Country',
  build: 'Build',
  place_version: 'Place version',
};

/** Split by a dimension; only the ones the metric (or route) supports are offered. */
export function SplitSelect<T extends string>({
  value,
  options,
  onChange,
  label = 'Split by',
}: {
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  label?: string;
}) {
  const id = useId();
  return (
    <ControlField label={label} htmlFor={id} className="w-36">
      <Select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {SPLIT_LABEL[option] ?? option}
          </option>
        ))}
      </Select>
    </ControlField>
  );
}
