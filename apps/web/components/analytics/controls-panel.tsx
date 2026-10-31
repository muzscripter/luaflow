'use client';

import type { AnalyticsQuery } from '@luaflow/contracts';
import { ChevronRight, Plus, X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { SPLIT_LABEL } from '@/components/analytics/split-select';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';

type Filter = AnalyticsQuery['filters'][number];

const FILTER_DIMENSIONS: Filter['dimension'][] = ['platform', 'country', 'build', 'place_version'];
export const MAX_FILTERS = 5;

/**
 * The "Controls" panel: a collapsible box with collapsible sections such as Triggers and Global
 * filters. Built on details/summary so it opens with the keyboard and keeps its state natively.
 */
export function ControlsPanel({
  sections,
  defaultOpen = false,
}: {
  sections: { id: string; title: string; count?: number; content: ReactNode }[];
  defaultOpen?: boolean;
}) {
  return (
    <details open={defaultOpen} className="group/controls rounded-lg bg-surface hairline">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm text-fg-2 hover:text-fg">
        <ChevronRight
          aria-hidden
          className="size-4 text-fg-3 transition-transform group-open/controls:rotate-90"
        />
        Controls
      </summary>
      <div className="divide-y divide-line border-t border-line">
        {sections.map((section) => (
          <details key={section.id} open className="group/section">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium text-fg-2 hover:text-fg">
              <ChevronRight
                aria-hidden
                className="size-3.5 text-fg-3 transition-transform group-open/section:rotate-90"
              />
              {section.title}
              {section.count ? (
                <span className="rounded-sm bg-accent/[0.15] px-1 font-mono text-2xs text-fg tabular-nums">
                  {section.count}
                </span>
              ) : null}
            </summary>
            <div className="px-3 pt-1 pb-3">{section.content}</div>
          </details>
        ))}
      </div>
    </details>
  );
}

/** Include or exclude values of a dimension; AND across rows. */
export function FiltersEditor({
  filters,
  onChange,
}: {
  filters: Filter[];
  onChange: (filters: Filter[]) => void;
}) {
  const id = useId();
  const update = (index: number, patch: Partial<Filter>) =>
    onChange(filters.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  return (
    <div className="space-y-2">
      {filters.length === 0 ? (
        <p className="text-xs text-fg-3">No filters: every player counts.</p>
      ) : null}
      {filters.map((filter, index) => (
        <div
          // Remount when a row's content shifts, so the uncontrolled values input stays in step.
          key={`${index}:${filter.values.join(',')}`}
          className="flex flex-wrap items-center gap-2 [&_input]:h-8 [&_input]:text-xs [&_.field-select]:h-8 [&_.field-select]:text-xs"
        >
          <Select
            aria-label={`Filter ${index + 1} dimension`}
            value={filter.dimension}
            className="w-36"
            onChange={(event) =>
              update(index, { dimension: event.target.value as Filter['dimension'] })
            }
          >
            {FILTER_DIMENSIONS.map((d) => (
              <option key={d} value={d}>
                {SPLIT_LABEL[d]}
              </option>
            ))}
          </Select>
          <Select
            aria-label={`Filter ${index + 1} operator`}
            value={filter.op}
            className="w-28"
            onChange={(event) => update(index, { op: event.target.value as Filter['op'] })}
          >
            <option value="in">is any of</option>
            <option value="not_in">is none of</option>
          </Select>
          <Input
            id={`${id}-${index}`}
            aria-label={`Filter ${index + 1} values, comma separated`}
            placeholder="mobile, console"
            className="w-48 min-w-0 flex-1"
            defaultValue={filter.values.join(', ')}
            onBlur={(event) =>
              update(index, {
                values: event.target.value
                  .split(',')
                  .map((v) => v.trim())
                  .filter(Boolean)
                  .slice(0, 20),
              })
            }
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Remove filter ${index + 1}`}
            onClick={() => onChange(filters.filter((_, i) => i !== index))}
          >
            <X aria-hidden />
          </Button>
        </div>
      ))}
      <Button
        variant="ghost"
        size="sm"
        disabled={filters.length >= MAX_FILTERS}
        onClick={() => onChange([...filters, { dimension: 'platform', op: 'in', values: [] }])}
      >
        <Plus aria-hidden />
        Add filter
      </Button>
    </div>
  );
}

/** Filters with no values yet are left out of the query instead of failing validation. */
export const usableFilters = (filters: Filter[]) => filters.filter((f) => f.values.length > 0);
