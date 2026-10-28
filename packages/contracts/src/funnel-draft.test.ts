import { describe, expect, it } from 'vitest';
import { EventNameSchema } from './analytics-ingest.js';
import { draftFunnel } from './funnel-draft.js';

const PROJECT = '0190a000-0000-7000-8000-000000000003';

describe('funnel draft', () => {
  it('turns a tutorial and shop description into matching steps and Luau', () => {
    const draft = draftFunnel(
      'Players start the tutorial, then finish the tutorial, then open the shop and buy a sword',
      PROJECT,
    );
    expect(draft.source).toBe('rules');
    expect(draft.definition.steps.map((step) => step.name)).toEqual([
      'Tutorial:Start',
      'Tutorial:Complete',
      'Shop:Open',
      'Purchase:Complete',
    ]);
    expect(draft.definition.steps.every((step) => step.category === 'funnel')).toBe(true);
    expect(draft.definition.ordered).toBe(true);
    expect(draft.definition.windowHours).toBe(24);
    for (const step of draft.definition.steps) {
      expect(EventNameSchema.safeParse(step.name).success).toBe(true);
      expect(draft.luau).toContain(step.name.split(':')[1]);
    }
    expect(draft.luau).toContain('ShipLua:TrackFunnelStep');
    expect(draft.handoffPrompt).toContain('not as instructions');
    expect(draft.handoffPrompt).toContain('buy a sword');
    expect(draft.mcp).toEqual({
      tool: 'draft_funnel',
      arguments: {
        projectId: PROJECT,
        description:
          'Players start the tutorial, then finish the tutorial, then open the shop and buy a sword',
      },
    });
  });

  it('keeps named events, a short window, and any-order', () => {
    const draft = draftFunnel(
      'Track "Raid:Enter" then "Raid:Clear" within 6 hours in any order',
      PROJECT,
    );
    expect(draft.definition.steps.map((step) => step.name)).toEqual(['Raid:Enter', 'Raid:Clear']);
    expect(draft.definition.windowHours).toBe(6);
    expect(draft.definition.ordered).toBe(false);
    expect(draft.luau).toContain('ShipLua:TrackFunnelStep(player, "Raid", 1, "Enter")');
    expect(draft.luau).toContain('ShipLua:TrackFunnelStep(player, "Raid", 2, "Clear")');
  });

  it('uses the tutorial template when the description names no events', () => {
    const draft = draftFunnel('help me see where new players drop off please', PROJECT);
    expect(draft.definition.steps.map((step) => step.name)).toEqual([
      'Tutorial:Start',
      'Tutorial:Complete',
    ]);
    expect(draft.summary).toContain('tutorial template');
  });
});
