'use client';

import type { GameGoalDto, InsightMetricDto, InsightMetricId } from '@luaflow/contracts';
import { Target, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DashCard, VerdictChip } from '@/components/dash';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { errorMessage } from '@/lib/api-errors';
import { useGameGoalMutations, useGameGoals } from '@/lib/game-goals';
import { latestDay, shiftDay } from '@/lib/game-metrics';
import {
  GOAL_LABEL,
  GOAL_METRICS,
  inputFromTarget,
  readGoal,
  suggestGoals,
  SUGGEST_DAYS,
  targetFromInput,
  type GoalLabel,
  type GoalReading,
} from '@/lib/goals';
import { formatMetric } from '@/lib/insights';
import type { Verdict } from '@/lib/scorecard';
import { useExperience } from './experience-context';
import { useGameInsights } from './game-metrics';

const CHIP: Record<GoalLabel, Verdict> = { reachable: 'good', stretch: 'watch', big: 'fix' };

/** The saved goals read against today's numbers, for the card and the "goal at risk" alert. */
export function useGoalReadings() {
  const { org, can } = useOrg();
  const { project } = useExperience();
  const { data } = useGameInsights();
  const goals = useGameGoals(org.id, project.id, can('analytics.read'));
  const readings = useMemo(() => {
    if (!data || !goals.data) return [];
    const end = latestDay(data.metrics);
    if (!end) return [];
    return goals.data.items.flatMap((goal) => {
      const metric = data.metrics.find((m) => m.metric === goal.metric);
      if (!metric) return [];
      const reading = readGoal({
        metric,
        benchmark: data.benchmarks.find((b) => b.metric === goal.metric),
        target: goal.target,
        deadline: goal.deadline,
        end,
        format: (v) => formatMetric(metric.unit, v),
      });
      return reading ? [{ goal, metric, reading }] : [];
    });
  }, [data, goals.data]);
  return { readings, loading: goals.isPending };
}

/** The first saved goal the current pace misses, said in one line for the Next step bar. */
export function goalAtRiskText(
  readings: { goal: GameGoalDto; metric: InsightMetricDto; reading: GoalReading }[],
): string | null {
  const behind = readings.find((r) => r.reading.behind);
  if (!behind) return null;
  const { goal, metric, reading } = behind;
  return `${metric.label} ${formatMetric(metric.unit, goal.target)} by ${shortDate(goal.deadline)}. At the current pace, about ${formatMetric(metric.unit, reading.pace)}.`;
}

/**
 * Realistic goals for this game: suggested ones per metric, each labelled honestly, and the
 * studio's own goals with the same label, kept up to date as Roblox's numbers move.
 */
