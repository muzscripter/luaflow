import { describe, expect, it } from 'vitest';
import { planAllowsModel } from './model-access.js';

const models = [
  'claude-haiku-5-5',
  'claude-sonnet-5-5',
  'claude-opus-5-5',
  'claude-fable-5',
  'unknown',
];
describe('hosted agent model entitlements', () => {
  it.each([
    ['FREE', [true, false, false, false, false]],
    ['CREATOR', [true, true, false, false, false]],
    ['STUDIO', [true, true, true, true, true]],
    ['STUDIO_PRO', [true, true, true, true, true]],
  ] as const)('%s allows only its model families', (plan, expected) => {
    expect(models.map((model) => planAllowsModel(plan, model))).toEqual(expected);
  });
  it('keeps demo output available without granting real model access', () => {
    expect(planAllowsModel('FREE', 'mock-agent', true)).toBe(true);
    expect(planAllowsModel('FREE', 'mock-agent')).toBe(false);
  });
});
