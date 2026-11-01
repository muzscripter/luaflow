import type { FunnelDefinition } from './analytics-query.js';
import type { SaveSegmentRequest } from './experimentation.js';

/** Raw events are kept 90 days, the longest look-back a segment event condition allows. */
const MAX_DAYS = 90;

const stepLabel = (step: { label?: string | undefined; name: string }) => step.label || step.name;

/**
 * A segment of players who did funnel step `stepIndex - 1` but not step `stepIndex`, over the
 * last `withinDays` days. Segments do not know funnel order or windows, so this reads "did the
 * earlier step and did not do the later one" over the same look-back.
 */
export function segmentFromDropOff(
  definition: FunnelDefinition,
  stepIndex: number,
  withinDays: number,
  funnelName?: string,
): SaveSegmentRequest | null {
  const before = definition.steps[stepIndex - 1];
  const after = definition.steps[stepIndex];
  if (stepIndex < 1 || !before || !after) return null;
  const days = Math.min(MAX_DAYS, Math.max(1, Math.round(withinDays)));
  const where = funnelName ? ` in “${funnelName}”` : '';
  return {
    name: `Dropped before ${stepLabel(after)}`.slice(0, 100),
    description:
      `Did ${stepLabel(before)} but not ${stepLabel(after)}${where}, in the last ${days} days.`.slice(
        0,
        500,
      ),
    definition: {
      type: 'group',
      op: 'and',
      conditions: [
        {
          type: 'event',
          category: before.category,
          name: before.name,
          operator: 'did',
          minCount: 1,
          withinDays: days,
        },
        {
          type: 'event',
          category: after.category,
          name: after.name,
          operator: 'did_not',
          minCount: 1,
          withinDays: days,
        },
      ],
    },
  };
}
