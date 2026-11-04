'use client';

import { ArrowRight, CheckCircle2, CircleAlert, Compass, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo } from 'react';
import { useOrg } from '@/components/app/org-context';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { accessHeadline } from '@/lib/connection-wording';
import { average, lastDays, latestDay } from '@/lib/game-metrics';
import { formatMetric } from '@/lib/insights';
import { pickNextStep, type NextStep } from '@/lib/next-step';
import { buildScorecard, SCORE_DAYS } from '@/lib/scorecard';
import { useSdkStatus } from '@/lib/sdk-setup';
import { useExperience } from './experience-context';
import { goalAtRiskText, useGoalReadings } from './goals-card';
import { useGameInsights } from './game-metrics';
import { useSetupStatus } from './setup-status';

const TONE: Record<NextStep['tone'], string> = {
  setup: 'bg-brand/[0.07] ring-brand/25',
  fix: 'bg-danger/[0.07] ring-danger/30',
  watch: 'bg-status-warn/[0.07] ring-status-warn/30',
  good: 'bg-ok/[0.07] ring-ok/25',
};

const ICON: Record<NextStep['tone'], typeof Compass> = {
  setup: Compass,
  fix: CircleAlert,
  watch: CircleAlert,
  good: CheckCircle2,
};

const ICON_TONE: Record<NextStep['tone'], string> = {
  setup: 'text-brand',
  fix: 'text-danger',
  watch: 'text-status-warn',
  good: 'text-ok',
};

/** This game's single next step, from setup, data and the scorecard. Null while loading. */
export function useNextStep(): NextStep | null {
  const { org } = useOrg();
  const { project } = useExperience();
  const status = useSetupStatus();
  const { data, hasData, insights } = useGameInsights();
  const sdk = useSdkStatus(org.id, project.id);
  const { readings } = useGoalReadings();
  const goalAtRisk = goalAtRiskText(readings);
  return useMemo(() => {
    if (status.analytics.pending || (status.analytics.connected && insights.isPending)) return null;
    const metrics = data?.metrics ?? [];
    const end = latestDay(metrics);
    const dauPoints = metrics.find((m) => m.metric === 'DailyActiveUsers')?.points ?? [];
    const stage = sdk.data?.stage;
    return pickNextStep({
      universeLinked: status.universeLinked,
      analytics: status.analytics.row?.state ?? null,
      analyticsDetail: status.analytics.row ? accessHeadline(status.analytics.row) : null,
      hasData,
      refreshing: Boolean(data?.refreshing),
      dau: average(lastDays(dauPoints, SCORE_DAYS, end)),
      scorecard: data
        ? buildScorecard({
            metrics,
            benchmarks: data.benchmarks,
            format: formatMetric,
            ...(end ? { end } : {}),
          })
        : [],
      sdkLive:
        stage === undefined
          ? null
          : stage === 'receiving_events'
            ? true
            : stage === 'receiving_test_events'
              ? null
              : false,
      goalAtRisk,
    });
  }, [status, data, hasData, insights.isPending, sdk.data?.stage, goalAtRisk]);
}

/**
 * One "Next step" bar at the top of every game page: the single most useful thing to do now,
 * with one button. When the step lives on this page, the button is left out.
 */
export function NextStepBar({
  className,
  analyticsShownBelow = false,
}: {
  className?: string;
  /** The page shows its own "Roblox analytics aren't connected" card, with the button. */
  analyticsShownBelow?: boolean;
}) {
  const step = useNextStep();
  const { href } = useExperience();
  const pathname = usePathname();
  if (!step) return null;
  // One prompt per page: the card below already says it and holds the connect button.
  if (analyticsShownBelow && step.id.startsWith('analytics-')) return null;
  const target = step.slug === null ? null : href(step.slug);
  const here = target !== null && pathname === target;
  // A setup step on its own page is already the page's main content.
  if (here && step.tone === 'setup') return null;
  const Icon = step.slug === null && step.tone === 'setup' ? Loader2 : ICON[step.tone];
  return (
    <section
      aria-label="Next step"
      className={cn(
        'flex flex-col gap-3 rounded-lg px-3 py-2.5 ring-1 sm:flex-row sm:items-center',
        TONE[step.tone],
        className,
      )}
    >
      <p className="flex min-w-0 flex-1 items-start gap-2.5 text-sm text-fg">
        <Icon
          aria-hidden
          className={cn(
            'mt-0.5 size-4 shrink-0',
            ICON_TONE[step.tone],
            Icon === Loader2 && 'animate-spin',
          )}
        />
        <span>
          <span className="mr-1.5 text-2xs font-medium tracking-wide text-fg-3 uppercase">
            Next step
          </span>
          {step.text}
        </span>
      </p>
      {step.action && target && !here ? (
        <Button asChild size="sm" variant={step.tone === 'good' ? 'secondary' : 'primary'}>
          <Link href={step.query ? `${target}?${step.query}` : target}>
            {step.action}
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      ) : null}
    </section>
  );
}
