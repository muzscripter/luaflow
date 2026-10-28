'use client';

import type { InsightMetricId } from '@luaflow/contracts';
import Link from 'next/link';
import { InfoTip } from '@/components/dash/hint';
import { useOrg } from '@/components/app/org-context';
import { metricMeaning } from '@/lib/learn/metrics';

/** “What this means” popover on a metric label, with a link into the Learn lesson. */
export function MetricMeaningTip({
  metricId,
  label,
}: {
  metricId: InsightMetricId;
  label: string;
}) {
  const meaning = metricMeaning(metricId);
  const { href } = useOrg();
  if (!meaning) {
    return <span className="truncate">{label}</span>;
  }
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="truncate">{label}</span>
      <InfoTip title={meaning.title} side="bottom">
        <span className="block text-tip-fg/90">{meaning.body}</span>
        <Link
          href={href(`/learn/${meaning.lesson}`)}
          className="mt-1.5 inline-block font-medium text-tip-fg underline underline-offset-2"
        >
          What this means in Learn
        </Link>
      </InfoTip>
    </span>
  );
}
