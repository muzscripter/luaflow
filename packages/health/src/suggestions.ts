import type { AdVerdict, AiSuggestionDto } from '@luaflow/contracts';
import { covers, upcomingSeasons } from './seasons.js';

export interface SuggestionFacts {
  today: string;
  project: { id: string; name: string } | null;
  /** Planned or running events and releases, with their dates as YYYY-MM-DD. */
  plans: { name: string; from: string | null; to: string | null }[];
  signals: {
    id: string;
    metricLabel: string;
    statement: string;
    projectId: string;
    releaseId: string;
    releaseName: string;
  }[];
  /** For the focused experience, when analytics are stored. */
  crash: { trend: 'better' | 'worse' | 'steady' | 'unknown'; change: number | null } | null;
  players: { trend: 'better' | 'worse' | 'steady' | 'unknown'; change: number | null } | null;
  adVerdict: AdVerdict | null;
  runningCampaigns: number;
}

const pct = (change: number | null) =>
  change === null ? '' : ` (${change > 0 ? '+' : '−'}${Math.abs(Math.round(change * 100))}%)`;

/**
 * Fixed checks over stored facts that become suggested questions for a new conversation. Plain
 * code decides when to suggest; the AI only answers once a member picks one, and every prompt
 * asks it to keep what was measured apart from what might explain it.
 */
export function buildSuggestions(facts: SuggestionFacts): AiSuggestionDto[] {
  const out: AiSuggestionDto[] = [];
  const game = facts.project?.name ?? 'our game';
  const projectId = facts.project?.id ?? null;

  for (const signal of facts.signals.slice(0, 2)) {
    out.push({
      id: `signal:${signal.id}`,
      kind: 'release_signal',
      title: `Why did ${signal.metricLabel.toLowerCase()} move after ${signal.releaseName}?`,
      reason: signal.statement,
      prompt: `${signal.statement} Look at what shipped in ${signal.releaseName} and what else happened that week, and tell me what to check first. Keep what was measured apart from what might explain it.`,
      projectId: signal.projectId,
      releaseId: signal.releaseId,
      eventId: null,
    });
  }

  const hasGameData =
    facts.project !== null &&
    (facts.signals.length > 0 ||
      facts.crash !== null ||
      facts.players !== null ||
      facts.runningCampaigns > 0);
  // A holiday prompt with no stored players, crashes or campaigns is not about this studio.
  if (hasGameData) {
    for (const { season, date, days } of upcomingSeasons(facts.today)) {
      if (facts.plans.some((plan) => covers(season, date, plan))) continue;
      const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
      const small = days <= 7;
      out.push({
        id: `season:${season.key}:${date}`,
        kind: 'season',
        title: small
          ? `${season.name} is ${when}: plan a quick themed event?`
          : `Plan a ${season.name} update for ${game}?`,
        reason: `${season.name} is ${when} and no event or release is planned for it.`,
        prompt: small
          ? `${season.name} is ${when} (${date}) and nothing is planned for it. Look at ${game} and suggest a small themed event we can still run in time: what to change, the tasks with sizes, and when to announce it. Keep it doable in ${days} days.`
          : `${season.name} is on ${date}, ${days} days away, and nothing is planned for it. Look at ${game} and propose a ${season.name} update: what to add, a release plan with tasks, and a LiveOps event around it.`,
        projectId,
        releaseId: null,
        eventId: null,
      });
      break;
    }
  }

  if (facts.runningCampaigns > 0 && facts.adVerdict === 'lower_ad_spend') {
    out.push({
      id: `ads:lower:${projectId ?? 'studio'}`,
      kind: 'ads',
      title: 'Home is sending players: lower the ad budget?',
      reason: `Home recommendations bring more of ${game}’s new players than ads while a campaign is running.`,
      prompt: `Home recommendations bring clearly more new players to ${game} than ads, and a campaign is marked running. Should we lower ad spend, and by how much per step? Use the acquisition mix, say how to check after each cut, and say what you cannot tell without our spend numbers.`,
      projectId,
      releaseId: null,
      eventId: null,
    });
  } else if (facts.runningCampaigns > 0 && facts.players?.trend === 'better') {
    out.push({
      id: `ads:growing:${projectId ?? 'studio'}`,
      kind: 'ads',
      title: 'Players are growing: still need the same ad budget?',
      reason: `Daily players are up${pct(facts.players.change)} while a campaign is running.`,
      prompt: `Daily active users for ${game} rose${pct(facts.players.change)} this week while a campaign is marked running. Help me judge whether to keep, lower or move the ad budget: compare against the campaign numbers we entered, and say what we cannot tell without attribution data.`,
      projectId,
      releaseId: null,
      eventId: null,
    });
  }

  if (facts.crash?.trend === 'worse' && !out.some((s) => s.kind === 'release_signal')) {
    out.push({
      id: `stability:${projectId ?? 'studio'}`,
      kind: 'stability',
      title: `Crash rate is up${pct(facts.crash.change)}: find the cause?`,
      reason: `${game}’s crash rate rose this week against last week.`,
      prompt: `${game}'s crash rate rose${pct(facts.crash.change)} this week. Check recent releases, open Guardian findings and tasks, and suggest what to look at first. Keep what was measured apart from what might explain it.`,
      projectId,
      releaseId: null,
      eventId: null,
    });
  }

  return out.slice(0, 4);
}
