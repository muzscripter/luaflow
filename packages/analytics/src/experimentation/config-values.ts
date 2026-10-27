import { AppError, type SaveRemoteConfigRequest } from '@luaflow/contracts';
import { z } from 'zod';

export type RemoteConfigType = SaveRemoteConfigRequest['valueType'];
export type ConfigConstraints = NonNullable<SaveRemoteConfigRequest['constraints']>;

/** Serialized size limit for one value; the SDK hands values to game code as-is. */
export const MAX_VALUE_BYTES = 10_000;

function fail(path: string, message: string): never {
  throw new AppError('validation_failed', message, [{ path, message }]);
}

/** Problems with the constraints themselves (they must fit the type and each other). */
export function checkConstraints(type: RemoteConfigType, constraints: ConfigConstraints | null) {
  if (!constraints) return;
  const { min, max, options } = constraints;
  if ((min !== undefined || max !== undefined) && type !== 'NUMBER') {
    fail('constraints', 'Minimum and maximum only apply to number configs.');
  }
  if (min !== undefined && max !== undefined && min > max) {
    fail('constraints.min', 'The minimum must not be above the maximum.');
  }
  if (options !== undefined && type !== 'STRING') {
    fail('constraints.options', 'Allowed values only apply to text configs.');
  }
  if (options !== undefined && options.length === 0) {
    fail('constraints.options', 'List at least one allowed value, or remove the list.');
  }
}

/** Checks one value against the config's type and constraints. */
export function checkValue(
  type: RemoteConfigType,
  constraints: ConfigConstraints | null,
  value: unknown,
  path: string,
): void {
  switch (type) {
    case 'BOOLEAN':
      if (typeof value !== 'boolean') fail(path, 'This config needs true or false.');
      break;
    case 'NUMBER':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        fail(path, 'This config needs a number.');
      }
      if (constraints?.min !== undefined && value < constraints.min) {
        fail(path, `The value must be at least ${constraints.min}.`);
      }
      if (constraints?.max !== undefined && value > constraints.max) {
        fail(path, `The value must be at most ${constraints.max}.`);
      }
      break;
    case 'STRING':
      if (typeof value !== 'string') fail(path, 'This config needs text.');
      if (constraints?.options && !constraints.options.includes(value)) {
        fail(path, 'Pick one of the allowed values.');
      }
      break;
    case 'JSON':
      if (typeof value !== 'object' || value === null) {
        fail(path, 'This config needs a JSON object or array.');
      }
      break;
  }
  if (JSON.stringify(value).length > MAX_VALUE_BYTES) {
    fail(path, `Values are limited to ${MAX_VALUE_BYTES.toLocaleString('en-US')} characters.`);
  }
}

/** Everything about a config that is versioned, in the form stored in remote_config_versions. */
export const ConfigSnapshotSchema = z.object({
  key: z.string(),
  description: z.string().nullable(),
  valueType: z.enum(['BOOLEAN', 'NUMBER', 'STRING', 'JSON']),
  defaultValue: z.unknown(),
  constraints: z
    .object({
      min: z.number().optional(),
      max: z.number().optional(),
      options: z.array(z.string()).optional(),
    })
    .nullable(),
  testValue: z.unknown().nullable(),
  rules: z.array(
    z.object({
      segmentId: z.string().nullable(),
      rolloutPercent: z.number().int().min(1).max(100),
      value: z.unknown(),
      startsAt: z.string().nullable(),
      endsAt: z.string().nullable(),
      enabled: z.boolean(),
    }),
  ),
});
export type ConfigSnapshot = z.infer<typeof ConfigSnapshotSchema>;

/** Validates a whole config (defaults, test value, rules) before it is published. */
export function checkConfig(input: ConfigSnapshot): void {
  const constraints = input.constraints;
  checkConstraints(input.valueType, constraints);
  checkValue(input.valueType, constraints, input.defaultValue, 'defaultValue');
  if (input.testValue !== null && input.testValue !== undefined) {
    checkValue(input.valueType, constraints, input.testValue, 'testValue');
  }
  input.rules.forEach((rule, i) => {
    checkValue(input.valueType, constraints, rule.value, `rules.${i}.value`);
    if (rule.startsAt && rule.endsAt && Date.parse(rule.startsAt) >= Date.parse(rule.endsAt)) {
      fail(`rules.${i}.endsAt`, 'A rule must end after it starts.');
    }
  });
}

export function snapshotOf(input: SaveRemoteConfigRequest): ConfigSnapshot {
  return {
    key: input.key,
    description: input.description,
    valueType: input.valueType,
    defaultValue: input.defaultValue,
    constraints: input.constraints,
    testValue: input.testValue,
    rules: input.rules.map((rule) => ({
      segmentId: rule.segmentId,
      rolloutPercent: rule.rolloutPercent,
      value: rule.value,
      startsAt: rule.startsAt,
      endsAt: rule.endsAt,
      enabled: rule.enabled,
    })),
  };
}

/** True when the rule applies at `now` (enabled and inside its optional window). */
export function ruleActive(
  rule: { enabled: boolean; startsAt: Date | null; endsAt: Date | null },
  now: Date,
): boolean {
  if (!rule.enabled) return false;
  if (rule.startsAt && now < rule.startsAt) return false;
  if (rule.endsAt && now >= rule.endsAt) return false;
  return true;
}
