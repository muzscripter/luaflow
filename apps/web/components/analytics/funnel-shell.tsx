'use client';

import type { ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';

export const FUNNELS_HELP = {
  title: 'Funnels',
  body: 'A funnel counts players who send each event in turn within a time window, from live shipLua SDK events. Conversion is the share of step 1 players who reach each step.',
  href: '/docs/funnels',
};

/** Header and body for the funnel list, builder and detail pages, with crumbs back to the list. */
export function FunnelShell({
  projectId,
  title,
  description,
  meta,
  actions,
  nested = false,
  children,
}: {
  projectId: string;
  title: ReactNode;
  description: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  /** A page under the list (builder, one funnel): crumbs and a phone back link to Funnels. */
  nested?: boolean;
  children: ReactNode;
}) {
  const { href } = useOrg();
  const list = href(`/experiences/${projectId}/funnels`);
  return (
    <>
      <PageHeader
        width="wide"
        title={title}
        description={description}
        help={FUNNELS_HELP}
        meta={meta}
        actions={actions}
        {...(nested
          ? {
              crumbs: [{ label: 'Funnels', href: list }],
              back: { label: 'Back to Funnels', href: list },
            }
          : {})}
      />
      <PageBody width="wide" className="space-y-6">
        {children}
      </PageBody>
    </>
  );
}
