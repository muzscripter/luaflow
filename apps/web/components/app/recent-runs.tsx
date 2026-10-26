'use client';

import type { AuditRunDto, ProjectDto } from '@luaflow/contracts';
import { CheckCircle2, XCircle } from 'lucide-react';
import Link from 'next/link';
import { timeAgo } from '@/lib/format';
import { useOrg } from './org-context';

export function RecentRuns({ runs, projects }: { runs: AuditRunDto[]; projects: ProjectDto[] }) {
  const { href } = useOrg();
  const names = new Map(projects.map((p) => [p.id, p.name]));
  return (
    <ul className="divide-y divide-line">
      {runs.map((run) => (
        <li key={run.id} className="relative flex items-start gap-3 px-4 py-3 hover:bg-surface-2">
          {run.status === 'SUCCEEDED' ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
          ) : (
            <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <Link
              href={href(`/experiences/${run.projectId}/audits/${run.id}`)}
              className="block truncate text-sm text-fg after:absolute after:inset-0"
            >
              {names.get(run.projectId) ?? 'Archived experience'}
            </Link>
            <p className="mt-0.5 truncate text-xs text-fg-3">
              {run.status === 'SUCCEEDED' ? `${run.findingsTotal} findings` : 'Failed'} ·{' '}
              {timeAgo(run.createdAt)}
              {run.requestedBy ? ` · ${run.requestedBy.displayName}` : ''}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
