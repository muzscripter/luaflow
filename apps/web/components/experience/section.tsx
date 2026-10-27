'use client';

import type { AnalyticsAccessRowDto } from '@luaflow/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { useAnalyticsAccess } from '@/lib/insights';
import { useExperience } from './experience-context';

/** A section of one game: a plain title, then the page. The bar above already says where. */
export function SectionPage({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <PageHeader title={title} description={description} actions={actions} />
      <PageBody className="space-y-6">{children}</PageBody>
    </>
  );
}

/** Whether ShipLua can read this game's Roblox analytics, and what to do if not. */
export function useAnalyticsRow(): {
  row: AnalyticsAccessRowDto | null;
  connected: boolean;
  pending: boolean;
} {
  const { org, can } = useOrg();
  const { project } = useExperience();
  const access = useAnalyticsAccess(org.id, can('analytics.read'));
  const row = access.data?.find((item) => item.project.id === project.id) ?? null;
  return { row, connected: row?.state === 'connected', pending: access.isPending };
}

/** The one line above a FeatureIntro when Roblox analytics are not readable yet. */
export function analyticsNotice(row: AnalyticsAccessRowDto | null): ReactNode {
  if (!row || row.state === 'connected') return null;
  return (
    <>
      <span className="font-medium text-fg">Roblox analytics aren’t connected for this game.</span>{' '}
      {row.detail}
    </>
  );
}

/** The next step towards readable analytics: settings for a missing universe, else Integrations. */
export function ConnectAnalyticsButton({ row }: { row: AnalyticsAccessRowDto | null }) {
  const { href } = useOrg();
  const { href: gameHref } = useExperience();
  if (row?.state === 'connected') return null;
  const needsUniverse = row?.state === 'needs_universe';
  return (
    <Button asChild variant="primary">
      <Link href={needsUniverse ? gameHref('settings') : href('/integrations')}>
        {needsUniverse ? 'Link the Roblox universe' : 'Connect Roblox analytics'}
      </Link>
    </Button>
  );
}

/** Said plainly on sections whose charts are still being built. */
export function BuildingNote({ children }: { children?: ReactNode }) {
  return (
    <span className="text-xs text-fg-3">{children ?? 'Charts for this page are being built.'}</span>
  );
}
