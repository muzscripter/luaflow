import type { InsightMetricId } from '@luaflow/contracts';

/** Short “what this means” copy for dashboard metrics, with a Learn lesson to open next. */
export interface MetricMeaning {
  title: string;
  body: string;
  lesson: string;
}

const MEANINGS: Partial<Record<InsightMetricId, MetricMeaning>> = {
  DailyActiveUsers: {
    title: 'Daily active users',
    body: 'Unique players who joined this experience at least once that day, as Roblox reports.',
    lesson: 'analytics-basics',
  },
  PeakConcurrentPlayers: {
    title: 'Peak concurrent',
    body: 'The highest number of players in the experience at the same time that day.',
    lesson: 'analytics-basics',
  },
  ForwardD1Retention: {
    title: 'D1 retention',
    body: 'Share of that day’s new players who came back the next day. Judging it needs a week of data.',
    lesson: 'retention',
  },
  ForwardD7Retention: {
    title: 'D7 retention',
    body: 'Share of that day’s new players who came back seven days later — a check on the weekly loop.',
    lesson: 'retention',
  },
  ForwardD30Retention: {
    title: 'D30 retention',
    body: 'Share who returned 30 days later. The series always lags by a month; short ranges look empty.',
    lesson: 'retention',
  },
  AverageSessionLengthMinutes: {
    title: 'Session length',
    body: 'Typical minutes in one visit. Pair it with retention before calling a session “too short”.',
    lesson: 'retention',
  },
  AveragePlayTimeMinutesPerDAU: {
    title: 'Playtime per daily player',
    body: 'Minutes across all sessions that day, per daily player. Useful for depth, not just first-session quality.',
    lesson: 'retention',
  },
  DailyRevenue: {
    title: 'Daily revenue',
    body: 'Robux earned that day for this experience, as Roblox reports. Pair it with retention before celebrating a spike.',
    lesson: 'monetization',
  },
  PayingUsersCVR: {
    title: 'Payer conversion',
    body: 'Share of daily players who spent Robux that day. A price test that lifts revenue but burns payers is still a trade-off.',
    lesson: 'monetization',
  },
  ClientCrashRate15m: {
    title: 'Client crash rate',
    body: 'Share of sessions with a client crash in a 15-minute window. Spikes after an update usually mean a place or asset issue.',
    lesson: 'analytics-basics',
  },
};

export function metricMeaning(id: InsightMetricId): MetricMeaning | undefined {
  return MEANINGS[id];
}
