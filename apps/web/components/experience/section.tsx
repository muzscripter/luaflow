'use client';

import type { AnalyticsAccessRowDto } from '@luaflow/contracts';
import type { ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { useAnalyticsAccess } from '@/lib/insights';
import { ConnectRobloxAction } from './connect-roblox';
import { useExperience } from './experience-context';
import { NextStepBar } from './next-step-bar';

/** A section of one game: a plain title, then the page. The bar above already says where. */
export function SectionPage({
  title,
  description,
  actions,
  filters,
  tabs,
  width = 'wide',
  analyticsGated = false,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  filters?: ReactNode;
  tabs?: ReactNode;
  width?: 'default' | 'wide';
  /** The page wraps its numbers in AnalyticsGate, which shows the connect step itself. */
  analyticsGated?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={actions}
        filters={filters}
        tabs={tabs}
        width={width}
      />
      <PageBody width={width} className="space-y-6">
        <NextStepBar analyticsShownBelow={analyticsGated} />
        {children}
      </PageBody>
    </>
  );
}

/** Whether shipLua can read this game's Roblox analytics, and what to do if not. */
export function useAnalyticsRow(): {
  row: AnalyticsAccessRowDto | null;
  connected: boolean;
  pending: boolean;
  /** The access check itself failed (our API, not Roblox); `retry` asks again. */
  failed: boolean;
  retry: () => void;
} {
  const { org, can } = useOrg();
  const { project } = useExperience();
  const enabled = can('analytics.read');
  const access = useAnalyticsAccess(org.id, enabled);
  const row = access.data?.find((item) => item.project.id === project.id) ?? null;
  const failed = access.isError && !access.data;
  return {
    row,
    connected: row?.state === 'connected',
    // A disabled query stays pending forever; a failed one must not read as loading.
    pending: enabled && access.isPending && !failed,
    failed,
    retry: () => void access.refetch(),
  };
}

/** The next step towards readable analytics, taken on this game, never on studio Integrations. */
export function ConnectAnalyticsButton({ row }: { row: AnalyticsAccessRowDto | null }) {
  return <ConnectRobloxAction row={row} size="md" />;
}
