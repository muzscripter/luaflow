/**
 * Studio Home is six plain questions. Each gets a one-line answer built only from numbers the
 * page already loaded; the details sit behind "Show more". Nothing here guesses a value: when a
 * count is unknown the answer says so instead of claiming zero.
 */

import { formatNumber, plural, timeAgo } from './format';

export const HOME_QUESTIONS = [
  { id: 'how', title: 'How is my game doing?' },
  { id: 'changed', title: 'What changed?' },
  { id: 'why', title: 'Why?' },
  { id: 'focus', title: 'What should I focus on?' },
  { id: 'monitored', title: 'What is being monitored?' },
  { id: 'queue', title: 'What is scheduled, running or waiting for approval?' },
] as const;

export type HomeQuestionId = (typeof HOME_QUESTIONS)[number]['id'];

/** Drives the status dot next to an answer (the --color-status-* tokens). */
export type AnswerTone = 'ok' | 'warn' | 'danger' | 'neutral';

export interface HomeAnswer {
  tone: AnswerTone;
  text: string;
}

const UNKNOWN: HomeAnswer = { tone: 'neutral', text: 'Checking…' };

/** Q2 and Q3 before the studio has a game: nothing can have moved, so no green "Good" dot. */
export const NO_GAME_CHANGES: HomeAnswer = {
  tone: 'neutral',
  text: 'Nothing to compare until a game is added.',
};

const listNames = (names: string[]): string => {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
};

/** Studio total from per-game counts; null unless every count is known (never a partial sum). */
export function totalPlaying(counts: (number | null)[]): number | null {
  if (counts.length === 0 || counts.some((count) => count === null)) return null;
  return counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
}

/** Q1. Players right now, and how many weekly numbers went the wrong way. */
export function howAnswer(input: {
  games: number;
  linked: number;
  /** Players now across linked games; null while Roblox has not answered. */
  playing: number | null;
  /** Weekly metrics that moved the wrong way / the right way, across games. */
  worse: number;
  better: number;
  /** True while the weekly numbers are still loading. */
  checking?: boolean;
}): HomeAnswer {
  if (input.games === 0)
    return { tone: 'neutral', text: 'No game yet. Add one to see how it does.' };
  if (input.linked === 0) {
    return { tone: 'neutral', text: 'Link a Roblox game to see its players and numbers.' };
  }
  const now =
    input.playing === null
      ? `${plural(input.linked, 'game')} linked. Player count not available yet.`
      : `${formatNumber(input.playing)} playing across ${plural(input.linked, 'game')} right now.`;
  if (input.worse > 0) {
    return {
      tone: 'warn',
      text: `${now} ${plural(input.worse, 'number')} moved the wrong way this week.`,
    };
  }
  if (input.better > 0) return { tone: 'ok', text: `${now} This week looks steady or better.` };
  if (input.checking) return { tone: 'neutral', text: `${now} Reading this week’s numbers…` };
  return { tone: 'neutral', text: `${now} No weekly numbers from Roblox yet.` };
}

export interface SignalBrief {
  level: 'warning' | 'info';
  release: string;
}

/** Q2. Metrics that moved in the week after a recent update. */
export function changedAnswer(signals: SignalBrief[] | undefined): HomeAnswer {
  if (!signals) return UNKNOWN;
  const warnings = signals.filter((s) => s.level === 'warning').length;
  if (warnings > 0) {
    return {
      tone: 'warn',
      text: `${plural(warnings, 'number')} moved the wrong way after an update.`,
    };
  }
  if (signals.length > 0) {
    return { tone: 'neutral', text: `${plural(signals.length, 'number')} moved after an update.` };
  }
  return { tone: 'ok', text: 'No numbers moved after your recent updates.' };
}

/** Q3. What lines up with the changes: the updates they followed, and open critical findings. */
export function whyAnswer(input: {
  signals: SignalBrief[] | undefined;
  criticalFindings: number;
}): HomeAnswer {
  const releases = [...new Set((input.signals ?? []).map((s) => s.release))];
  const parts: string[] = [];
  if (releases.length > 0) {
    parts.push(
      `The changes came after ${listNames(releases.slice(0, 3))}${releases.length > 3 ? ' and others' : ''}. That is timing, not proof.`,
    );
  }
  if (input.criticalFindings > 0) {
    parts.push(`${plural(input.criticalFindings, 'critical code issue')} still open.`);
  }
  if (parts.length === 0) {
    if (!input.signals) return UNKNOWN;
    return { tone: 'ok', text: 'Nothing to explain right now. Ask shipLua about any number.' };
  }
  return { tone: input.criticalFindings > 0 ? 'danger' : 'neutral', text: parts.join(' ') };
}

