'use client';

import {
  FUNNEL_ACTIVE_THRESHOLD,
  FUNNEL_STATUS_DAYS,
  FunnelDefinitionSchema,
  type FunnelState,
  type FunnelStatusDto,
  type SavedAnalysisDto,
} from '@luaflow/contracts';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { InfoTip } from '@/components/dash/hint';
import { StatusChip, TableFrame, td, th, type Tone } from '@/components/experimentation/parts';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { useFunnelStatuses } from '@/lib/analytics';

export const FUNNEL_STATE: Record<FunnelState, { label: string; tone: Tone; hint: string }> = {
  created: {
    label: 'Created',
    tone: 'idle',
    hint: `No live event for any step in the last ${FUNNEL_STATUS_DAYS} days. Add the tracking calls to your game.`,
  },
  receiving: {
    label: 'Receiving events',
    tone: 'warn',
    hint: `Events are arriving, but step 1 has fewer than ${FUNNEL_ACTIVE_THRESHOLD} in ${FUNNEL_STATUS_DAYS} days or a step has none yet.`,
  },
  active: {
    label: 'Active',
    tone: 'ok',
    hint: `Every step is receiving events and step 1 had at least ${FUNNEL_ACTIVE_THRESHOLD} in ${FUNNEL_STATUS_DAYS} days.`,
  },
};

export function FunnelStateChip({ status }: { status: FunnelStatusDto | undefined }) {
  if (!status) return <span className="text-fg-3">—</span>;
  const state = FUNNEL_STATE[status.state];
  return <StatusChip tone={state.tone} label={state.label} />;
}

/** The game's saved funnels with whether events are flowing into each. */
export function FunnelList({
  projectId,
  funnels,
}: {
  projectId: string;
  funnels: SavedAnalysisDto[];
}) {
  const { org, href } = useOrg();
  const statuses = useFunnelStatuses(org.id, projectId);
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-1.5 text-xs text-fg-3">
        State is from live events of the last {FUNNEL_STATUS_DAYS} days.
        <InfoTip title="Funnel states">
          {(Object.keys(FUNNEL_STATE) as FunnelState[]).map((key) => (
            <span key={key} className="mb-1 block last:mb-0">
              <span className="font-medium text-tip-fg">{FUNNEL_STATE[key].label}</span>:{' '}
              {FUNNEL_STATE[key].hint}
            </span>
          ))}
        </InfoTip>
      </p>
      <TableFrame label="Funnels">
        <thead>
          <tr>
            <th className={th}>Name</th>
            <th className={th}>Steps</th>
            <th className={th}>State</th>
            <th className={th}>Last event</th>
            <th className={th}>Updated</th>
          </tr>
        </thead>
        <tbody>
          {funnels.map((funnel) => {
            const definition = FunnelDefinitionSchema.safeParse(funnel.definition);
            const steps = definition.success ? definition.data.steps : [];
            const status = statuses.data?.get(funnel.id);
            return (
              <tr key={funnel.id} className="relative border-t border-line hover:bg-surface-2">
                <td className={td}>
                  <Link
                    href={href(`/experiences/${projectId}/funnels/${funnel.id}`)}
                    className="text-fg after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_1px_var(--color-accent)]"
                  >
                    {funnel.name}
                  </Link>
                  {funnel.visibility === 'PRIVATE' ? (
                    <span className="ml-2 text-2xs text-fg-3">Only you</span>
                  ) : null}
                </td>
                <td className={cn(td, 'text-xs text-fg-2')}>
                  <span className="line-clamp-1 font-mono">
                    {steps.length
                      ? `${steps.length} · ${steps[0]?.name} → ${steps.at(-1)?.name}`
                      : 'Steps no longer valid'}
                  </span>
                </td>
                <td className={td}>
                  {statuses.isPending ? (
                    <Skeleton className="h-5 w-20" />
                  ) : (
                    <FunnelStateChip status={status} />
                  )}
                </td>
                <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
                  {status?.lastEventAt ? (
                    <span title={formatDateTime(status.lastEventAt)}>
                      {timeAgo(status.lastEventAt)}
                    </span>
                  ) : (
                    'None this week'
                  )}
                </td>
                <td className={cn(td, 'text-xs whitespace-nowrap text-fg-2')}>
                  {timeAgo(funnel.updatedAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </TableFrame>
    </div>
  );
}
