import type { AcquisitionGroup, AcquisitionMixDto, AdVerdict } from '@luaflow/contracts';

/*
 * Ad spend advice from the acquisition mix: where a game's new players came from over the last
 * four weeks, as Roblox reports it (UniqueUsersWithPlaySessions by AcquisitionSource). The idea
 * is the one studios use by hand: when Home recommendations already bring more players than ads,
 * the ads are partly buying players the algorithm would send anyway, so spend can come down.
 * Pure functions, so the thresholds are tested and stated in one place.
 */

/** Below this many new players in the window the mix is too noisy to act on. */
export const MIN_PLAYERS = 200;
/** Home "carries" a game when it brings at least this share of new players… */
export const HOME_STRONG = 0.25;
/** …and at least this many times the players ads bring. */
export const HOME_OVER_ADS = 1.5;
/** Ads "carry" a game when they bring at least this share while Home brings under HOME_WEAK. */
export const ADS_DOMINANT = 0.5;
export const HOME_WEAK = 0.15;

/**
 * The order for a new or small game: fix what is plainly broken, get real people to play, then a
 * small capped ad test whose job is to collect real data. Low retention on a handful of players is
 * never a reason to wait: those numbers are not a rate yet, and the test is how to get one.
 */
export const STARTER_STEPS = [
  'Fix the obvious problems first: errors in the output and anything that breaks or confuses the first few minutes.',
  'Get 10 to 20 real people to play (friends, a Discord or group) and watch where they get stuck or leave.',
  'Then run a small sponsored ad test with a daily cap for a few days. Its job is to bring enough real players to measure, not to be profitable yet.',
  'After the test, look at day 1 retention and where players quit, fix the biggest drop, and test again.',
];

/** Roblox's source names are not documented as API values, so match loosely on the words. */
export function classifySource(source: string): AcquisitionGroup | 'returning' {
  const key = source.toLowerCase().replace(/[^a-z]/g, '');
  if (key.includes('continue')) return 'returning';
  if (key.includes('sponsor') || key.endsWith('ads') || key.endsWith('ad')) return 'ads';
  if (key.includes('recommend') || key.includes('picks')) return 'home';
  if (key.includes('search')) return 'search';
  if (key.includes('chart')) return 'charts';
  if (key.includes('friend')) return 'friends';
  return 'other';
}

/** "SponsoredAds" or "Sponsored ads" → "Sponsored ads". */
export function sourceLabel(source: string): string {
  const spaced = source
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export const GROUP_LABEL: Record<AcquisitionGroup, string> = {
  home: 'Home recommendations',
  ads: 'Ads',
  search: 'Search',
  charts: 'Charts',
  friends: 'Friends',
  other: 'Other',
};

export function buildMix(
  rows: { source: string; players: number }[],
  days: number,
  fetchedAt: Date,
): AcquisitionMixDto {
  const sources = rows
    .filter((row) => row.players > 0)
    .map((row) => ({
      source: row.source,
      label: sourceLabel(row.source),
      group: classifySource(row.source),
      players: row.players,
    }))
    .sort((a, b) => b.players - a.players);
  const acquired = sources.filter(
    (s): s is typeof s & { group: AcquisitionGroup } => s.group !== 'returning',
  );
  const totalPlayers = acquired.reduce((sum, s) => sum + s.players, 0);
  const groups = (Object.keys(GROUP_LABEL) as AcquisitionGroup[])
    .map((group) => {
      const players = acquired
        .filter((s) => s.group === group)
        .reduce((sum, s) => sum + s.players, 0);
      return {
        group,
        label: GROUP_LABEL[group],
        players,
        share: totalPlayers > 0 ? players / totalPlayers : 0,
      };
    })
    .filter((g) => g.players > 0)
    .sort((a, b) => b.players - a.players);
  return { days, totalPlayers, groups, sources, fetchedAt: fetchedAt.toISOString() };
}

const pct = (share: number) => `${Math.round(share * 100)}%`;

export function adviseFromMix(
  mix: AcquisitionMixDto | null,
  game: string,
): { verdict: AdVerdict; headline: string; advice: string[] } {
  if (!mix || mix.sources.length === 0) {
    return {
      verdict: 'no_source_data',
      headline: `Roblox hasn’t returned where ${game}’s players come from yet, so there’s no traffic mix to judge spend against. For a new game the usual order is below.`,
      advice: STARTER_STEPS,
    };
  }
  const share = (group: AcquisitionGroup) => mix.groups.find((g) => g.group === group)?.share ?? 0;
  const home = share('home');
  const ads = share('ads');
  if (mix.totalPlayers < MIN_PLAYERS) {
    return {
      verdict: 'collect_more_data',
      headline: `Only ${mix.totalPlayers.toLocaleString('en')} new players in ${mix.days} days, too few to read the mix or retention reliably. That calls for more players, not for waiting.`,
      advice:
        ads > 0
          ? [
              'Keep the ad test small and capped until there are enough players to compare.',
              ...STARTER_STEPS.slice(3),
            ]
          : STARTER_STEPS,
    };
  }
  if (ads === 0) {
    return home >= HOME_STRONG
      ? {
          verdict: 'skip_ads',
          headline: `No ad traffic, and Home recommendations already bring ${pct(home)} of new players. There’s no need to pay for players yet.`,
          advice: [
            'Put the time into what keeps Home recommending you: thumbnails, the first session and returning players.',
            'If you want to test ads anyway, keep it small and see whether Home traffic drops while it runs.',
          ],
        }
      : {
          verdict: 'try_small_test',
          headline: `No ad traffic, and Home recommendations bring only ${pct(home)} of new players. A small sponsored test can give Roblox’s algorithm players to learn from.`,
          advice: [
            'Start with a small daily cap for a week rather than one large push.',
            'Watch Home recommendations during and after the test: the goal is for Home to pick the game up, not to keep paying.',
          ],
        };
  }
  if (home >= HOME_STRONG && home >= ads * HOME_OVER_ADS) {
    return {
      verdict: 'lower_ad_spend',
      headline: `Home recommendations bring ${pct(home)} of new players and ads ${pct(ads)}. Roblox is already pushing ${game}, so ads are partly buying players you’d get anyway.`,
      advice: [
        'Lower ad spend in steps, for example by a quarter to a half, rather than stopping at once.',
        'Check this mix again a week after each cut: if Home recommendations hold, cut again; if they drop, go back one step.',
        'Move what you save into updates that keep the players Home sends you.',
      ],
    };
  }
  if (ads >= ADS_DOMINANT && home < HOME_WEAK) {
    return {
      verdict: 'ads_carry_growth',
      headline: `Ads bring ${pct(ads)} of new players and Home recommendations only ${pct(home)}. Growth depends on spend for now.`,
      advice: [
        'Keep a capped budget rather than raising it: more spend rarely fixes weak organic discovery.',
        'Work on what Home rewards (thumbnail click rate, first-session retention) so it starts sending players and spend can come down.',
        'Enter your spend under Campaign plans to see cost per play next to this mix.',
      ],
    };
  }
  return {
    verdict: 'keep_ad_spend',
    headline: `Ads bring ${pct(ads)} of new players and Home recommendations ${pct(home)}. Both pull their weight, so there’s no clear reason to change the budget.`,
    advice: [
      `Lower spend once Home recommendations bring about ${HOME_OVER_ADS}× what ads bring.`,
      'Recheck after each update: a good update often lifts Home recommendations within a week.',
    ],
  };
}