/** Q4. What needs a person today, from the briefing's attention list and the next update. */
export function focusAnswer(input: {
  attention: { level: 'critical' | 'warning' }[];
  releases: { name: string; targetDate: string | null; readiness: { percent: number } }[];
  today: string;
  empty: boolean;
}): HomeAnswer {
  if (input.empty) {
    return { tone: 'neutral', text: 'Nothing on the board yet. Add a task or plan an update.' };
  }
  const critical = input.attention.filter((item) => item.level === 'critical').length;
  const total = input.attention.length;
  const parts: string[] = [];
  if (total === 0) parts.push('Nothing needs you right now.');
  else if (critical > 0)
    parts.push(`${total} ${total === 1 ? 'thing needs' : 'things need'} you, ${critical} urgent.`);
  else parts.push(`${total} ${total === 1 ? 'thing needs' : 'things need'} a look.`);
  const release = input.releases.find((r) => r.targetDate);
  if (release?.targetDate) {
    const days = Math.round(
      (Date.parse(`${release.targetDate}T00:00:00Z`) - Date.parse(`${input.today}T00:00:00Z`)) /
        86_400_000,
    );
    const when =
      days < 0
        ? 'is past its date'
        : days === 0
          ? 'is due today'
          : days === 1
            ? 'is due tomorrow'
            : `is due in ${days} days`;
    parts.push(`${release.name} ${when} at ${release.readiness.percent}%.`);
  }
  return { tone: critical > 0 ? 'danger' : total > 0 ? 'warn' : 'ok', text: parts.join(' ') };
}

export interface ScheduledBrief {
  enabled: boolean;
  nextRunAt: string | null;
}

/** Q5. Agents that check the studio on a schedule, and how many games have a code review. */
export function monitoredAnswer(input: {
  scheduled: ScheduledBrief[] | undefined;
  games: number;
  reviewed: number;
}): HomeAnswer {
  if (!input.scheduled) return UNKNOWN;
  const active = input.scheduled.filter((s) => s.enabled && s.nextRunAt).length;
  const paused = input.scheduled.length - active;
  const parts: string[] = [];
  if (active > 0) {
    parts.push(
      `${plural(active, 'agent')} ${active === 1 ? 'checks' : 'check'} your studio on a schedule.`,
    );
  } else if (paused > 0) {
    parts.push(`${plural(paused, 'scheduled agent')} ${paused === 1 ? 'is' : 'are'} paused.`);
  } else {
    parts.push('No agent checks your studio on a schedule yet.');
  }
  if (input.games > 0) {
    parts.push(
      input.reviewed === 0
        ? 'No game has a code review yet.'
        : input.reviewed >= input.games
          ? `${input.games === 1 ? 'Your game has' : 'Every game has'} a code review.`
          : `${formatNumber(input.reviewed)} of ${formatNumber(input.games)} games have a code review.`,
    );
  }
  return { tone: active > 0 ? 'ok' : paused > 0 ? 'warn' : 'neutral', text: parts.join(' ') };
}

/** Q6. What waits for a person, what runs now, and when the next scheduled check starts. */
export function queueAnswer(
  input: {
    awaiting: number | undefined;
    running: number;
    scheduled: ScheduledBrief[] | undefined;
  },
  now = Date.now(),
): HomeAnswer {
  if (input.awaiting === undefined) return UNKNOWN;
  const next = nextRun(input.scheduled ?? []);
  const parts: string[] = [];
  if (input.awaiting > 0) parts.push(`${formatNumber(input.awaiting)} waiting for your approval.`);
  if (input.running > 0) parts.push(`${formatNumber(input.running)} running now.`);
  if (next) {
    parts.push(
      new Date(next).getTime() <= now
        ? 'Next check is due now.'
        : `Next check ${timeAgo(next, now)}.`,
    );
  }
  if (parts.length === 0) return { tone: 'ok', text: 'Nothing is running or waiting for you.' };
  return { tone: input.awaiting > 0 ? 'warn' : 'neutral', text: parts.join(' ') };
}

/** The earliest next run among enabled scheduled agents. */
export function nextRun(scheduled: ScheduledBrief[]): string | null {
  let best: string | null = null;
  for (const item of scheduled) {
    if (!item.enabled || !item.nextRunAt) continue;
    if (!best || item.nextRunAt < best) best = item.nextRunAt;
  }
  return best;
}

/** Weekly metric trends counted across games: wrong-way and right-way moves. */
export function trendCounts(metrics: { trend: string }[]): { worse: number; better: number } {
  let worse = 0;
  let better = 0;
  for (const m of metrics) {
    if (m.trend === 'worse') worse += 1;
    else if (m.trend === 'better') better += 1;
  }
  return { worse, better };
}

/** The few numbers Home shows per game, in this order, when Roblox reported them. */
export const VITAL_METRICS = ['DailyActiveUsers', 'ForwardD1Retention', 'DailyRevenue'] as const;

export function pickVitals<T extends { metric: string; recent: number | null }>(metrics: T[]): T[] {
  return VITAL_METRICS.flatMap((id) => {
    const found = metrics.find((m) => m.metric === id && m.recent !== null);
    return found ? [found] : [];
  });
}
