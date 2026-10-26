'use client';

import { ShieldCheck } from 'lucide-react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { RecentRuns } from '@/components/app/recent-runs';
import { EmptyState } from '@/components/states';
import { useProjects, useRecentRuns } from '@/lib/queries';

export default function AuditsPage() {
  const { org } = useOrg();
  const runs = useRecentRuns(org.id);
  const projects = useProjects(org.id);
  return (
    <>
      <PageHeader
        title="Audits"
        description="The 50 most recent Guardian audits across every experience in this workspace."
      />
      <PageBody>
        <QueryState query={runs}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="No audits yet">
                Open an experience and upload an export to run the first audit.
              </EmptyState>
            ) : (
              <div className="overflow-hidden rounded-lg bg-surface hairline">
                <RecentRuns runs={items} projects={projects.data ?? []} />
              </div>
            )
          }
        </QueryState>
      </PageBody>
    </>
  );
}
