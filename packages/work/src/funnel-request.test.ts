import { describe, expect, it } from 'vitest';
import { FunnelSetupRequestSchema, StartWorkSchema } from '@luaflow/contracts';
import { FUNNEL_REQUEST_STEPS, funnelRequestWork } from './funnel-request.js';

const PROJECT = '0190a000-0000-7000-8000-000000000002';

describe('funnel requests from the website', () => {
  it('becomes a work session an agent can resume', () => {
    const request = FunnelSetupRequestSchema.parse({
      projectId: PROJECT,
      description: '  Players finish the tutorial,\nthen open the shop  ',
    });
    const work = funnelRequestWork(request);
    expect(StartWorkSchema.parse(work)).toEqual(work);
    expect(work.goal).toBe('Players finish the tutorial,\nthen open the shop');
    expect(work.remaining).toEqual([...FUNNEL_REQUEST_STEPS]);
    expect(work.projectId).toBe(PROJECT);
  });

  it('refuses short text, control characters and unknown keys', () => {
    expect(
      FunnelSetupRequestSchema.safeParse({ projectId: PROJECT, description: 'shop' }).success,
    ).toBe(false);
    expect(
      FunnelSetupRequestSchema.safeParse({
        projectId: PROJECT,
        description: 'Tutorial\u0000 then shop',
      }).success,
    ).toBe(false);
    expect(
      FunnelSetupRequestSchema.safeParse({
        projectId: PROJECT,
        description: 'Tutorial then shop',
        x: 1,
      }).success,
    ).toBe(false);
  });

  it('keeps the longest request inside the goal limit', () => {
    const work = funnelRequestWork({ projectId: PROJECT, description: 'a'.repeat(1500) });
    expect(StartWorkSchema.safeParse(work).success).toBe(true);
  });
});
