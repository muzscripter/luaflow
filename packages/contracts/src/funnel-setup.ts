import { z } from 'zod';
import { FunnelDefinitionSchema } from './analytics-query.js';

/**
 * Funnel setup: shipLua proposes a starter funnel for a game (join → core action → first reward
 * → first purchase → day-1 return), the person approves or edits the steps, the tracking calls
 * go into the place only after the person approves a preview of every edit, and the funnel is
 * saved on the dashboard so it is visible before the first event arrives.
 *
 * The planner (funnel-setup-plan.ts) reads script text as data. It never runs it, and it never
 * decides on its own to write: every edit here is a proposal the Studio plugin, the shipLua CLI
 * or a person's own AI tool applies after approval.
 */

/** Every starter step is sent as `Journey:<Step>` with ShipLua:TrackFunnelStep. */
export const JOURNEY_FUNNEL = 'Journey';
/** Day-1 return lands 24 to 48 hours after the first join, so the window covers three days. */
export const JOURNEY_WINDOW_HOURS = 72;

export const FUNNEL_STEP_KEYS = [
  'join',
  'core_action',
  'first_reward',
  'first_purchase',
  'd1_return',
] as const;
export const FunnelStepKeySchema = z.enum(FUNNEL_STEP_KEYS);
export type FunnelStepKey = z.infer<typeof FunnelStepKeySchema>;

export const JOURNEY_STEPS: Record<
  FunnelStepKey,
  { order: number; event: string; label: string; why: string }
> = {
  join: {
    order: 1,
    event: 'Join',
    label: 'Joins the game',
    why: 'Everyone who starts. The other steps are compared with this one.',
  },
  core_action: {
    order: 2,
    event: 'CoreAction',
    label: 'Does the main thing',
    why: 'The first time a player does what the game is about. Players who never get here usually leave in the first minute.',
  },
  first_reward: {
    order: 3,
    event: 'FirstReward',
    label: 'Gets a first reward',
    why: 'The first coins, item or level. It shows whether new players feel progress early.',
  },
  first_purchase: {
    order: 4,
    event: 'FirstPurchase',
    label: 'Makes a first purchase',
    why: 'A developer product or pass bought. Setup also makes each receipt count once, by its PurchaseId.',
  },
  d1_return: {
    order: 5,
    event: 'D1Return',
    label: 'Comes back the next day',
    why: 'Joins again 24 to 48 hours after the first visit: the clearest early sign the game is worth returning to.',
  },
};

/** One change to the place, applied only after a person approves it. */
export const ScriptEditSchema = z.object({
  /** Stable within one plan; edits that share an id are the same change (applied once). */
  id: z.string(),
  /** Full name of the script, as Studio's GetFullName() writes it. */
  scriptPath: z.string(),
  /**
   * insert_after: add `text` on new lines after the line that holds `anchor` (exactly once).
   * prepend: add `text` at the top of the script. create_script: a new Script or ModuleScript
   * named `name` under `parentPath` with `text` as its source.
   */
  op: z.enum(['insert_after', 'prepend', 'create_script']),
  anchor: z.string().nullable(),
  text: z.string(),
  className: z.enum(['Script', 'ModuleScript']).nullable(),
  parentPath: z.string().nullable(),
  name: z.string().nullable(),
  /** What the edit does, in one plain sentence. */
  summary: z.string(),
});
export type ScriptEdit = z.infer<typeof ScriptEditSchema>;

/** A place in the code where one step can be tracked. */
export const StepPlacementSchema = z.object({
  id: z.string(),
  /** Plain words: "When a player fires SwingSword". */
  label: z.string(),
  scriptPath: z.string().nullable(),
  line: z.number().int().positive().nullable(),
  confidence: z.enum(['high', 'medium', 'low']),
  /** Edits in order; shared ones (an SDK require line) repeat their id. */
  edits: z.array(ScriptEditSchema),
});
export type StepPlacement = z.infer<typeof StepPlacementSchema>;

export const FunnelSetupStepSchema = z.object({
  key: FunnelStepKeySchema,
  order: z.number().int().min(1).max(5),
  /** The event name the dashboard funnel counts, e.g. "Journey:CoreAction". */
  event: z.string(),
  label: z.string(),
  why: z.string(),
  /** Already sent by the place, so setup adds nothing for it. */
  alreadyTracked: z.boolean(),
  /** Best first; empty when shipLua found no safe place and the person places the line. */
  placements: z.array(StepPlacementSchema),
  /** The line to paste by hand, for the copy-paste route or when nothing was found. */
  snippet: z.string(),
});
export type FunnelSetupStep = z.infer<typeof FunnelSetupStepSchema>;

export const SDK_STATES = ['missing', 'outdated', 'not_started', 'ready'] as const;

export const FunnelSetupWarningSchema = z.object({
  code: z.enum([
    'sdk_missing',
    'sdk_outdated',
    'sdk_not_started',
    'other_analytics',
    'existing_funnel',
    'no_purchase_handler',
    'purchase_untracked',
    'unpublished',
    'file_synced',
  ]),
  message: z.string(),
});
export type FunnelSetupWarning = z.infer<typeof FunnelSetupWarningSchema>;

