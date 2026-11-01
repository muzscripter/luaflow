import type { AnalyticsAccessState } from '@luaflow/contracts';
import type { ScoreRow } from './scorecard';

/*
 * The one "Next step" for a game: the single most useful thing to do now, picked in a fixed
 * order so it changes as things get done. Pure, so the order is tested without a page.
 */

export interface NextStep {
  /** Stable id, so the bar can tell steps apart. */
  id: string;
  text: string;
  /** Section slug of the game ('' is Game home), or null when there is nothing to click. */
  slug: string | null;
  query?: string;
  action: string | null;
  tone: 'setup' | 'fix' | 'watch' | 'good';
}

export interface NextStepInput {
  universeLinked: boolean;
  /** Null while the access check has not answered. */
  analytics: AnalyticsAccessState | null;
  /** The connection's one-line status in plain words (accessHeadline). */
  analyticsDetail?: string | null;
  hasData: boolean;
  refreshing: boolean;
  /** Average daily players over the last 28 days, when known. */
  dau: number | null;
  scorecard: ScoreRow[];
  /** Whether the shipLua SDK has sent a live event. Null when unknown. */
  sdkLive: boolean | null;
  /** The first saved goal the current pace misses, in plain words, or null. */
  goalAtRisk?: string | null;
}

const SMALL = 50;

const players = (n: number) => {
  const rounded = Math.max(1, Math.round(n));
  return `${rounded} ${rounded === 1 ? 'player' : 'players'}`;
};

/** Where each scorecard metric is worked on. */
const FIX_PAGE: Record<string, { slug: string; action: string }> = {
  ForwardD1Retention: { slug: 'engagement', action: 'See retention' },
  ForwardD7Retention: { slug: 'engagement', action: 'See retention' },
  AverageSessionLengthMinutes: { slug: 'engagement', action: 'See engagement' },
  PayingUsersCVR: { slug: 'monetization', action: 'Open Monetization' },
  ClientCrashRate15m: { slug: 'health', action: 'See crashes' },
};

export function pickNextStep(input: NextStepInput): NextStep {
  if (!input.universeLinked) {
    return {
      id: 'link-universe',
      text: 'Tell shipLua which Roblox game this is, so it can read its numbers.',
      slug: 'settings',
      action: 'Link the game',
      tone: 'setup',
    };
  }
  if (input.analytics !== null && input.analytics !== 'connected') {
    const blocked = input.analytics === 'missing_permission' || input.analytics === 'error';
    return {
      id: `analytics-${input.analytics}`,
      text:
        input.analyticsDetail ??
        (input.analytics === 'not_checked'
          ? 'Checking what Roblox lets shipLua read. This takes a few seconds.'
          : 'Connect Roblox analytics so this page fills with players, retention and revenue.'),
      slug: input.analytics === 'not_checked' ? null : 'integration',
      action:
        input.analytics === 'not_checked'
          ? null
          : blocked
            ? 'Fix the connection'
            : 'Connect Roblox',
      tone: 'setup',
    };
  }
  if (input.analytics === 'connected' && !input.hasData) {
    return {
      id: 'reading',
      text: input.refreshing
        ? 'Reading your numbers from Roblox. This takes about a minute.'
        : 'Connected. Press “Read again” on Game home to pull your first numbers.',
      slug: input.refreshing ? null : '',
      action: input.refreshing ? null : 'Go to Game home',
      tone: 'setup',
    };
  }
  if (input.dau !== null && input.dau < SMALL) {
    return {
      id: 'get-players',
      text: `Only about ${players(input.dau)} a day. Get to ${SMALL}+ so the numbers mean something: playtest with friends, then try a small ad.`,
      slug: 'launch',
      action: 'Open Launch prep',
      tone: 'watch',
    };
  }
  if (input.goalAtRisk) {
    return {
      id: 'goal-at-risk',
      text: `Goal at risk: ${input.goalAtRisk}`,
      slug: '',
      action: 'See goals',
      tone: 'watch',
    };
  }
  const fix = input.scorecard.find((row) => row.verdict === 'fix');
  const watch = input.scorecard.find((row) => row.verdict === 'watch');
  const worst = fix ?? watch;
  if (worst) {
    const page = FIX_PAGE[worst.metric.id] ?? { slug: '', action: 'Open Game home' };
    return {
      id: `improve-${worst.metric.id}`,
      text: `${worst.metric.plain}: ${worst.standing?.toLowerCase() ?? 'behind most similar games'}.`,
      slug: page.slug,
      action: page.action,
      tone: fix ? 'fix' : 'watch',
    };
  }
  if (input.sdkLive === false) {
    return {
      id: 'install-sdk',
      text: 'Install the shipLua SDK to see funnels, A/B tests and live events from your game.',
      slug: 'integration',
      action: 'Install the SDK',
      tone: 'setup',
    };
  }
  return {
    id: 'all-good',
    text: 'Everything Roblox compares looks fine. Plan your next update while it’s calm.',
    slug: 'updates',
    action: 'Plan an update',
    tone: 'good',
  };
}
