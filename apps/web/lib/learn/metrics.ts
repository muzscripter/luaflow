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

/** The same idea for metrics counted from the shipLua SDK, keyed by their analytics ids. */
const SDK_MEANINGS: Record<string, MetricMeaning> = {
  'sdk.active_users': {
    title: 'Active users',
    body: 'Different players your servers reported in this period. One player counts once, however often they join.',
    lesson: 'analytics-basics',
  },
  'sdk.new_users': {
    title: 'New users',
    body: 'Players seen for the first time. A rise only helps if retention holds, so read it next to D1.',
    lesson: 'retention',
  },
  'sdk.sessions': {
    title: 'Sessions',
    body: 'How many visits happened. More sessions per player usually means a stronger habit.',
    lesson: 'retention',
  },
  'sdk.avg_session_seconds': {
    title: 'Session length',
    body: 'Typical time in one visit. Pair it with retention before calling a session too short.',
    lesson: 'retention',
  },
  'sdk.revenue_robux': {
    title: 'Revenue',
    body: 'Robux from purchases your servers reported. Pair it with retention before celebrating a spike.',
    lesson: 'monetization',
  },
  'sdk.payer_conversion': {
    title: 'Payer conversion',
    body: 'Share of active players who paid. A price change that lifts revenue but loses payers is a trade-off.',
    lesson: 'monetization',
  },
  'sdk.arpdau_robux': {
    title: 'Revenue per daily player',
    body: 'Average Robux per active player per day. It moves with both prices and how many players pay.',
    lesson: 'monetization',
  },
  'sdk.errors': {
    title: 'Errors',
    body: 'Script errors your servers reported. A jump right after an update points at that release.',
    lesson: 'analytics-basics',
  },
};

export function metricMeaning(id: InsightMetricId): MetricMeaning | undefined {
  return MEANINGS[id];
}

/** Meaning for any chart metric id: Roblox-reported or SDK-counted. */
export function chartMeaning(id: string): MetricMeaning | undefined {
  return SDK_MEANINGS[id] ?? (MEANINGS as Record<string, MetricMeaning | undefined>)[id];
}
