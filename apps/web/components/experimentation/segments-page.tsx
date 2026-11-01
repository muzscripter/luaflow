'use client';

import type { SegmentDto } from '@luaflow/contracts';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { cn } from '@/lib/cn';
import { formatDateTime, formatNumber, plural, timeAgo } from '@/lib/format';
import { useSegments } from '@/lib/experimentation';
import { FeatureIntro } from './feature-intro';
import { ExpHeader, TableFrame, td, th } from './parts';
import { SegmentPreview } from './previews';

const FILTERS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'ARCHIVED', label: 'Archived' },
] as const;

export const SEGMENTS_HELP = {
  title: 'Segments',
  body: 'A segment is a saved rule for a group of players, from their shipLua totals and the events your game sends. Member counts are cached for 15 minutes.',
  href: '/docs/segments',
};

export function usedByText(segment: Pick<SegmentDto, 'usedBy'>): string {
  const parts = [
    segment.usedBy.experiments ? plural(segment.usedBy.experiments, 'experiment') : null,
    segment.usedBy.configRules ? plural(segment.usedBy.configRules, 'config rule') : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Not used';
}

export function SegmentsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { org, href, can } = useOrg();
  const segments = useSegments(org.id, projectId, { includeArchived: true });
  const [filter, setFilter] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  const newHref = href(`/experiences/${projectId}/segments/new`);
  const create = can('segment.manage') ? (
    <Button asChild variant="primary">
      <Link href={newHref}>
        <Plus aria-hidden />
        New segment
      </Link>
    </Button>
  ) : null;

  return (
    <>
      <ExpHeader
        projectId={projectId}
        title="Segments"
        help={SEGMENTS_HELP}
        description="Groups of players defined by what they did and who they are. Target experiments and remote configs at them."
        actions={segments.data?.length ? create : null}
      />
      <PageBody width="wide" className="space-y-4">
        <QueryState
          query={segments}
          loading={<Skeleton className="h-64 w-full" />}
          notFound="Segments aren’t available for this experience yet."
          permission="view segments"
        >
          {(items) => {
            if (items.length === 0) {
              return (
                <FeatureIntro
                  title="Welcome to Segments"
                  description="Who are your most engaged players, and who is about to leave? Describe a group once and reuse it everywhere."
                  bullets={[
                    'Combine player totals like sessions, Robux spent and country with events they did or did not do.',
                    'Nest “any of” and “all of” groups up to three levels and see the estimated size as you build.',
                    'Use a segment as the audience of an experiment or a remote config rule.',
                  ]}
                  preview={<SegmentPreview />}
                  primaryAction={
                    create ?? (
                      <p className="text-xs text-fg-3">
                        Ask an owner, admin, project manager or analyst to create segments.
                      </p>
                    )
                  }
                />
              );
            }
            const shown = items.filter((s) => s.status === filter);
            return (
              <>
                <SegmentedTabs tabs={FILTERS} value={filter} onChange={setFilter} label="Status" />
                {shown.length === 0 ? (
                  <EmptyState
                    title={filter === 'ARCHIVED' ? 'No archived segments' : 'No active segments'}
                  >
                    {filter === 'ARCHIVED'
                      ? 'Archived segments show up here. They keep working in experiments that use them.'
                      : 'Every segment is archived. Create a new one or open the archive.'}
                  </EmptyState>
                ) : (
                  <SegmentTable segments={shown} projectId={projectId} />
                )}
              </>
            );
          }}
        </QueryState>
      </PageBody>
    </>
  );
}

function SegmentTable({ segments, projectId }: { segments: SegmentDto[]; projectId: string }) {
  const { href } = useOrg();
  return (
    <TableFrame label="Segments">
      <thead>
        <tr>
          <th className={th}>Name</th>
          <th className={cn(th, 'text-right')}>Members</th>
          <th className={th}>Counted</th>
          <th className={th}>Used by</th>
          <th className={th}>Updated</th>
        </tr>
      </thead>
      <tbody>
        {segments.map((segment) => (
          <tr key={segment.id} className="relative border-t border-line hover:bg-surface-2">
            <td className={td}>
              <Link
                href={href(`/experiences/${projectId}/segments/${segment.id}`)}
                className="text-fg after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_1px_var(--color-accent)]"
              >
                {segment.name}
              </Link>
              {segment.description ? (
                <span className="mt-0.5 line-clamp-1 block text-xs text-fg-3">
                  {segment.description}
                </span>
              ) : null}
            </td>
            <td className={cn(td, 'text-right tabular-nums')}>
              {segment.lastSize === null ? (
                <span className="text-fg-3">—</span>
              ) : (
                `~${formatNumber(segment.lastSize)}`
              )}
            </td>
            <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
              {segment.lastEstimatedAt ? (
                <span title={formatDateTime(segment.lastEstimatedAt)}>
                  {timeAgo(segment.lastEstimatedAt)}
                </span>
              ) : (
                'Not yet'
              )}
            </td>
            <td className={cn(td, 'text-xs text-fg-2')}>{usedByText(segment)}</td>
            <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
              {timeAgo(segment.updatedAt)}
            </td>
          </tr>
        ))}
      </tbody>
    </TableFrame>
  );
}
