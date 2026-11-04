import type { ModelOption } from './model-roster.js';

/**
 * The model router: when nobody picked a model, each job goes to the cheapest model that can do
 * it well. Rules, not a model call, so routing is free, instant and testable; every choice is
 * stored on the run with its reason. Picking a model in the chat overrides it, and only models
 * the plan includes are ever chosen.
 */
export type JobWeight = 'quick' | 'analysis' | 'hard';

export interface RouteInput {
  /** The member's message, or the run's question. Null for a scheduled run. */
  message: string | null;
  kind: 'conversation' | 'scheduled' | 'daily_plan' | 'manual';
  /** Earlier messages in the conversation. */
  historyLength?: number;
  attachments?: number;
  /** The run is a coordinator's (Brain), which plans for others. */
  coordinator?: boolean;
}

export interface RouteChoice {
  modelId: string;
  weight: JobWeight;
  reason: string;
}

/** Code changes, plans across systems, investigations: worth the deepest model. */
const HARD =
  /\b(refactor|rewrite|re-?architect|migrate|fix (the |my |this |a )?(bug|script|code|crash)|write (the |a |me )?(code|script|module|system)|implement|debug|investigate|root cause|step[- ]by[- ]step plan|roadmap|full plan|across (all|every)|whole game|season plan|deep dive)\b/i;

/** Questions that need reading several numbers and reasoning about them. */
const ANALYSIS =
  /\b(why|how come|compare|vs\.?|versus|analy[sz]e|analysis|diagnos|retention|d1|d7|d30|churn|revenue|monetiz|arppu|arpu|payer|conversion|price|pricing|drop(ped)?|fell|spike|trend|plan|a\/b|ab test|experiment|improve|grow(th)?|ideas?|suggest|should (i|we)|what to (do|build|add|ship)|update|funnel|benchmark|similar games|competitor)\b/i;

/** A short lookup: one number, a status, a list, a greeting. */
const QUICK =
  /^(hi|hey|hello|thanks|thank you|ok|okay|yes|no|status|what('?s| is) (my|the) [a-z0-9 ]{1,30}\??|how many [a-z0-9 ]{1,40}\??|list [a-z ]{1,30}|show (me )?(my )?[a-z ]{1,30})[.!?]*$/i;

export function weighJob(input: RouteInput): JobWeight {
  if (input.kind === 'daily_plan') return 'analysis';
  if (input.kind === 'scheduled') return input.coordinator ? 'analysis' : 'quick';
  const text = (input.message ?? '').trim();
  if (text.length === 0) return 'quick';
  if (QUICK.test(text)) return 'quick';
  const attachments = input.attachments ?? 0;
  if (HARD.test(text) && (text.length > 60 || attachments > 0)) return 'hard';
  if (text.length > 1200 || attachments >= 2) return 'hard';
  if (ANALYSIS.test(text) || text.length > 240 || attachments === 1) return 'analysis';
  return 'quick';
}

const WANTED: Record<JobWeight, ModelOption['tier'][]> = {
  // Most wanted first, then cheaper fallbacks; never more expensive than asked.
  quick: ['fast', 'balanced', 'deep'],
  analysis: ['balanced', 'fast', 'deep'],
  hard: ['deep', 'balanced', 'fast'],
};

const WEIGHT_WORD: Record<JobWeight, string> = {
  quick: 'Quick lookup',
  analysis: 'Analysis',
  hard: 'Hard multi-step work',
};

/**
 * Picks from `allowed` (the plan's models, cheapest-first order not assumed). A quick job never
 * lands on a deeper model when a fast one exists; a hard job falls back to the best the plan has.
 * Returns null when nothing is allowed.
 */
export function routeModel(input: RouteInput, allowed: readonly ModelOption[]): RouteChoice | null {
  if (allowed.length === 0) return null;
  const demo = allowed.find((option) => option.tier === 'demo');
  if (demo) return { modelId: demo.id, weight: 'quick', reason: 'Demo model' };
  const weight = weighJob(input);
  const order = WANTED[weight];
  for (const [index, tier] of order.entries()) {
    const pick = cheapestOf(allowed.filter((option) => option.tier === tier));
    if (!pick) continue;
    const short = pick.label.replace(/^Claude /, '');
    const note = index === 0 ? '' : ' (best your plan includes)';
    return { modelId: pick.id, weight, reason: `${WEIGHT_WORD[weight]}: ${short}${note}` };
  }
  const first = allowed[0]!;
  return { modelId: first.id, weight, reason: `${WEIGHT_WORD[weight]}: ${first.label}` };
}

/** Within a tier, the default model first, else the one listed first. */
function cheapestOf(options: readonly ModelOption[]): ModelOption | undefined {
  return options.find((option) => option.isDefault) ?? options[0];
}
