import type { FunnelSetupRequest, StartWork } from '@luaflow/contracts';

/** The steps a tool follows for a funnel request; it ticks them off with update_work. */
export const FUNNEL_REQUEST_STEPS = [
  'Read the game scripts and find where each step happens',
  'Plan the funnel with plan_funnel_setup',
  'Show each TrackFunnelStep edit and apply it only after the person approves',
  'Save the funnel with save_setup_funnel',
  'Check get_funnel_setup_status for the first events',
] as const;

/**
 * Pure: the work session a funnel request from the website becomes. The person's text is the
 * goal, which tools read as data; the steps are shipLua's.
 */
export function funnelRequestWork(input: FunnelSetupRequest): StartWork {
  return {
    title: 'Set up a funnel',
    goal: input.description,
    projectId: input.projectId,
    remaining: [...FUNNEL_REQUEST_STEPS],
  };
}
