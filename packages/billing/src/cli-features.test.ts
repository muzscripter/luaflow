import { describe, expect, it } from 'vitest';
import { buildCliFeatures, type CliFeaturesInput } from './cli-features.js';

const base: CliFeaturesInput = {
  plan: 'FREE',
  role: 'OWNER',
  twoStep: { enabled: true, required: true },
  credits: { available: 150, spentThisPeriod: 50, hardCap: 500 },
  games: { plan: 'FREE', planName: 'Individual', limit: 1, used: 0, canAdd: true },
};

const find = (input: CliFeaturesInput, key: string) => {
  const feature = buildCliFeatures(input).features.find((f) => f.key === key);
  if (!feature) throw new Error(`no ${key}`);
  return feature;
};

describe('buildCliFeatures', () => {
  it('locks plan features with the smallest plan that has them', () => {
    const agents = find(base, 'scheduled_agents');
    expect(agents.status).toBe('locked');
    expect(agents.locks).toEqual([{ kind: 'plan', text: 'Needs the Pro Plus plan or higher.' }]);
    expect(find(base, 'market_filters').locks[0]?.text).toBe('Needs the Pro plan or higher.');
    expect(find({ ...base, plan: 'STUDIO' }, 'scheduled_agents').status).toBe('available');
  });

  it('keeps what the AI never does on the web, and launches behind a person', () => {
    for (const key of [
      'billing',
      'members',
      'connections',
      'experiments_launch',
      'remote_configs',
    ]) {
      expect(find(base, key).ai).toBe('never');
    }
    expect(find(base, 'experiments_launch').status).toBe('approval');
    expect(find(base, 'experiments_draft')).toMatchObject({ status: 'available', ai: 'drafts' });
  });

  it('locks by role, and everything for an owner the two-step gate refuses', () => {
    const viewer = { ...base, role: 'VIEWER' as const };
    expect(find(viewer, 'billing').locks.map((l) => l.kind)).toEqual(['role']);
    expect(find(viewer, 'analytics').status).toBe('available');
    const noTwoStep = { ...base, twoStep: { enabled: false, required: true } };
    expect(find(noTwoStep, 'analytics').locks.map((l) => l.kind)).toEqual(['two_step']);
    // Without the gate on, two-step locks nothing.
    const notRequired = { ...base, twoStep: { enabled: false, required: false } };
    expect(find(notRequired, 'analytics').status).toBe('available');
  });

  it('warns about game, credit and Market limits', () => {
    const full = buildCliFeatures({
      ...base,
      games: { ...base.games!, used: 1, canAdd: false },
      credits: { available: 10, spentThisPeriod: 190, hardCap: 500 },
    });
    expect(full.warnings).toEqual([
      'You use 1 of 1 games on Individual. Another game needs Pro.',
      'Running low: 10 credits left this month.',
      'Market shows your top 3 opportunities on Individual.',
    ]);
    expect(buildCliFeatures({ ...base, plan: 'STUDIO', games: null }).warnings).toEqual([]);
  });
});
