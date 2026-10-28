import {
  IdSchema,
  ReleasePlanSchema,
  UpdateDetailsSchema,
  type ReleasePlan,
  type UpdateTimingDto,
} from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import { z } from 'zod';
import type { DraftOrigin, McpWork, Tool, ToolCaller } from './tools.js';

/** A planned game update: a release plan that must name its game and its go-live details. */
export const UpdatePlanSchema = ReleasePlanSchema.extend({
  projectId: IdSchema,
  update: UpdateDetailsSchema,
});

/**
 * Planning the next game update: when players are on, and a release plan with categories, codes
 * and a lead-up event. The plan is a draft; a person who manages releases accepts it.
 */
export function updateTools(
  timing: ((ctx: MembershipContext, projectId: string) => Promise<UpdateTimingDto>) | undefined,
  work: McpWork,
  origin: (caller: ToolCaller) => DraftOrigin,
): Tool[] {
  const tools: Tool[] = [];
  if (timing) {
    tools.push({
      name: 'get_update_timing',
      title: 'Update timing',
      description:
        'When this game’s own players are on: average players by UTC hour and weekday (shipLua SDK, last 14 days), the busiest weekday from Roblox daily players when the SDK is missing, the main countries and platforms (SDK, last 28 days), and a suggested go-live moment with its reason and the local time for the main country. "confidence" says whether the pattern is measured, thin or none; repeat its notes. There is no age data from Roblox or the SDK: never claim to know how old the players are. When confidence is none, say the hour is not measured from this game’s data.',
      input: z.object({ projectId: IdSchema }).strict(),
      action: 'analytics.read',
      run: (caller, args) => timing(caller.ctx, (args as { projectId: string }).projectId),
    });
  }
  tools.push({
    name: 'draft_update_plan',
    title: 'Draft a game update',
    description:
      'Propose the game’s next update as a release with up to 20 steps, each with a category (CONTENT new maps, items or quests; FEATURE new systems; QOL quality of life; SETTINGS options players asked for; BALANCE progression or economy tuning; FIX bugs and crashes; CODES; EVENT; PROMOTION), plus update.releaseAt (when it goes live, from get_update_timing) and update.timingReason, optional update.codes (redeem codes with what each gives; check the game has a codes system first) and update.preUpdateEvent (a short lead-up before the update so players sign up or get notified: a countdown, a teaser, "join the group for a code"; it must end when the update goes live). Put what the plan rests on in update.evidence, one line each with the metric ref, feedback theme or playbook ref. Add the update spec to docs (what players get, in patch-note order) so it is saved to the Library with the plan. Every step must fit this game; never invent numbers or present a playbook idea as measured. A person who manages releases accepts or dismisses the whole plan in shipLua; nothing is created and nothing in the game changes until then.',
    input: UpdatePlanSchema,
    action: 'task.write',
    draft: true,
    run: (caller, args) => work.draftReleasePlan(caller.ctx, args as ReleasePlan, origin(caller)),
  });
  return tools;
}
