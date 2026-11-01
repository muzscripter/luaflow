/**
 * Launch prep: what a game should have in place before a launch or a big update, each item
 * checked from data shipLua already has. Nothing is guessed: an item whose data could not be
 * read is `unknown`, never `done`.
 */

export type LaunchItemState = 'done' | 'todo' | 'unknown';

export interface LaunchItem {
  id: 'analytics' | 'sdk' | 'purchases' | 'funnel' | 'playbook' | 'review' | 'update';
  title: string;
  state: LaunchItemState;
  /** One plain sentence: what was found, or what to do. */
  detail: string;
  /** Section of this game to open (an experience slug). */
  slug: string;
  action: string;
}

export interface LaunchInputs {
  /** Roblox analytics readable for this game; null while loading or unknown. */
  analyticsConnected: boolean | null;
  /** SDK stage from the integration status; null while loading or unreadable. */
  sdkStage: string | null;
  /** When the last LIVE purchase event arrived in the last 24 h, if any; undefined = unknown. */
  lastPurchaseAt: string | null | undefined;
  /** Saved funnels by state; null = unknown. */
  funnels: { total: number; active: number } | null;
  /** Playbook checklist; null = unknown. */
  playbook: { have: number; open: number } | null;
  /** Latest code review of this game; undefined = unknown, null = never reviewed. */
  review: { status: string; findings: number } | null | undefined;
  /** Next planned update for this game; undefined = unknown, null = none planned. */
  nextUpdate: { name: string; targetDate: string | null } | null | undefined;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function launchItems(input: LaunchInputs): LaunchItem[] {
  const items: LaunchItem[] = [];

  items.push({
    id: 'analytics',
    title: 'Roblox analytics connected',
    slug: 'integration',
    action: 'Connect',
    ...(input.analyticsConnected === null
      ? { state: 'unknown', detail: 'Checking whether shipLua can read this game’s numbers.' }
      : input.analyticsConnected
        ? { state: 'done', detail: 'Daily players, retention and revenue come from Roblox.' }
        : {
            state: 'todo',
            detail: 'Connect Roblox so launch-day players, retention and revenue show up here.',
          }),
  });

  const sdk = input.sdkStage;
  items.push({
    id: 'sdk',
    title: 'SDK sends live events',
    slug: 'integration',
    action: 'Set up',
    ...(sdk === null
      ? { state: 'unknown', detail: 'The SDK status could not be read.' }
      : sdk === 'receiving_events'
        ? { state: 'done', detail: 'Live servers are sending events.' }
        : sdk === 'stale'
          ? {
              state: 'todo',
              detail: 'Events stopped arriving. Check the SDK is still in the place.',
            }
          : sdk === 'receiving_test_events'
            ? {
                state: 'todo',
                detail: 'Only Studio test events so far. Publish the place so live servers send.',
              }
            : {
                state: 'todo',
                detail: 'Add the SDK so funnels, purchases and errors are tracked from day one.',
              }),
  });

  items.push({
    id: 'purchases',
    title: 'Purchases are tracked',
    slug: 'monetization',
    action: 'Open',
    ...(input.lastPurchaseAt === undefined
      ? { state: 'unknown', detail: 'Purchase tracking could not be read.' }
      : input.lastPurchaseAt
        ? { state: 'done', detail: 'A live purchase event arrived in the last 24 hours.' }
        : {
            state: 'todo',
            detail:
              'No live purchase event in the last 24 hours. Track purchases so you see which offers sell.',
          }),
  });

  const funnels = input.funnels;
  items.push({
    id: 'funnel',
    title: 'New-player funnel saved',
    slug: 'funnels',
    action: 'Open funnels',
    ...(funnels === null
      ? { state: 'unknown', detail: 'Funnels could not be read.' }
      : funnels.active > 0
        ? { state: 'done', detail: `${plural(funnels.active, 'funnel')} receiving events.` }
        : funnels.total > 0
          ? {
              state: 'todo',
              detail: `${plural(funnels.total, 'funnel')} saved, but no events yet. Check the tracking calls are in the place.`,
            }
          : {
              state: 'todo',
              detail:
                'Save a join → first purchase → day-1 return funnel to see where new players drop.',
            }),
  });

  const playbook = input.playbook;
  items.push({
    id: 'playbook',
    title: 'Playbook checklist answered',
    slug: 'playbook',
    action: 'Answer',
    ...(playbook === null
      ? { state: 'unknown', detail: 'The playbook checklist could not be read.' }
      : playbook.open === 0
        ? { state: 'done', detail: `${playbook.have} of the checklist’s ideas are in the game.` }
        : {
            state: 'todo',
            detail: `${plural(playbook.open, 'question')} still open. Answer them to see which first-minute and reward ideas are missing.`,
          }),
  });

  const review = input.review;
  items.push({
    id: 'review',
    title: 'Code reviewed',
    slug: 'reviews',
    action: 'Review',
    ...(review === undefined
      ? { state: 'unknown', detail: 'Code reviews could not be read.' }
      : review === null
        ? {
            state: 'todo',
            detail: 'Run a code review from the Studio plugin to catch data-save and remote risks.',
          }
        : review.status === 'QUEUED' || review.status === 'RUNNING'
          ? { state: 'todo', detail: 'A code review is running. Check back in a few minutes.' }
          : review.status !== 'SUCCEEDED'
            ? { state: 'todo', detail: 'The latest code review did not finish. Run it again.' }
            : review.findings === 0
              ? { state: 'done', detail: 'The latest review found nothing to fix.' }
              : {
                  state: 'todo',
                  detail: `The latest review found ${plural(review.findings, 'problem')}. Fix or dismiss them before launch.`,
                }),
  });

  const update = input.nextUpdate;
  items.push({
    id: 'update',
    title: 'Launch update planned',
    slug: 'updates',
    action: 'Plan',
    ...(update === undefined
      ? { state: 'unknown', detail: 'Updates could not be read.' }
      : update === null
        ? {
            state: 'todo',
            detail: 'Plan the launch as an update so its tasks and date are in one place.',
          }
        : update.targetDate
          ? { state: 'done', detail: `“${update.name}” is planned for ${update.targetDate}.` }
          : { state: 'todo', detail: `“${update.name}” has no target date yet.` }),
  });

  return items;
}

/** Done items out of the ones whose state is known. */
export function launchProgress(items: readonly LaunchItem[]): { done: number; total: number } {
  return {
    done: items.filter((item) => item.state === 'done').length,
    total: items.length,
  };
}
