'use client';

import type { SeverityDto } from '@luaflow/contracts';
import { ChevronDown, FileCode2, Monitor, Package, Server } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CodeBlock } from '@/components/ui/code-block';
import { SEVERITIES, SeverityBadge, severityBar, severityLabel } from '@/components/ui/severity';
import { cn } from '@/lib/cn';
import type { SampleReport } from '@/lib/sample-report';

const CLASS_ICON: Record<string, typeof FileCode2> = {
  Script: Server,
  LocalScript: Monitor,
  ModuleScript: Package,
};

const SHORT: Record<SeverityDto, string> = {
  CRITICAL: 'Crit',
  HIGH: 'High',
  MEDIUM: 'Med',
  LOW: 'Low',
  INFO: 'Info',
};

/**
 * Interactive rendering of a real Guardian report, computed on the server (lib/sample-report.ts).
 * Render output depends only on props and state, so server and client markup match.
 */
export function AuditConsole({ report }: { report: SampleReport }) {
  const [selectedId, setSelectedId] = useState(report.findings[0]?.id ?? '');
  const [scriptFilter, setScriptFilter] = useState<string | null>(null);
  const [severity, setSeverity] = useState<SeverityDto | null>(null);

  const visible = useMemo(
    () =>
      report.findings.filter(
        (f) =>
          (scriptFilter === null || f.scriptPath === scriptFilter) &&
          (severity === null || f.severity === severity),
      ),
    [report.findings, scriptFilter, severity],
  );
  const selected = visible.find((f) => f.id === selectedId) ?? visible[0] ?? null;

  const groups = useMemo(() => {
    const map = new Map<string, typeof report.scripts>();
    for (const script of report.scripts) {
      const root = script.path.split('.')[0] ?? '';
      map.set(root, [...(map.get(root) ?? []), script]);
    }
    return [...map.entries()];
  }, [report.scripts]);

  const present = SEVERITIES.filter((s) => report.bySeverity[s] > 0);

  return (
    <div className="overflow-hidden rounded-xl bg-surface shadow-pop">
      {/* Toolbar */}
      <div className="flex h-11 items-center gap-3 border-b border-line px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 text-[13px]">
          <span className="hidden text-fg-3 sm:inline">Shop</span>
          <span className="hidden text-fg-4 sm:inline">/</span>
          <span className="truncate font-medium text-fg">{report.fileName}</span>
        </div>
        <span className="hidden font-mono text-2xs text-fg-3 md:inline">
          {report.scripts.length} scripts · {report.ruleCount} rules · {report.durationMs} ms
        </span>
        <div
          role="radiogroup"
          aria-label="Filter by severity"
          className="ml-auto flex items-center gap-0.5 rounded-md bg-bg p-0.5 hairline"
        >
          <FilterChip active={severity === null} onClick={() => setSeverity(null)}>
            All <span className="text-fg-3">{report.findings.length}</span>
          </FilterChip>
          {present.map((s) => (
            <FilterChip
              key={s}
              active={severity === s}
              onClick={() => setSeverity(severity === s ? null : s)}
              className="hidden sm:inline-flex"
            >
              <span aria-hidden className={cn('size-1.5 rounded-full', severityBar(s))} />
              {severityLabel(s)} <span className="text-fg-3">{report.bySeverity[s]}</span>
            </FilterChip>
          ))}
        </div>
      </div>

      <div className="grid md:grid-cols-[208px_minmax(0,1fr)] lg:h-[468px] lg:grid-cols-[208px_minmax(0,0.9fr)_minmax(0,1.1fr)]">
        {/* Explorer */}
        <nav
          aria-label="Scripts in the sample place"
          className="scrollbar-thin hidden overflow-y-auto border-r border-line bg-bg-subtle py-2 md:block"
        >
          <p className="px-3 pt-1 pb-2 text-2xs font-medium text-fg-3">Explorer</p>
          <TreeRow
            active={scriptFilter === null}
            onClick={() => setScriptFilter(null)}
            depth={0}
            label="All scripts"
            count={report.findings.length}
          />
          {groups.map(([root, scripts]) => (
            <div key={root} className="mt-1">
              <p className="flex h-7 items-center gap-1.5 px-3 text-xs text-fg-2">
                <ChevronDown className="size-3 text-fg-4" aria-hidden />
                {root}
              </p>
              {scripts.map((script) => {
                const Icon = CLASS_ICON[script.className] ?? FileCode2;
                return (
                  <TreeRow
                    key={script.path}
                    active={scriptFilter === script.path}
                    onClick={() => setScriptFilter(script.path)}
                    depth={1}
                    icon={<Icon className="size-3.5 shrink-0 text-fg-3" aria-hidden />}
                    label={script.path.split('.').slice(1).join('.')}
                    count={script.findings || null}
                    worst={script.worst}
                  />
                );
              })}
            </div>
          ))}
        </nav>

        {/* Findings */}
        <div className="flex min-h-0 flex-col border-line lg:border-r">
          <p className="flex h-9 shrink-0 items-center justify-between border-b border-line px-4 text-2xs text-fg-3">
            <span>Findings</span>
            <span className="font-mono">{visible.length}</span>
          </p>
          <ul
            className="scrollbar-thin max-h-[300px] flex-1 overflow-y-auto lg:max-h-none"
            aria-label="Findings"
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
                return;
              }
              event.preventDefault();
              const index = visible.findIndex((f) => f.id === selected?.id);
              const next =
                visible[
                  Math.min(
                    visible.length - 1,
                    Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)),
                  )
                ];
              if (next) {
                setSelectedId(next.id);
                event.currentTarget
                  .querySelector<HTMLButtonElement>(`[data-finding="${next.id}"]`)
                  ?.focus();
              }
            }}
          >
            {visible.map((finding) => {
              const active = selected?.id === finding.id;
              return (
                <li key={finding.id} className="border-b border-line/70 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(finding.id)}
                    data-finding={finding.id}
                    aria-current={active}
                    className={cn(
                      'grid w-full grid-cols-[2.25rem_minmax(0,1fr)] gap-x-2 px-4 py-2.5 text-left transition-colors hover:bg-surface-2/70',
                      active && 'bg-surface-2 shadow-[inset_2px_0_0_var(--color-fg)]',
                    )}
                  >
                    <span className="flex items-center gap-1.5 pt-px font-mono text-2xs text-fg-3">
                      <span
                        aria-hidden
                        className={cn('h-2.5 w-[3px] rounded-[1px]', severityBar(finding.severity))}
                      />
                      {SHORT[finding.severity]}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={cn(
                          'block truncate text-[13px] leading-5',
                          active ? 'text-fg' : 'text-fg-2',
                        )}
                      >
                        {finding.title}
                      </span>
                      <span className="block truncate font-mono text-2xs text-fg-4">
                        {finding.scriptPath
                          ? `${finding.scriptPath.split('.').at(-1)}:${finding.line}`
                          : 'project'}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {visible.length === 0 ? (
              <li className="px-4 py-8 text-center text-xs text-fg-3">
                No findings match this filter.
              </li>
            ) : null}
          </ul>
        </div>

        {/* Detail */}
        {selected ? (
          <article className="scrollbar-thin min-w-0 space-y-4 overflow-y-auto border-t border-line p-4 md:col-span-2 lg:col-span-1 lg:border-t-0 lg:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={selected.severity} />
              <span className="font-mono text-2xs text-fg-3">{selected.ruleId}</span>
              <span className="text-2xs text-fg-4">
                · {selected.confidence.toLowerCase()} confidence
              </span>
            </div>
            <div>
              <h3 className="text-[15px] leading-6 font-medium tracking-[-0.01em] text-fg">
                {selected.title}
              </h3>
              <p className="mt-1.5 text-[13px] leading-6 text-fg-2">{selected.message}</p>
            </div>
            {selected.snippet ? (
              <CodeBlock
                lines={selected.snippet.lines}
                startLine={selected.snippet.startLine}
                highlight={selected.line}
                label={selected.scriptPath ?? undefined}
              />
            ) : null}
            <div className="border-t border-line pt-3">
              <p className="text-2xs font-medium text-fg-3">Proposed fix</p>
              <p className="mt-1 text-[13px] leading-6 text-fg">{selected.fix}</p>
            </div>
          </article>
        ) : null}
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  className,
  children,
}: {
  active: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-[5px] px-2 text-2xs text-fg-2 transition-colors hover:text-fg',
        active && 'bg-surface-3 text-fg',
        className,
      )}
    >
      {children}
    </button>
  );
}

function TreeRow({
  active,
  onClick,
  depth,
  icon,
  label,
  count,
  worst,
}: {
  active: boolean;
  onClick: () => void;
  depth: 0 | 1;
  icon?: React.ReactNode;
  label: string;
  count: number | null;
  worst?: SeverityDto | null;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'flex h-7 w-full items-center gap-2 pr-3 text-left text-xs text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg',
        depth === 0 ? 'pl-3' : 'pl-7',
        active && 'bg-surface-2 text-fg shadow-[inset_2px_0_0_var(--color-fg)]',
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== null ? (
        <span className="flex items-center gap-1.5 font-mono text-2xs text-fg-3">
          {worst ? (
            <span aria-hidden className={cn('size-1.5 rounded-full', severityBar(worst))} />
          ) : null}
          {count}
        </span>
      ) : null}
    </button>
  );
}
