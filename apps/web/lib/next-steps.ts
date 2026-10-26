import type {
  AssistantRunDto,
  FeedbackItemDto,
  GameProfileDto,
  ProjectDto,
} from '@luaflow/contracts';

export type StepKind = 'urgent' | 'audit' | 'profile' | 'feedback' | 'themes' | 'plan';

export interface Step {
  key: string;
  kind: StepKind;
  title: string;
  detail: string;
  href: string;
  /** Lower comes first. */
  rank: number;
}

const DAY = 86_400_000;
const CADENCE_DAYS = { WEEKLY: 7, BIWEEKLY: 14, MONTHLY: 30, IRREGULAR: null } as const;

/**
 * What to do next for one game, from its real state only. Pure, so it is easy to test and the
 * page never suggests something based on data it does not have.
 */
export function stepsFor(
  project: ProjectDto,
  profile: GameProfileDto | undefined,
  feedback: { items: FeedbackItemDto[]; total: number } | undefined,
  runs: AssistantRunDto[] | undefined,
  base: string,
  now = Date.now(),
): Step[] {
  const steps: Step[] = [];
  const page = (tab: string) => `${base}/experiences/${project.id}?tab=${tab}`;
  const urgent = project.openFindings.CRITICAL + project.openFindings.HIGH;
  if (urgent > 0) {
    steps.push({
      key: `${project.id}:urgent`,
      kind: 'urgent',
      title: `Fix ${urgent} urgent ${urgent === 1 ? 'issue' : 'issues'} in ${project.name}`,
      detail: 'Critical and high findings from the latest audit.',
      href: page('findings'),
      rank: 0,
    });
  }
  if (!project.lastAudit) {
    steps.push({
      key: `${project.id}:audit`,
      kind: 'audit',
      title: `Run the first audit of ${project.name}`,
      detail: 'Finds purchase bugs, unsafe remotes and data loss risks in your scripts.',
      href: `${base}/experiences/${project.id}`,
      rank: 1,
    });
  }
  if (profile && !profile.updatedAt) {
    steps.push({
      key: `${project.id}:profile`,
      kind: 'profile',
      title: `Tell LuaFlow about ${project.name}`,
      detail: 'Genre, players and goals, so suggestions fit your game. Takes two minutes.',
      href: page('assistant'),
      rank: 3,
    });
  }
  if (feedback && feedback.total === 0) {
    steps.push({
      key: `${project.id}:feedback`,
      kind: 'feedback',
      title: `Add player feedback for ${project.name}`,
      detail: 'Paste comments from Discord or Roblox, or upload a CSV.',
      href: page('feedback'),
      rank: 4,
    });
  }
  if (feedback && runs && feedback.total > 0) {
    const lastThemes = runs.find((r) => r.task === 'FEEDBACK_THEMES' && r.status === 'SUCCEEDED');
    const since = lastThemes ? new Date(lastThemes.createdAt).getTime() : 0;
    const fresh = feedback.items.filter((f) => new Date(f.createdAt).getTime() > since).length;
    if (fresh > 0) {
      steps.push({
        key: `${project.id}:themes`,
        kind: 'themes',
        title: `See what players are saying about ${project.name}`,
        detail: `${fresh}${fresh === feedback.items.length && feedback.total > fresh ? '+' : ''} new ${fresh === 1 ? 'comment' : 'comments'} since the last summary.`,
        href: page('assistant'),
        rank: 2,
      });
    }
  }
  if (profile && runs) {
    const lastPlan = runs.find((r) => r.task === 'UPDATE_PLAN' && r.status === 'SUCCEEDED');
    const planAge = lastPlan ? (now - new Date(lastPlan.createdAt).getTime()) / DAY : Infinity;
    const next = profile.nextUpdateAt
      ? new Date(`${profile.nextUpdateAt}T00:00:00Z`).getTime()
      : null;
    const daysToNext = next === null ? null : Math.ceil((next - now) / DAY);
    const cadence = profile.updateCadence ? CADENCE_DAYS[profile.updateCadence] : null;
    const dueSoon = daysToNext !== null && daysToNext >= 0 && daysToNext <= 10 && planAge > 3;
    const stale = cadence !== null && planAge > cadence;
    if (dueSoon || stale) {
      steps.push({
        key: `${project.id}:plan`,
        kind: 'plan',
        title: `Plan the next ${project.name} update`,
        detail:
          dueSoon && daysToNext !== null
            ? daysToNext === 0
              ? 'Your next update is planned for today.'
              : `Your next update is planned in ${daysToNext} ${daysToNext === 1 ? 'day' : 'days'}.`
            : lastPlan
              ? 'Your last plan is older than your update rhythm.'
              : 'No plan yet for your next update.',
        href: page('assistant'),
        rank: 1,
      });
    }
  }
  return steps;
}
