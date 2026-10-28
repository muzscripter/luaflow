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
        title="Code reviews"
        help={{
          title: 'Code reviews',
          body: 'Findings from the Studio plugin. ShipLua does not publish a fix until a person accepts it.',
          href: '/docs/first-audit',
        }}
        description="The 50 most recent code reviews across every experience in this workspace."
      />
      <PageBody>
        <QueryState query={runs}>
          {(items) =>
            items.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="No code reviews yet">
                Connect Roblox Studio with the ShipLua plugin, open your place and press Check this
                place.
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
