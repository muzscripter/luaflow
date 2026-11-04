'use client';

import type { ReleaseDetailDto } from '@luaflow/contracts';
import { discoveryUrl } from '@luaflow/contracts';
import { Check, CircleAlert, CircleHelp, Eye, Plane, Sparkles, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useAskBrain } from '@/components/ai/use-ask-brain';
import { useOrg } from '@/components/app/org-context';
import { DashCard, VerdictChip } from '@/components/dash';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useExperiments } from '@/lib/experimentation';
import { useInsights, useReleaseImpact } from '@/lib/insights';
import { useMarketIntel } from '@/lib/market';
import { useProjects } from '@/lib/queries';
import {
  isWatchable,
  preflight,
  preflightVerdict,
  watchUpdate,
  WATCH_HOURS,
  type CheckState,
} from '@/lib/update-autopilot';

const ICON: Record<CheckState, typeof Check> = {
  good: Check,
  watch: CircleAlert,
  fix: XCircle,
  unknown: CircleHelp,
};
const ICON_TONE: Record<CheckState, string> = {
  good: 'text-ok',
  watch: 'text-status-warn',
  fix: 'text-danger',
  unknown: 'text-fg-3',
};
const VERDICT_WORD: Record<CheckState, string> = {
  good: 'Ready to ship',
  watch: 'Check first',
  fix: 'Fix first',
  unknown: 'Not enough data',
};

/**
 * Before an update ships: code review, crash risk and A/B checks. After it ships: a 24-hour
 * watch on players and crashes with rollback advice. Advice only: shipLua never rolls back.
 */
export function UpdateAutopilot({ release }: { release: ReleaseDetailDto }) {
  const now = Date.now();
  if (!release.projectId) return null;
  if (release.status === 'RELEASED') {
    return isWatchable(release.releasedAt, now) ? (
      <AfterShipWatch
        release={release}
        releasedAt={release.releasedAt}
        projectId={release.projectId}
      />
    ) : null;
  }
  if (release.status === 'CANCELED') return null;
  return <Preflight release={release} projectId={release.projectId} />;
}

function Preflight({ release, projectId }: { release: ReleaseDetailDto; projectId: string }) {
  const { org, href } = useOrg();
  const ask = useAskBrain();
  const project = (useProjects(org.id).data ?? []).find((p) => p.id === projectId);
  const insights = useInsights(org.id, projectId);
  const running = useExperiments(org.id, projectId, 'RUNNING');
  if (!project) return null;

  const crashes = insights.isPending
    ? undefined
    : (insights.data?.metrics.find((m) => m.metric === 'ClientCrashRate15m') ?? null);
  const checks = preflight({
    project,
    crashes,
    runningTests: running.isPending ? null : running.isError ? null : (running.data?.length ?? 0),
    now: Date.now(),
  });
  const verdict = preflightVerdict(checks);
  const taskList = release.tasks
    .slice(0, 8)
    .map((t) => t.title)
    .join('; ');

  return (
    <DashCard
      title={
        <span className="flex items-center gap-2">
          <Plane aria-hidden className="size-3.5 text-brand" />
          Pre-flight
        </span>
      }
      description="Three checks before you publish this update in Studio."
      actions={
        <VerdictChip
          verdict={verdict === 'unknown' ? 'unknown' : verdict}
          label={VERDICT_WORD[verdict]}
        />
      }
    >
      <ul className="space-y-2.5">
        {checks.map((check) => {
          const Icon = ICON[check.state];
          return (
            <li key={check.id} className="flex items-start gap-2 text-[13px]">
              <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', ICON_TONE[check.state])} />
              <span className="min-w-0">
                <span className="font-medium text-fg">{check.title}</span>
                <span className="sr-only"> ({VERDICT_WORD[check.state]})</span>
                <span className="text-fg-2"> · {check.detail}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        {checks.find((c) => c.id === 'review')?.state !== 'good' ? (
          <Button asChild size="sm" variant="secondary">
            <Link href={href(`/experiences/${projectId}/reviews`)}>Open code review</Link>
          </Button>
        ) : null}
        {ask ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              ask(
                `I'm about to ship the update "${release.name}" for ${project.name}.${taskList ? ` It includes: ${taskList}.` : ''} Which one change is riskiest, and should it go out as an A/B test first? If yes, draft the test: the variants, the main metric, and how long to run it.`,
              )
            }
          >
            <Sparkles aria-hidden className="size-3.5" />
            Suggest an A/B test
          </Button>
        ) : null}
      </div>
    </DashCard>
  );
}

function AfterShipWatch({
  release,
  releasedAt,
  projectId,
}: {
  release: ReleaseDetailDto;
  releasedAt: string;
  projectId: string;
}) {
  const { org } = useOrg();
  const project = (useProjects(org.id).data ?? []).find((p) => p.id === projectId);
  const universeId = project?.robloxUniverseId ?? '';
  const intel = useMarketIntel(universeId);
  const impact = useReleaseImpact(org.id, release.id);
  const watch = watchUpdate({
    releasedAt,
    hourly: intel.data?.hourly ?? [],
    impact: impact.data,
    now: Date.now(),
  });
  const rollback = watch.verdict === 'drop';
  const hub = discoveryUrl(universeId || null);

  return (
    <DashCard
      title={
        <span className="flex items-center gap-2">
          <Eye aria-hidden className="size-3.5 text-brand" />
          {watch.done ? '24-hour watch: done' : `Watching: hour ${watch.hours} of ${WATCH_HOURS}`}
        </span>
      }
      description="Players and crashes since this update, against the same hours the day before."
      actions={
        <VerdictChip
          verdict={
            rollback
              ? 'fix'
              : watch.verdict === 'steady' || watch.verdict === 'up'
                ? 'good'
                : 'unknown'
          }
          label={
            rollback
              ? 'Consider rollback'
              : watch.verdict === 'up'
                ? 'Going well'
                : watch.verdict === 'steady'
                  ? 'Steady'
                  : 'Watching'
          }
        />
      }
    >
      <div
        className="h-1 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-label="Hours watched"
        aria-valuemin={0}
        aria-valuemax={WATCH_HOURS}
        aria-valuenow={watch.hours}
      >
        <div
          className={cn('h-full rounded-full', rollback ? 'bg-danger' : 'bg-brand')}
          style={{ width: `${(watch.hours / WATCH_HOURS) * 100}%` }}
        />
      </div>
      {watch.after !== null && watch.before !== null ? (
        <p className="mt-3 text-[13px] text-fg-2 tabular-nums">
          About {Math.round(watch.after).toLocaleString('en')} players an hour since release,
          against {Math.round(watch.before).toLocaleString('en')} in the same hours yesterday.
        </p>
      ) : null}
      <p className={cn('mt-2 text-[13px]', rollback ? 'font-medium text-danger' : 'text-fg')}>
        {watch.advice}
      </p>
      {rollback ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {hub ? (
            <Button asChild size="sm" variant="secondary">
              <a href={hub} target="_blank" rel="noreferrer">
                Open Creator Hub
              </a>
            </Button>
          ) : null}
          <span className="text-2xs text-fg-3">
            shipLua never rolls back for you. In Creator Hub, open the place’s Version History and
            restore the version before this update.
          </span>
        </div>
      ) : null}
    </DashCard>
  );
}
