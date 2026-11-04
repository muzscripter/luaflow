'use client';

import { CircleCheck, CircleDashed, CircleHelp } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { Meter } from '@/components/dash/meter';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/misc';
import { useFunnelStatuses, useSdkStatus } from '@/lib/analytics';
import { cn } from '@/lib/cn';
import { launchItems, launchProgress, type LaunchItem } from '@/lib/launch-prep';
import { usePlaybookCheck } from '@/lib/playbook';
import { useReleases } from '@/lib/work';
import { useExperience } from '../experience-context';
import { SectionPage, useAnalyticsRow } from '../section';

const ICON = {
  done: { Icon: CircleCheck, className: 'text-ok', label: 'Done' },
  todo: { Icon: CircleDashed, className: 'text-status-warn', label: 'To do' },
  unknown: { Icon: CircleHelp, className: 'text-fg-3', label: 'Unknown' },
} as const;

/**
 * One game's launch checklist, filled in from what shipLua already knows: Roblox access, SDK
 * events, purchases, funnels, the checklist, code reviews and the planned update.
 */
export function LaunchPrepPage() {
  const { org, can } = useOrg();
  const { project } = useExperience();
  const analytics = useAnalyticsRow();
  const canAnalytics = can('analytics.read');
  const sdk = useSdkStatus(org.id, project.id);
  const funnels = useFunnelStatuses(org.id, project.id);
  const playbook = usePlaybookCheck(org.id, project.id);
  const releases = useReleases(org.id);

  const purchase = sdk.data?.categories.find((c) => c.category === 'purchase');
  const next = releases.data
    ?.filter(
      (r) => r.projectId === project.id && (r.status === 'PLANNED' || r.status === 'IN_PROGRESS'),
    )
    .sort((a, b) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999'))[0];
  const funnelList = funnels.data ? [...funnels.data.values()] : null;

  const items = launchItems({
    analyticsConnected: !canAnalytics || analytics.pending ? null : analytics.connected,
    sdkStage: sdk.data?.stage ?? null,
    lastPurchaseAt: sdk.data ? (purchase?.lastAt ?? null) : undefined,
    funnels: funnelList
      ? {
          total: funnelList.length,
          active: funnelList.filter((f) => f.state !== 'created').length,
        }
      : null,
    playbook: playbook.data
      ? { have: playbook.data.have.length, open: playbook.data.unanswered.length }
      : null,
    review: project.lastAudit
      ? { status: project.lastAudit.status, findings: project.lastAudit.findingsTotal }
      : null,
    nextUpdate: releases.data
      ? next
        ? { name: next.name, targetDate: next.targetDate }
        : null
      : undefined,
  });
  const progress = launchProgress(items);

  return (
    <SectionPage
      title="Launch prep"
      description="What to have in place before a launch or a big update. Each line is checked from this game’s own data; nothing is ticked by hand or guessed."
    >
      <Panel
        title={`${progress.done} of ${progress.total} ready`}
        description="Lines turn green on their own as the data arrives."
      >
        <Meter
          value={progress.done}
          max={progress.total}
          label={`${progress.done} of ${progress.total} launch checks ready`}
        />
        <ul className="mt-4 divide-y divide-line">
          {items.map((item) => (
            <LaunchRow key={item.id} item={item} />
          ))}
        </ul>
      </Panel>
    </SectionPage>
  );
}

function LaunchRow({ item }: { item: LaunchItem }) {
  const { href } = useExperience();
  const { Icon, className, label } = ICON[item.state];
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', className)} />
        <div className="min-w-0">
          <p className="text-sm text-fg">
            <span className="sr-only">{label}: </span>
            {item.title}
          </p>
          <p className="mt-0.5 text-xs text-fg-2">{item.detail}</p>
        </div>
      </div>
      {item.state === 'done' ? null : (
        <Button asChild size="sm" variant="secondary" className="ml-7 self-start sm:ml-0">
          <Link href={href(item.slug)}>{item.action}</Link>
        </Button>
      )}
    </li>
  );
}
