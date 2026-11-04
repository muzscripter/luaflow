import { isNewerVersion, RELEASES } from './releases.js';

/**
 * The guided "set up shipLua in this game" flow, shared by the Studio plugin's assistant, shipLua
 * MCP and the CLI: connect the game, check the plan has room, install or update the SDK, set up
 * funnel tracking, then a first A/B test. Each step says one sentence the agent narrates and
 * which tool does it on each surface. Nothing here changes anything; every change it leads to
 * is shown to the owner and applied only after they approve it.
 */

export const SETUP_GUIDE_STEPS = ['connect', 'plan', 'sdk', 'funnels', 'ab_tests'] as const;
export type SetupGuideStepKey = (typeof SETUP_GUIDE_STEPS)[number];

export interface SetupGuideInput {
  /** The open game is a shipLua experience the caller can work in. */
  connected: boolean;
  experienceName: string | null;
  allowance: { limit: number | null; used: number; canAdd: boolean };
  sdk: { version: string | null; lastEventAt: string | null };
  /** The SDK version the Studio plugin found in the open place; it wins over events. */
  placeSdkVersion?: string | null;
  funnelSaved: boolean;
  abTests: number;
  latestSdk?: string;
}

export interface SetupGuideStep {
  key: SetupGuideStepKey;
  title: string;
  status: 'done' | 'todo' | 'blocked';
  /** What the agent tells the owner, in one plain sentence. */
  say: string;
  /** How each surface does it: the plugin panel, shipLua MCP and the shiplua CLI's MCP tools. */
  how: { plugin: string; mcp: string; cli: string } | null;
}

export interface SetupGuideDto {
  steps: SetupGuideStep[];
  /** The first step that is not done, or null when everything is set up. */
  current: SetupGuideStepKey | null;
}

export function setupGuide(input: SetupGuideInput): SetupGuideDto {
  const latest = input.latestSdk ?? RELEASES.sdk;
  const { allowance } = input;
  const room =
    allowance.limit === null
      ? 'there is no limit on games'
      : `${allowance.used} of ${allowance.limit} games are used`;
  const steps: SetupGuideStep[] = [
    input.connected
      ? {
          key: 'connect',
          title: 'Connect the game',
          status: 'done',
          say: `This game is connected to shipLua as ${input.experienceName ?? 'your experience'}.`,
          how: null,
        }
      : {
          key: 'connect',
          title: 'Connect the game',
          status: 'todo',
          say: 'This game is not connected to shipLua yet. I will suggest adding it; an owner or admin confirms it on the website.',
          how: {
            plugin: 'Press Sign in in the shipLua panel; it suggests the open game.',
            mcp: 'propose_experience with the place and universe ids',
            cli: 'studio_status, then connect from the shipLua panel',
          },
        },
    input.connected || allowance.canAdd
      ? {
          key: 'plan',
          title: 'Check the plan',
          status: 'done',
          say: input.connected
            ? 'It is already one of your games, so your plan covers it.'
            : `Your plan has room for another game (${room}).`,
          how: null,
        }
      : {
          key: 'plan',
          title: 'Check the plan',
          status: 'blocked',
          say: `Upgrade to add more games: your plan is full (${room}). Then connect this one.`,
          how: null,
        },
  ];
  const ready = input.connected;
  const later = (key: SetupGuideStepKey, title: string): SetupGuideStep => ({
    key,
    title,
    status: 'blocked',
    say: 'This comes after the game is connected.',
    how: null,
  });
  if (!ready) {
    steps.push(later('sdk', 'Install the SDK'), later('funnels', 'Set up funnels'));
    steps.push(later('ab_tests', 'Draft an A/B test'));
  } else {
    const inPlace = input.placeSdkVersion ?? null;
    const version = inPlace ?? input.sdk.version;
    const outdated = version !== null && isNewerVersion(latest, version);
    steps.push(
      version !== null && !outdated
        ? {
            key: 'sdk',
            title: 'Install the SDK',
            status: 'done',
            say: input.sdk.lastEventAt
              ? `The shipLua SDK ${version} is installed and sending events.`
              : inPlace
                ? `The shipLua SDK ${version} is in this place; events show up once the game runs (publish, then play it).`
                : `The shipLua SDK ${version} is installed; events show up once the game runs with your ingest key.`,
            how: null,
          }
        : {
            key: 'sdk',
            title: version ? 'Update the SDK' : 'Install the SDK',
            status: 'todo',
            say: version
              ? `The SDK is ${version}; ${latest} is out. I will show you the update and apply it after you approve.`
              : 'The shipLua SDK is not installed. I will show you what it adds and install it after you approve.',
            how: {
              plugin: 'Grow › Funnels asks to install or update it first; or the sdk_install tool.',
              mcp: 'check_update, then the person runs "shiplua update" or installs it in Studio',
              cli: 'run_update (asks first)',
            },
          },
      input.funnelSaved
        ? {
            key: 'funnels',
            title: 'Set up funnels',
            status: 'done',
            say: 'Funnel tracking is set up and on your dashboard.',
            how: null,
          }
        : {
            key: 'funnels',
            title: 'Set up funnels',
            status: 'todo',
            say: 'I will propose the funnel steps (join, core action, first reward, first purchase, next-day return) and add the tracking code only after you approve it.',
            how: {
              plugin: 'Grow › Funnels, or the funnel_plan tool then propose the edits',
              mcp: 'plan_funnel_setup, show the diff, apply after approval, save_setup_funnel',
              cli: 'setup_funnel_plan → setup_funnel_preview → setup_funnel_apply → setup_funnel_save',
            },
          },
      input.abTests > 0
        ? {
            key: 'ab_tests',
            title: 'Draft an A/B test',
            status: 'done',
            say: `This game has ${input.abTests} A/B ${input.abTests === 1 ? 'test' : 'tests'}.`,
            how: null,
          }
        : {
            key: 'ab_tests',
            title: 'Draft an A/B test',
            status: 'todo',
            say: 'I will suggest a first A/B test of one value, like starting coins. It is a draft until you start it yourself, in Studio or on the website.',
            how: {
              plugin: 'Grow › A/B tests, or the draft_ab_test tool',
              mcp: 'plan_experiment, then propose_experiment (a draft a person accepts)',
              cli: 'from the plugin: draft_ab_test through propose',
            },
          },
    );
  }
  return { steps, current: steps.find((step) => step.status !== 'done')?.key ?? null };
}
