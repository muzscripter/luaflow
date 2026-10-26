'use client';

import { FileCode2, FolderClosed, Monitor, Package, Server } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useMemo, useState } from 'react';
import { CodeBlock } from '@/components/ui/code-block';
import { SeverityBadge, severityBar } from '@/components/ui/severity';
import { cn } from '@/lib/cn';
import type { SampleReport } from '@/lib/sample-report';

const CLASS_ICON: Record<string, typeof FileCode2> = {
  Script: Server,
  LocalScript: Monitor,
  ModuleScript: Package,
};

/**
 * Interactive rendering of a real Guardian report. Used in the homepage hero; the data comes
 * from the server (see lib/sample-report.ts).
 */
export function AuditConsole({ report }: { report: SampleReport }) {
  const [selectedId, setSelectedId] = useState(report.findings[0]?.id ?? '');
  const [scriptFilter, setScriptFilter] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();
  const visible = useMemo(
    () => report.findings.filter((f) => scriptFilter === null || f.scriptPath === scriptFilter),
    [report.findings, scriptFilter],
  );
  const selected = report.findings.find((f) => f.id === selectedId) ?? visible[0] ?? null;

  const groups = useMemo(() => {
    const map = new Map<string, typeof report.scripts>();
    for (const script of report.scripts) {
      const root = script.path.split('.')[0] ?? '';
      map.set(root, [...(map.get(root) ?? []), script]);
    }
    return [...map.entries()];
  }, [report.scripts]);

  return (
    <div className="relative overflow-hidden rounded-xl bg-surface shadow-pop">
      {/* Window bar */}
      <div className="flex h-10 items-center gap-3 border-b border-line px-3">
        <div className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-surface-3 hairline" />
          <span className="size-2.5 rounded-full bg-surface-3 hairline" />
          <span className="size-2.5 rounded-full bg-surface-3 hairline" />
        </div>
        <p className="min-w-0 truncate font-mono text-2xs text-fg-3">
          <span className="text-fg-2">{report.fileName}</span> · {report.scripts.length} scripts ·{' '}
          {report.findings.length} findings · {report.ruleCount} rules
        </p>
        <span className="ml-auto hidden items-center gap-1.5 font-mono text-2xs text-fg-3 sm:inline-flex">
          <span className="size-1.5 rounded-full bg-signal" />
          live engine output
        </span>
      </div>

      <div className="grid md:grid-cols-[200px_minmax(0,1fr)] lg:grid-cols-[220px_minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* Explorer */}
        <nav
          aria-label="Scripts in the sample place"
          className="hidden border-r border-line py-2 md:block"
        >
          <p className="px-3 pb-1.5 font-mono text-2xs tracking-[0.12em] text-fg-3 uppercase">
            Explorer
          </p>
          <button
            type="button"
            onClick={() => setScriptFilter(null)}
            className={cn(
              'flex w-full items-center gap-2 px-3 py-1 text-left text-xs text-fg-2 hover:bg-surface-2',
              scriptFilter === null && 'bg-surface-2 text-fg',
            )}
          >
            All scripts
          </button>
          {groups.map(([root, scripts]) => (
            <div key={root} className="mt-1">
              <p className="flex items-center gap-1.5 px-3 py-1 text-xs text-fg-3">
                <FolderClosed className="size-3.5" aria-hidden />
                {root}
              </p>
              {scripts.map((script) => {
                const Icon = CLASS_ICON[script.className] ?? FileCode2;
                const name = script.path.split('.').slice(1).join('.');
                return (
                  <button
                    key={script.path}
                    type="button"
                    onClick={() => setScriptFilter(script.path)}
                    aria-pressed={scriptFilter === script.path}
                    className={cn(
                      'flex w-full items-center gap-2 py-1 pr-3 pl-6 text-left text-xs text-fg-2 hover:bg-surface-2',
                      scriptFilter === script.path && 'bg-surface-2 text-fg',
                    )}
                  >
                    <Icon className="size-3.5 shrink-0 text-fg-3" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    {script.worst ? (
                      <span className="flex items-center gap-1 font-mono text-2xs text-fg-3">
                        <span
                          className={cn('size-1.5 rounded-full', severityBar(script.worst))}
                          aria-hidden
                        />
                        {script.findings}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Findings */}
        <div className="relative border-line lg:border-r">
          {!reduceMotion ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 h-1/4 animate-scan bg-gradient-to-b from-transparent via-signal/[0.04] to-transparent"
            />
          ) : null}
          <ul className="scrollbar-thin max-h-[420px] overflow-y-auto py-1" aria-label="Findings">
            {visible.map((finding, index) => (
              <motion.li
                key={finding.id}
                initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: reduceMotion ? 0 : 0.15 + index * 0.05, duration: 0.3 }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(finding.id)}
                  aria-current={selected?.id === finding.id}
                  className={cn(
                    'group flex w-full flex-col gap-1.5 border-l-2 border-transparent px-3 py-2.5 text-left transition-colors hover:bg-surface-2',
                    selected?.id === finding.id && 'border-signal bg-surface-2',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <SeverityBadge severity={finding.severity} />
                    <span className="truncate font-mono text-2xs text-fg-3">
                      {finding.scriptPath
                        ? `${finding.scriptPath.split('.').at(-1)}:${finding.line}`
                        : 'project'}
                    </span>
                  </span>
                  <span className="text-[13px] leading-snug text-fg">{finding.title}</span>
                </button>
              </motion.li>
            ))}
          </ul>
        </div>

        {/* Detail */}
        {selected ? (
          <div className="hidden min-w-0 flex-col gap-3 p-4 lg:flex">
            <div className="flex items-center gap-2">
              <SeverityBadge severity={selected.severity} />
              <span className="font-mono text-2xs text-fg-3">{selected.ruleId}</span>
            </div>
            <p className="text-sm leading-relaxed text-fg-2">{selected.message}</p>
            {selected.snippet ? (
              <CodeBlock
                lines={selected.snippet.lines}
                startLine={selected.snippet.startLine}
                highlight={selected.line}
                label={selected.scriptPath ?? undefined}
              />
            ) : null}
            <div className="rounded-md bg-signal/[0.06] p-3 shadow-[inset_0_0_0_1px_rgb(200_240_75/0.18)]">
              <p className="font-mono text-2xs tracking-[0.12em] text-signal uppercase">
                Proposed fix
              </p>
              <p className="mt-1 text-xs leading-5 text-fg">{selected.fix}</p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