export function GoalsCard() {
  const { org, csrfToken, can } = useOrg();
  const { project } = useExperience();
  const { data } = useGameInsights();
  const { readings, loading } = useGoalReadings();
  const mutations = useGameGoalMutations(org.id, project.id, csrfToken);
  const toast = useToast();
  const canSave = can('analytics.save');
  const metrics = (data?.metrics ?? []).filter(
    (m) => GOAL_METRICS.includes(m.metric) && m.points.length >= 7,
  );
  const [picked, setPicked] = useState<InsightMetricId | null>(null);
  const metric = metrics.find((m) => m.metric === picked) ?? metrics[0];
  if (!data || metrics.length === 0 || !metric) return null;
  const end = latestDay(data.metrics)!;
  const benchmark = data.benchmarks.find((b) => b.metric === metric.metric);
  const suggestions = suggestGoals(metric, benchmark, end);

  const save = (target: number, deadline: string) =>
    mutations.add.mutate(
      { metric: metric.metric, target, deadline },
      {
        onSuccess: () => toast({ title: 'Goal set', description: 'It shows on Game home.' }),
        onError: (error) => toast({ title: 'Goal not set', description: errorMessage(error) }),
      },
    );

  return (
    <div id="goals" className="scroll-mt-20">
      <DashCard
        title="Goals"
        description="Honest labels from this game’s pace and similar games"
        padding="none"
      >
        {readings.length > 0 ? (
          <ul className="divide-y divide-line border-b border-line">
            {readings.map(({ goal, metric: m, reading }) => (
              <li key={goal.id} className="flex items-start gap-3 px-3 py-2.5">
                <VerdictChip
                  verdict={CHIP[reading.label]}
                  label={GOAL_LABEL[reading.label]}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium text-fg">
                    {m.label}: {formatMetric(m.unit, goal.target)} by {shortDate(goal.deadline)}
                  </p>
                  <p className="text-xs text-fg-3">
                    Now {formatMetric(m.unit, reading.current)}. {reading.why}
                  </p>
                </div>
                {canSave ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove goal ${m.label}`}
                    disabled={mutations.remove.isPending}
                    onClick={() => mutations.remove.mutate(goal.id)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : loading ? null : (
          <p className="flex items-center gap-2 border-b border-line px-3 py-2.5 text-sm text-fg-2">
            <Target aria-hidden className="size-4 text-fg-3" />
            No goals yet. Pick one below, or set your own.
          </p>
        )}

        <div className="space-y-2 px-3 py-2.5">
          <label className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
            Suggested for
            <span className="min-w-44">
              <Select
                value={metric.metric}
                onChange={(e) => setPicked(e.target.value as InsightMetricId)}
                aria-label="Metric for goals"
              >
                {metrics.map((m) => (
                  <option key={m.metric} value={m.metric}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </span>
            in the next {SUGGEST_DAYS} days
          </label>
          <ul className="grid gap-2 sm:grid-cols-3">
            {suggestions.map((s) => {
              const r = readGoal({
                metric,
                benchmark,
                target: s.target,
                deadline: s.deadline,
                end,
                format: (v) => formatMetric(metric.unit, v),
              });
              return (
                <li key={s.label} className="flex flex-col gap-1.5 rounded-md p-2.5 hairline">
                  <VerdictChip
                    verdict={CHIP[s.label]}
                    label={GOAL_LABEL[s.label]}
                    className="self-start"
                  />
                  <span className="text-lg font-semibold text-fg tabular-nums">
                    {formatMetric(metric.unit, s.target)}
                  </span>
                  <span className="flex-1 text-2xs text-fg-3">{r?.why}</span>
                  {canSave ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={mutations.add.isPending}
                      onClick={() => save(s.target, s.deadline)}
                    >
                      Set this goal
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {canSave ? (
            <OwnGoal metric={metric} benchmark={benchmark} end={end} onSave={save} />
          ) : null}
        </div>
      </DashCard>
    </div>
  );
}

function OwnGoal({
  metric,
  benchmark,
  end,
  onSave,
}: {
  metric: InsightMetricDto;
  benchmark: Parameters<typeof readGoal>[0]['benchmark'];
  end: string;
  onSave: (target: number, deadline: string) => void;
}) {
  const [typed, setTyped] = useState('');
  const [deadline, setDeadline] = useState(() => shiftDay(end, 30));
  const value = Number(typed);
  const valid = typed.trim() !== '' && Number.isFinite(value) && value >= 0;
  const target = valid ? targetFromInput(metric, value) : null;
  const reading =
    target === null
      ? null
      : readGoal({
          metric,
          benchmark,
          target,
          deadline,
          end,
          format: (v) => formatMetric(metric.unit, v),
        });
  const unit =
    metric.unit === 'share' || metric.unit === 'percent'
      ? '%'
      : metric.unit === 'minutes'
        ? 'min'
        : metric.unit === 'robux'
          ? 'R$'
          : 'players';
  const now = reading ? inputFromTarget(metric, reading.current) : null;
  return (
    <form
      className="space-y-1.5 border-t border-line pt-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (target !== null) onSave(target, deadline);
      }}
    >
      <p className="text-xs text-fg-3">Or set your own and get the same honest label:</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-28">
          <Input
            inputMode="decimal"
            aria-label={`Target (${unit})`}
            placeholder={now !== null ? String(Math.round(now * 10) / 10) : unit}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </span>
        <span className="text-xs text-fg-3">{unit} by</span>
        <span className="w-40">
          <Input
            type="date"
            aria-label="Goal date"
            value={deadline}
            min={shiftDay(end, 1)}
            onChange={(e) => e.target.value && setDeadline(e.target.value)}
          />
        </span>
        <Button size="sm" type="submit" disabled={target === null}>
          Set goal
        </Button>
        {reading ? (
          <VerdictChip verdict={CHIP[reading.label]} label={GOAL_LABEL[reading.label]} />
        ) : null}
      </div>
      {reading ? <p className="text-2xs text-fg-3">{reading.why}</p> : null}
    </form>
  );
}

function shortDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
