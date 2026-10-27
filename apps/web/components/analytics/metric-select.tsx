'use client';

import type { MetricDefinitionDto } from '@luaflow/contracts';
import { useId } from 'react';
import { ControlField } from '@/components/analytics/date-range-select';
import { SourceBadge } from '@/components/analytics/provenance';
import { Select } from '@/components/ui/field';
import { SOURCE_LABEL, groupMetrics } from '@/lib/analytics-format';

/**
 * Metric picker grouped by metric group. A native select keeps it keyboard and screen-reader
 * friendly; each option names its source, and the chosen metric's source shows as a badge.
 */
export function MetricSelect({
  metrics,
  value,
  onChange,
  label = 'Metric',
  className = 'w-80 max-w-full',
}: {
  metrics: MetricDefinitionDto[];
  value: string;
  onChange: (metric: MetricDefinitionDto) => void;
  label?: string;
  className?: string;
}) {
  const id = useId();
  const selected = metrics.find((m) => m.id === value);
  return (
    <ControlField label={label} htmlFor={id} className={className}>
      <span className="flex items-center gap-2">
        <Select
          id={id}
          value={value}
          className="min-w-0 flex-1"
          onChange={(event) => {
            const metric = metrics.find((m) => m.id === event.target.value);
            if (metric) onChange(metric);
          }}
        >
          {selected ? null : <option value={value}>Choose a metric</option>}
          {groupMetrics(metrics).map((group) => (
            <optgroup key={group.group} label={group.label}>
              {group.metrics.map((metric) => (
                <option key={metric.id} value={metric.id}>
                  {metric.label} · {SOURCE_LABEL[metric.source]}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
        {selected ? <SourceBadge source={selected.source} /> : null}
      </span>
    </ControlField>
  );
}
