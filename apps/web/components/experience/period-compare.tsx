'use client';

import { useMemo, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DashCard, VerdictChip } from '@/components/dash';
import { Input, Select } from '@/components/ui/field';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { cn } from '@/lib/cn';
import { latestDay, shiftDay } from '@/lib/game-metrics';
import { formatMetric } from '@/lib/insights';
import {
  afterUpdate,
  compareHeadline,
  comparePeriods,
  type CompareRow,
  type Window,
} from '@/lib/period-compare';
import { useReleases } from '@/lib/work';
import { useExperience } from './experience-context';
import { useGameInsights } from './game-metrics';

type Mode = 'dates' | 'updates';

/**
 * "What changed between two dates" and "Update vs update" in one card: the same numbers over
 * two windows, side by side, with one sentence on top. Only days Roblox reported count.
 */
export function PeriodCompare() {
  const [mode, setMode] = useState<Mode>('dates');
  return (
    <DashCard
      title="Compare"
      description="Two date ranges, or the week after two updates"
      actions={
        <SegmentedTabs
          label="Compare"
          value={mode}
          onChange={setMode}
          tabs={[
            { value: 'dates', label: 'Two dates' },
            { value: 'updates', label: 'Update vs update' },
          ]}
        />
      }
      padding="none"
    >
      {mode === 'dates' ? <DateCompare /> : <UpdateCompare />}
    </DashCard>
  );
}

function DateCompare() {
  const { data } = useGameInsights();
  const end = data ? latestDay(data.metrics) : undefined;
  const [a, setA] = useState<Window | null>(null);
  const [b, setB] = useState<Window | null>(null);
  // Defaults: the last 7 days against the 7 before them.
  const last = end ?? new Date().toISOString().slice(0, 10);
  const wb = b ?? { from: shiftDay(last, -6), to: last };
  const wa = a ?? { from: shiftDay(last, -13), to: shiftDay(last, -7) };
  const rows = useMemo(() => (data ? comparePeriods(data.metrics, wa, wb) : []), [data, wa, wb]);
  return (
    <>
      <div className="grid gap-3 border-b border-line px-3 py-2.5 sm:grid-cols-2">
        <RangeInput label="Before" value={wa} onChange={setA} />
        <RangeInput label="After" value={wb} onChange={setB} />
      </div>
      <CompareTable rows={rows} names={{ a: 'before', b: 'after' }} />
    </>
  );
}

function RangeInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Window;
  onChange: (w: Window) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-xs text-fg-3">{label}</legend>
      <div className="flex items-center gap-1.5">
        <Input
          type="date"
          aria-label={`${label} from`}
          value={value.from}
          max={value.to}
          onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })}
        />
        <span className="text-xs text-fg-3">to</span>
        <Input
          type="date"
          aria-label={`${label} to`}
          value={value.to}
          min={value.from}
          onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
        />
      </div>
    </fieldset>
  );
}

function UpdateCompare() {
  const { org } = useOrg();
  const { project } = useExperience();
  const { data } = useGameInsights();
  const releases = useReleases(org.id).data ?? [];
  const shipped = releases
    .filter((r) => r.releasedAt && (r.projectId === null || r.projectId === project.id))
    .sort((x, y) => y.releasedAt!.localeCompare(x.releasedAt!));
  const [aId, setAId] = useState<string | null>(null);
  const [bId, setBId] = useState<string | null>(null);
  const b = shipped.find((r) => r.id === bId) ?? shipped[0];
  const a = shipped.find((r) => r.id === aId) ?? shipped.find((r) => r.id !== b?.id);
  const rows = useMemo(
    () =>
      data && a && b
        ? comparePeriods(data.metrics, afterUpdate(a.releasedAt!), afterUpdate(b.releasedAt!))
        : [],
    [data, a, b],
  );
  if (shipped.length < 2) {
    return (
      <p className="px-3 py-4 text-sm text-fg-2">
        Mark at least two updates as shipped on Updates, and this compares the week after each.
      </p>
    );
  }
  const options = shipped.map((r) => (
    <option key={r.id} value={r.id}>
      {r.name} ({r.releasedAt!.slice(0, 10)})
    </option>
  ));
  return (
    <>
      <div className="grid gap-3 border-b border-line px-3 py-2.5 sm:grid-cols-2">
        <label className="min-w-0 text-xs text-fg-3">
          <span className="mb-1 block">Update A</span>
          <Select value={a?.id} onChange={(e) => setAId(e.target.value)} aria-label="Update A">
            {options}
          </Select>
        </label>
        <label className="min-w-0 text-xs text-fg-3">
          <span className="mb-1 block">Update B</span>
          <Select value={b?.id} onChange={(e) => setBId(e.target.value)} aria-label="Update B">
            {options}
          </Select>
        </label>
      </div>
      <p className="border-b border-line px-3 py-2 text-2xs text-fg-3">
        Each side is the 7 days after that update shipped. Coming back the next day and a week later
        count the players who joined in those days.
      </p>
      <CompareTable rows={rows} names={{ a: a?.name ?? 'A', b: b?.name ?? 'B' }} />
    </>
  );
}

const DIRECTION = {
  better: { verdict: 'good', label: 'Better' },
  worse: { verdict: 'fix', label: 'Worse' },
  level: { verdict: 'unknown', label: 'About level' },
} as const;

function CompareTable({ rows, names }: { rows: CompareRow[]; names: { a: string; b: string } }) {
  if (rows.length === 0) {
    return <p className="px-3 py-4 text-sm text-fg-2">No Roblox numbers for this game yet.</p>;
  }
  return (
    <>
      <p className="border-b border-line px-3 py-2.5 text-sm text-fg">
        {compareHeadline(rows, names)}
      </p>
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li
            key={row.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_7.5rem]"
          >
            <span className="truncate text-[13px] font-medium text-fg">{row.label}</span>
            <span className="text-right text-xs text-fg-3 tabular-nums sm:order-none">
              {formatMetric(row.unit, row.a)}
            </span>
            <span className="text-xs text-fg tabular-nums sm:text-right">
              {formatMetric(row.unit, row.b)}
              {row.change !== null ? (
                <span
                  className={cn(
                    'ml-1.5',
                    row.direction === 'better' && 'text-ok',
                    row.direction === 'worse' && 'text-danger',
                    row.direction === 'level' && 'text-fg-3',
                  )}
                >
                  {row.change > 0 ? '+' : '−'}
                  {Math.abs(Math.round(row.change * 100))}%
                </span>
              ) : null}
            </span>
            <span className="justify-self-end">
              {row.direction ? (
                <VerdictChip
                  verdict={DIRECTION[row.direction].verdict}
                  label={DIRECTION[row.direction].label}
                />
              ) : (
                <VerdictChip verdict="unknown" label="Too few days" />
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
