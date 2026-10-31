'use client';

import type { FindingDto, SeverityDto } from '@luaflow/contracts';
import { Search, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { DialogOverlay } from '@/components/ui/dialog';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/components/states';
import { Select } from '@/components/ui/field';
import { SEVERITIES, SeverityBadge, severityLabel } from '@/components/ui/severity';
import { cn } from '@/lib/cn';
import { FindingDetail, StatusPill } from './finding-detail';

const RANK = Object.fromEntries(SEVERITIES.map((s, i) => [s, i])) as Record<SeverityDto, number>;

function useIsDesktop() {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return desktop;
}

export function FindingsExplorer({
  findings,
  onFindingChange,
  emptyTitle = 'No findings',
  emptyBody,
}: {
  findings: FindingDto[];
  onFindingChange?: (updated: FindingDto) => void;
  emptyTitle?: string;
  emptyBody?: React.ReactNode;
}) {
  const desktop = useIsDesktop();
  const [severity, setSeverity] = useState<SeverityDto | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const sorted = useMemo(
    () =>
      [...findings].sort(
        (a, b) =>
          RANK[a.severity] - RANK[b.severity] ||
          (a.scriptPath ?? '').localeCompare(b.scriptPath ?? '') ||
          (a.line ?? 0) - (b.line ?? 0),
      ),
    [findings],
  );
  const categories = useMemo(
    () => [...new Set(findings.map((f) => f.category))].sort(),
    [findings],
  );
  const counts = useMemo(() => {
    const result: Partial<Record<SeverityDto, number>> = {};
    for (const finding of findings) {
      result[finding.severity] = (result[finding.severity] ?? 0) + 1;
    }
    return result;
  }, [findings]);

  const needle = query.trim().toLowerCase();
  const visible = sorted.filter(
    (finding) =>
      (!severity || finding.severity === severity) &&
      (!category || finding.category === category) &&
      (!needle ||
        finding.title.toLowerCase().includes(needle) ||
        (finding.scriptPath ?? '').toLowerCase().includes(needle) ||
        finding.ruleId.includes(needle)),
  );
  const selected = visible.find((f) => f.id === selectedId) ?? (desktop ? visible[0] : undefined);

  if (findings.length === 0) {
    return <EmptyState title={emptyTitle}>{emptyBody}</EmptyState>;
  }

  return (
    <div className="overflow-hidden rounded-lg bg-surface hairline">
      <div className="flex flex-col gap-3 border-b border-line p-3 md:flex-row md:items-center">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by severity">
          <FilterChip active={!severity} onClick={() => setSeverity(null)}>
            All <span className="text-fg-3">{findings.length}</span>
          </FilterChip>
          {SEVERITIES.filter((s) => counts[s]).map((s) => (
            <FilterChip
              key={s}
              active={severity === s}
              onClick={() => setSeverity(severity === s ? null : s)}
            >
              {severityLabel(s)} <span className="text-fg-3">{counts[s]}</span>
            </FilterChip>
          ))}
        </div>
        <div className="flex flex-1 items-center gap-2 md:justify-end">
          {categories.length > 1 ? (
            <Select
              aria-label="Filter by category"
              value={category ?? ''}
              onChange={(event) => setCategory(event.target.value || null)}
              className="w-fit [&_.field-select]:h-7 [&_.field-select]:w-auto [&_.field-select]:px-2 [&_.field-select]:text-xs [&_.field-select]:text-fg-2 [&_.field-select]:capitalize"
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          ) : null}
          <label className="relative flex-1 md:max-w-56">
            <span className="sr-only">Search findings</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-fg-3"
              aria-hidden
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search title, script or rule"
              className="h-7 w-full rounded-md bg-bg-subtle pr-2 pl-7 text-xs text-fg hairline placeholder:text-fg-3 focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--color-accent)]"
            />
          </label>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ul
          className="max-h-[70vh] divide-y divide-line overflow-y-auto lg:border-r lg:border-line"
          aria-label="Findings"
        >
          {visible.length === 0 ? (
            <li className="p-6 text-center text-sm text-fg-3">No findings match these filters.</li>
          ) : null}
          {visible.map((finding) => {
            const active = selected?.id === finding.id;
            return (
              <li key={finding.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(finding.id);
                    if (!desktop) {
                      setSheetOpen(true);
                    }
                  }}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'block w-full px-4 py-3 text-left transition-colors hover:bg-surface-2',
                    active && 'bg-surface-2 shadow-[inset_2px_0_0_var(--color-fg)]',
                    (finding.status === 'FALSE_POSITIVE' || finding.status === 'ACCEPTED_RISK') &&
                      'opacity-60',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <SeverityBadge severity={finding.severity} />
                    <span className="min-w-0 truncate font-mono text-2xs text-fg-3">
                      {finding.scriptPath
                        ? `${finding.scriptPath.split('.').slice(-2).join('.')}${finding.line ? `:${finding.line}` : ''}`
                        : 'Place'}
                    </span>
                    {finding.status !== 'OPEN' ? (
                      <span className="ml-auto shrink-0">
                        <StatusPill status={finding.status} />
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1.5 block text-sm text-fg">{finding.title}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {desktop ? (
          <div className="max-h-[70vh] overflow-y-auto p-6">
            {selected ? (
              <FindingDetail
                finding={selected}
                {...(onFindingChange ? { onChange: onFindingChange } : {})}
              />
            ) : null}
          </div>
        ) : null}
      </div>

      {!desktop ? (
        <Dialog.Root open={sheetOpen && Boolean(selected)} onOpenChange={setSheetOpen}>
          <Dialog.Portal>
            <DialogOverlay />
            <Dialog.Content
              data-sheet=""
              className="fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-xl border-t border-line bg-surface p-5 pb-10"
            >
              <Dialog.Title className="sr-only">{selected?.title ?? 'Finding'}</Dialog.Title>
              <Dialog.Description className="sr-only">
                Finding details and proposed fix
              </Dialog.Description>
              <Dialog.Close className="absolute top-3 right-3 rounded-md p-1.5 text-fg-3 hover:text-fg">
                <X className="size-4" aria-hidden />
                <span className="sr-only">Close</span>
              </Dialog.Close>
              {selected ? (
                <FindingDetail
                  finding={selected}
                  {...(onFindingChange ? { onChange: onFindingChange } : {})}
                />
              ) : null}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : null}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs text-fg-2 transition-colors hover:text-fg',
        active ? 'bg-surface-3 text-fg hairline' : 'hover:bg-surface-2',
      )}
    >
      {children}
    </button>
  );
}
