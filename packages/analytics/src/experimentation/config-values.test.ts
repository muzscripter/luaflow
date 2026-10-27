import { AppError } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { checkConfig, checkValue, ruleActive, type ConfigSnapshot } from './config-values.js';

const base: ConfigSnapshot = {
  key: 'max_pets',
  description: null,
  valueType: 'NUMBER',
  defaultValue: 3,
  constraints: { min: 1, max: 10 },
  testValue: null,
  rules: [],
};

const fails = (fn: () => void, path: string) => {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).details?.[0]?.path).toBe(path);
    return;
  }
  throw new Error('expected a validation error');
};

describe('config values', () => {
  it('checks each type', () => {
    expect(() => checkValue('BOOLEAN', null, true, 'v')).not.toThrow();
    fails(() => checkValue('BOOLEAN', null, 'true', 'v'), 'v');
    fails(() => checkValue('NUMBER', null, '3', 'v'), 'v');
    expect(() => checkValue('STRING', null, 'hi', 'v')).not.toThrow();
    fails(() => checkValue('STRING', null, 3, 'v'), 'v');
    expect(() => checkValue('JSON', null, { a: 1 }, 'v')).not.toThrow();
    expect(() => checkValue('JSON', null, [1, 2], 'v')).not.toThrow();
    fails(() => checkValue('JSON', null, 'x', 'v'), 'v');
  });

  it('applies constraints', () => {
    fails(() => checkValue('NUMBER', { min: 1, max: 10 }, 11, 'v'), 'v');
    fails(() => checkValue('NUMBER', { min: 1 }, 0, 'v'), 'v');
    expect(() => checkValue('STRING', { options: ['red', 'blue'] }, 'red', 'v')).not.toThrow();
    fails(() => checkValue('STRING', { options: ['red', 'blue'] }, 'green', 'v'), 'v');
    fails(() => checkValue('JSON', null, { big: 'x'.repeat(10_001) }, 'v'), 'v');
  });

  it('checks a whole config, including rules and test value', () => {
    expect(() => checkConfig(base)).not.toThrow();
    fails(() => checkConfig({ ...base, testValue: 50 }), 'testValue');
    fails(
      () =>
        checkConfig({
          ...base,
          rules: [
            {
              segmentId: null,
              rolloutPercent: 50,
              value: 99,
              startsAt: null,
              endsAt: null,
              enabled: true,
            },
          ],
        }),
      'rules.0.value',
    );
    fails(
      () =>
        checkConfig({
          ...base,
          rules: [
            {
              segmentId: null,
              rolloutPercent: 50,
              value: 5,
              startsAt: '2026-11-02T00:00:00Z',
              endsAt: '2026-11-01T00:00:00Z',
              enabled: true,
            },
          ],
        }),
      'rules.0.endsAt',
    );
    fails(() => checkConfig({ ...base, constraints: { min: 5, max: 1 } }), 'constraints.min');
    fails(() => checkConfig({ ...base, valueType: 'BOOLEAN', defaultValue: true }), 'constraints');
    fails(
      () =>
        checkConfig({
          ...base,
          valueType: 'NUMBER',
          constraints: { options: ['a'] },
        }),
      'constraints.options',
    );
  });

  it('knows when a rule is active', () => {
    const now = new Date('2026-10-27T12:00:00Z');
    const rule = { enabled: true, startsAt: null, endsAt: null };
    expect(ruleActive(rule, now)).toBe(true);
    expect(ruleActive({ ...rule, enabled: false }, now)).toBe(false);
    expect(ruleActive({ ...rule, startsAt: new Date('2026-10-28T00:00:00Z') }, now)).toBe(false);
    expect(ruleActive({ ...rule, endsAt: now }, now)).toBe(false);
    expect(
      ruleActive(
        {
          ...rule,
          startsAt: new Date('2026-10-27T00:00:00Z'),
          endsAt: new Date('2026-10-28T00:00:00Z'),
        },
        now,
      ),
    ).toBe(true);
  });
});
