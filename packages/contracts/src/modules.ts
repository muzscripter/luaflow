import { z } from 'zod';
import { IdSchema } from './common.js';

/**
 * Modules: optional parts of shipLua a studio can turn off so its menus show only what it uses.
 * Turning one off hides its menu items for everyone in the studio and the API stops serving its
 * routes and AI tools (`module_disabled`); nothing is deleted, and turning it back on brings
 * everything back. Game servers are not affected: the SDK keeps sending and resolving. Core pages (Home, games, analytics, tasks,
 * settings) are not modules and are always on.
 */
export const STUDIO_MODULES = [
  {
    id: 'launch-prep',
    name: 'Launch prep',
    summary: 'A per-game checklist of what to have in place before a launch or big update.',
    group: 'Grow',
    gameSlugs: ['launch'],
    studioPaths: [],
  },
  {
    id: 'valuation',
    name: 'Valuation',
    summary: 'A rough value range for each game, estimated from its own Robux revenue.',
    group: 'Grow',
    gameSlugs: ['valuation'],
    studioPaths: [],
  },
  {
    id: 'campaigns',
    name: 'Campaigns',
    summary: 'Track ad and creator spend per game against the players it brought.',
    group: 'Grow',
    gameSlugs: ['funding'],
    studioPaths: [],
  },
  {
    id: 'liveops',
    name: 'LiveOps',
    summary: 'Plan in-game events on a calendar and review how each one did.',
    group: 'Grow',
    gameSlugs: [],
    studioPaths: ['/liveops'],
  },
  {
    id: 'experiments',
    name: 'A/B tests and remote configs',
    summary: 'Split players between variants and change values without a new place version.',
    group: 'Analyze',
    gameSlugs: ['experiments', 'configs'],
    studioPaths: [],
  },
  {
    id: 'market',
    name: 'Market',
    summary: 'Public Roblox trends: rising games, genres and what similar games do.',
    group: 'Analyze',
    gameSlugs: [],
    studioPaths: ['/market'],
  },
  {
    id: 'playbook',
    name: 'Checklist',
    summary: 'Proven Roblox design ideas checked against each game, with pricing and pity tools.',
    group: 'Build',
    gameSlugs: ['playbook', 'checklist'],
    studioPaths: [],
  },
  {
    id: 'feedback',
    name: 'Player feedback',
    summary: 'What players send from inside the game, grouped into themes.',
    group: 'Build',
    gameSlugs: ['feedback'],
    studioPaths: [],
  },
] as const satisfies readonly {
  id: string;
  name: string;
  summary: string;
  group: 'Grow' | 'Analyze' | 'Build';
  gameSlugs: readonly string[];
  studioPaths: readonly string[];
}[];

export const STUDIO_MODULE_IDS = STUDIO_MODULES.map((m) => m.id) as [
  (typeof STUDIO_MODULES)[number]['id'],
  ...(typeof STUDIO_MODULES)[number]['id'][],
];
export const StudioModuleIdSchema = z.enum(STUDIO_MODULE_IDS);
export type StudioModuleId = z.infer<typeof StudioModuleIdSchema>;

export const StudioModuleStateSchema = z.object({
  id: StudioModuleIdSchema,
  enabled: z.boolean(),
  /** When someone last turned it on or off; null when it was never changed (on by default). */
  updatedAt: z.iso.datetime().nullable(),
});
export type StudioModuleStateDto = z.infer<typeof StudioModuleStateSchema>;

export const StudioModulesResponseSchema = z.object({ items: z.array(StudioModuleStateSchema) });
export type StudioModulesResponse = z.infer<typeof StudioModulesResponseSchema>;

export const SetStudioModuleRequestSchema = z.object({ enabled: z.boolean() }).strict();
export type SetStudioModuleRequest = z.infer<typeof SetStudioModuleRequestSchema>;

export const StudioModuleParamsSchema = z
  .object({ orgId: IdSchema, moduleId: StudioModuleIdSchema })
  .strict();

/** The one message for a route or tool of a module the studio turned off (`module_disabled`). */
export const MODULE_DISABLED_MESSAGE = 'This module is turned off for this studio.';

/** Menu items hidden by the modules a studio turned off. */
export function hiddenByModules(states: readonly StudioModuleStateDto[]): {
  gameSlugs: Set<string>;
  studioPaths: Set<string>;
} {
  const off = new Set(states.filter((s) => !s.enabled).map((s) => s.id));
  const gameSlugs = new Set<string>();
  const studioPaths = new Set<string>();
  for (const module of STUDIO_MODULES) {
    if (!off.has(module.id)) continue;
    for (const slug of module.gameSlugs) gameSlugs.add(slug);
    for (const path of module.studioPaths) studioPaths.add(path);
  }
  return { gameSlugs, studioPaths };
}

/** The module that owns a game page (its URL segment after the game id), if any. */
export function moduleForGameSlug(slug: string): (typeof STUDIO_MODULES)[number] | undefined {
  return STUDIO_MODULES.find((m) => (m.gameSlugs as readonly string[]).includes(slug));
}

/** The module that owns a studio-level page (its path under the studio, e.g. `/market`). */
export function moduleForStudioPath(path: string): (typeof STUDIO_MODULES)[number] | undefined {
  return STUDIO_MODULES.find((m) => (m.studioPaths as readonly string[]).includes(path));
}
