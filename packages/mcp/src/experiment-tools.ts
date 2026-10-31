import {
  ExperimentPlanRequestSchema,
  IdSchema,
  type ExperimentPlanDto,
  type ExperimentPlanRequest,
} from '@luaflow/contracts';
import { experimentIdeas } from '@luaflow/playbook';
import { z } from 'zod';
import type { McpAnalytics, McpPlaybook, Tool } from './tools.js';

const SIZING =
  'Run time comes from the last 28 days of shipLua SDK players and is an estimate: tests never run under a full week, and the end date is kept rather than stopping at the first good-looking day.';

/** Sizing a test, and turning playbook ideas that fit the game into test outlines. Read-only. */
export function experimentPlanningTools(
  analytics: McpAnalytics,
  playbook: McpPlaybook | undefined,
): Tool[] {
  const tools: Tool[] = [
    {
      name: 'plan_experiment',
      title: 'Size an experiment',
      description: `How many players per variant and how many days an A/B test needs to detect a given relative change (plannedMde, 0.1 = 10%) in one metric, from the experience's recent traffic and baseline. Use it before propose_experiment and set plannedEndAt from estimatedDays. When estimatedDays is null, say why (too little data, or more than four weeks) instead of guessing. ${SIZING}`,
      input: z.object({ projectId: IdSchema, plan: ExperimentPlanRequestSchema }).strict(),
      action: 'analytics.read',
      run: (caller, args) => {
        const { projectId, plan } = args as { projectId: string; plan: ExperimentPlanRequest };
        return analytics.planExperiment(caller.ctx, projectId, plan);
      },
    },
  ];
  if (playbook) {
    tools.push({
      name: 'get_experiment_ideas',
      title: 'Experiment ideas',
      description: `Up to three A/B tests drawn from playbook ideas that fit this game (from its playbook check: weak numbers and the team's checklist), each with a suggested remote config key, what the test variant changes, a primary metric, guardrails, a planned effect size and its estimated run time. They are outlines, not measurements: adapt the change to the game, then draft it with propose_experiment and its playbookRef. An empty list means no testable idea fits yet; say so rather than inventing one. ${SIZING}`,
      input: z.object({ projectId: IdSchema }).strict(),
      action: 'analytics.read',
      run: async (caller, args) => {
        const { projectId } = args as { projectId: string };
        const check = await playbook.check(caller.ctx, projectId);
        const ideas = experimentIdeas(check);
        const sized: (ReturnType<typeof experimentIdeas>[number] & { plan: ExperimentPlanDto })[] =
          [];
        for (const idea of ideas) {
          const plan = await analytics.planExperiment(caller.ctx, projectId, {
            primaryMetric: idea.primaryMetric,
            plannedMde: idea.plannedMde,
            variants: 2,
            enrollmentPercent: 100,
          });
          sized.push({ ...idea, plan });
        }
        return {
          stage: check.stage,
          ideas: sized.map(({ entry: _entry, ref, ...idea }) => ({ ...idea, playbookRef: ref })),
          unanswered: check.unanswered.length,
          note: 'Playbook ideas are general guidance; only the test result says whether one works in this game.',
        };
      },
    });
  }
  return tools;
}
