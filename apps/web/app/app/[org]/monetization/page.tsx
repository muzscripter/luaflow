'use client';

import { useOrg } from '@/components/app/org-context';
import { RobuxIcon } from '@/components/app/robux-icon';
import { MonetizationTable } from '@/components/app/monetization-table';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { useProjects } from '@/lib/queries';

export default function MonetizationPage() {
  const { org } = useOrg();
  const projects = useProjects(org.id);
  return (
    <>
      <PageHeader
        title="Monetization"
        help={{
          title: 'Monetization',
          body: 'How purchases are handled in reviewed scripts. Catalog prices need a Roblox connection.',
          href: '/docs/connect-roblox',
        }}
        description="Purchase handling across your experiences, from the latest code review of each. Catalog prices and revenue will appear once Roblox connections are available."
      />
      <PageBody>
        <QueryState query={projects}>
          {(items) => {
            const audited = items.filter(
              (p) => p.status === 'ACTIVE' && p.lastAudit?.status === 'SUCCEEDED',
            );
            return audited.length === 0 ? (
              <EmptyState icon={RobuxIcon} title="No reviewed experiences">
                Run a code review from the Studio plugin to see which developer products and game
                passes your scripts use and whether purchases are handled safely.
              </EmptyState>
            ) : (
              <MonetizationTable projects={audited} />
            );
          }}
        </QueryState>
      </PageBody>
    </>
  );
}