export const SETUP_ROUTES = [
  'studio_plugin',
  'rojo_files',
  'wally',
  'ai_agent',
  'cli',
  'copy_paste',
] as const;
export const SetupRouteSchema = z.enum(SETUP_ROUTES);
export type SetupRoute = z.infer<typeof SetupRouteSchema>;

export const SetupRouteOptionSchema = z.object({
  route: SetupRouteSchema,
  label: z.string(),
  detail: z.string(),
  recommended: z.boolean(),
});
export type SetupRouteOption = z.infer<typeof SetupRouteOptionSchema>;

export const FunnelSetupPlanSchema = z.object({
  funnelName: z.string(),
  steps: z.array(FunnelSetupStepSchema),
  sdk: z.object({
    state: z.enum(SDK_STATES),
    version: z.string().nullable(),
    latest: z.string(),
    modulePath: z.string().nullable(),
    /** The Luau expression used to load the SDK in the edits. */
    requireExpression: z.string(),
  }),
  /** Adds TrackDeveloperProduct (PurchaseId) to ProcessReceipt when it is missing. */
  purchaseFix: StepPlacementSchema.nullable(),
  warnings: z.array(FunnelSetupWarningSchema),
  routes: z.array(SetupRouteOptionSchema),
  scriptsRead: z.number().int().nonnegative(),
});
export type FunnelSetupPlanDto = z.infer<typeof FunnelSetupPlanSchema>;

/** What a person approved: which steps to keep, renamed or not, and where each goes. */
export const FunnelSetupChoiceSchema = z
  .object({
    key: FunnelStepKeySchema,
    label: z.string().trim().min(1).max(60).optional(),
    enabled: z.boolean().default(true),
    placementId: z.string().max(200).nullable().default(null),
  })
  .strict();
export type FunnelSetupChoice = z.infer<typeof FunnelSetupChoiceSchema>;

/** Signals that pick the delivery route; the CLI reads files, the plugin reports itself. */
export const SetupSignalsSchema = z
  .object({
    pluginConnected: z.boolean().default(false),
    /** default.project.json (Rojo) or another file sync tool such as Argon. */
    fileSync: z.enum(['none', 'rojo', 'argon', 'other']).default('none'),
    wally: z.boolean().default(false),
    /** The person's own AI tool is connected to shipLua MCP. */
    agentConnected: z.boolean().default(false),
  })
  .strict();
export type SetupSignals = z.infer<typeof SetupSignalsSchema>;

export const StudioFunnelSetupQuerySchema = z
  .object({
    fileSync: z.enum(['none', 'rojo', 'argon', 'other']).optional(),
    wally: z.enum(['0', '1']).optional(),
    agent: z.enum(['0', '1']).optional(),
    /** "0" when game.PlaceId is 0: an unpublished place sends no live events. */
    published: z.enum(['0', '1']).optional(),
  })
  .strict();
export type StudioFunnelSetupQuery = z.infer<typeof StudioFunnelSetupQuerySchema>;

/** Saves the approved steps as a STUDIO funnel on the dashboard (created or updated). */
export const SaveSetupFunnelSchema = z
  .object({
    name: z.string().trim().min(1).max(100).default('New player journey'),
    steps: z
      .array(
        z
          .object({
            key: FunnelStepKeySchema,
            label: z.string().trim().min(1).max(60).optional(),
          })
          .strict(),
      )
      .min(2)
      .max(5),
  })
  .strict();
export type SaveSetupFunnel = z.infer<typeof SaveSetupFunnelSchema>;

export const SetupFunnelSavedSchema = z.object({
  analysisId: z.string(),
  name: z.string(),
  created: z.boolean(),
  definition: FunnelDefinitionSchema,
  dashboardUrl: z.string(),
});
export type SetupFunnelSavedDto = z.infer<typeof SetupFunnelSavedSchema>;

/** "Waiting for first events" until each step has been seen at least once. */
export const SetupFunnelStatusSchema = z.object({
  state: z.enum(['waiting', 'partial', 'live']),
  steps: z.array(
    z.object({ key: FunnelStepKeySchema, event: z.string(), players: z.number().int() }),
  ),
  message: z.string(),
});
export type SetupFunnelStatusDto = z.infer<typeof SetupFunnelStatusSchema>;

/** What the plugin reports after it changed the open place, so open dashboards refresh. */
export const StudioActivitySchema = z
  .object({
    kind: z.enum(['changes_applied', 'funnel_code_applied', 'sdk_installed']),
    count: z.number().int().min(0).max(1000).default(0),
  })
  .strict();
export type StudioActivity = z.infer<typeof StudioActivitySchema>;

/** An A/B test drafted from Studio: two to five variants of one remote value. */
export const StudioExperimentSummarySchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  status: z.string(),
  variants: z.array(z.object({ key: z.string(), name: z.string(), allocation: z.number() })),
});
export type StudioExperimentSummaryDto = z.infer<typeof StudioExperimentSummarySchema>;
