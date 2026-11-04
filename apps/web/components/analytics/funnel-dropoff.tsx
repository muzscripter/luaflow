'use client';

import {
  segmentFromDropOff,
  type FunnelDefinition,
  type FunnelResultDto,
} from '@luaflow/contracts';
import { Users } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { InfoTip } from '@/components/dash/hint';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { biggestDrop, formatDuration, formatPercent } from '@/lib/analytics';
import { encodeSegmentDraft } from '@/lib/segment-draft';

/**
 * Each step-to-step transition: how many players reached the earlier step and did not reach the
 * next, with an action that drafts a segment of them for a follow-up (an experiment, a config).
 */
export function FunnelDropOff({
  projectId,
  funnelName,
  definition,
  data,
  rangeDays,
}: {
  projectId: string;
  funnelName: string;
  definition: FunnelDefinition;
  data: FunnelResultDto;
  rangeDays: number;
}) {
  const { href, can } = useOrg();
  const steps = data.groups[0]?.steps ?? [];
  if ((steps[0]?.users ?? 0) === 0) {
    return (
      <EmptyState icon={Users} title="No player reached step 1 in this range">
        Drop-off shows once live players start the funnel. Try a longer range.
      </EmptyState>
    );
  }
  const worst = biggestDrop(steps);
  return (
    <ol className="space-y-2">
      {steps.slice(1).map((step, i) => {
        const index = i + 1;
        const previous = steps[index - 1];
        const reached = previous?.users ?? 0;
        const dropped = Math.max(0, reached - step.users);
        const draft = segmentFromDropOff(definition, index, rangeDays, funnelName);
        return (
          <li
            key={`${step.label}${index}`}
            className={cn(
              'flex flex-col gap-3 rounded-lg bg-surface p-3.5 hairline sm:flex-row sm:items-center sm:justify-between',
              index === worst && dropped > 0 && 'shadow-[inset_3px_0_0_var(--color-danger)]',
            )}
          >
            <div className="min-w-0">
              <p className="text-sm text-fg">
                <span className="font-mono text-2xs text-fg-3">
                  {index} → {index + 1}
                </span>{' '}
                <span className="break-words">
                  {previous?.label} → {step.label}
                </span>
              </p>
              <p className="mt-1 text-xs text-fg-2 tabular-nums">
                <span className="font-medium text-fg">{formatNumber(dropped)} players</span> of{' '}
                {formatNumber(reached)} dropped ({formatPercent(step.dropOff)})
                {index === worst && dropped > 0 ? ' · biggest drop' : ''}
                {step.medianSecondsFromPrevious !== null
                  ? ` · those who went on took ${formatDuration(step.medianSecondsFromPrevious)} (median)`
                  : ''}
              </p>
            </div>
            {draft && can('segment.manage') ? (
              <span className="flex shrink-0 items-center gap-1.5">
                <Button asChild size="sm" variant="secondary">
                  <Link
                    href={href(
                      `/experiences/${projectId}/segments/new?draft=${encodeSegmentDraft(draft)}`,
                    )}
                  >
                    <Users aria-hidden />
                    Make a segment from this drop-off
                  </Link>
                </Button>
                <InfoTip title="Drop-off segment">
                  Drafts a segment of players who did “{previous?.label}” but not “{step.label}” in
                  the last {Math.min(90, rangeDays)} days. You check it before it is saved.
                </InfoTip>
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
