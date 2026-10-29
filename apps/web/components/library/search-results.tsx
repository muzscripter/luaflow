'use client';

import type { SearchKind, SearchResultDto } from '@luaflow/contracts';
import {
  Bot,
  Boxes,
  CalendarRange,
  FileText,
  ListTodo,
  MessageSquare,
  Rocket,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Panel } from '@/components/ui/misc';
import { timeAgo } from '@/lib/format';
import { resultPath, useStudioSearch } from '@/lib/library';

const KIND: Record<SearchKind, { label: string; icon: LucideIcon }> = {
  conversation: { label: 'Conversations', icon: MessageSquare },
  experience: { label: 'Experiences', icon: Boxes },
  task: { label: 'Tasks', icon: ListTodo },
  release: { label: 'Updates', icon: Rocket },
  event: { label: 'LiveOps', icon: CalendarRange },
  agent: { label: 'Agents', icon: Bot },
  doc: { label: 'Docs', icon: FileText },
};

/** Everything in the studio that matches, grouped by kind in the order the server returns. */
export function SearchResults({ q }: { q: string }) {
  const { org, href } = useOrg();
  const search = useStudioSearch(org.id, q);

  if (search.isPending) return <LoadingState label="Searching…" />;
  if (search.isError) {
    return <ErrorState title="Search did not work">{search.error.message}</ErrorState>;
  }
  if (search.data.length === 0) {
    return (
      <EmptyState title={`Nothing matches “${q.trim()}”`}>
        Search looks at conversation titles and messages, experiences, tasks, updates, LiveOps
        events and scheduled Brain runs.
      </EmptyState>
    );
  }
  const groups = new Map<SearchKind, SearchResultDto[]>();
  for (const result of search.data) {
    groups.set(result.kind, [...(groups.get(result.kind) ?? []), result]);
  }
  return (
    <div className="space-y-4" aria-live="polite">
      {[...groups].map(([kind, results]) => {
        const { label, icon: Icon } = KIND[kind];
        return (
          <Panel key={kind} title={label} bodyClassName="p-0">
            <ul className="divide-y divide-line">
              {results.map((result) => (
                <li key={result.id}>
                  <Link
                    href={href(resultPath(result))}
                    className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60"
                  >
                    <Icon className="size-3.5 shrink-0 text-fg-3" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-fg">{result.title}</span>
                      {result.detail ? (
                        <span className="block truncate text-xs text-fg-3">{result.detail}</span>
                      ) : null}
                    </span>
                    {result.at && kind !== 'release' && kind !== 'event' ? (
                      <span className="shrink-0 text-2xs text-fg-3">{timeAgo(result.at)}</span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        );
      })}
    </div>
  );
}
