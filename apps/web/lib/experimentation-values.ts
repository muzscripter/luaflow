/*
 * Allocation math and typed-value parsing for experiments and remote configs. Pure functions,
 * mirroring the refinements in @luaflow/contracts so the form explains a problem before the API
 * refuses it.
 */

export type ValueType = 'BOOLEAN' | 'NUMBER' | 'STRING' | 'JSON';

export const VALUE_TYPE_LABEL: Record<ValueType, string> = {
  BOOLEAN: 'Boolean',
  NUMBER: 'Number',
  STRING: 'String',
  JSON: 'JSON',
};

export const MIN_VARIANTS = 2;
export const MAX_VARIANTS = 5;
export const VARIANT_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
export const CONFIG_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]{1,63}$/;

export interface VariantDraft {
  key: string;
  name: string;
  isControl: boolean;
  allocation: number;
  valueType: ValueType;
  /** What the person typed; parsed with `parseTypedValue` on save. */
  valueText: string;
}

/** Splits 100 into `count` whole shares that differ by at most one, larger shares first. */
export function evenSplit(count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(100 / count);
  const extra = 100 - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

export const allocationTotal = (allocations: readonly number[]) =>
  allocations.reduce((sum, a) => sum + a, 0);

/**
 * Sets one share and spreads the rest over the others in proportion to what they had, keeping
 * every share a whole number of at least 1 and the total at exactly 100.
 */
export function rebalance(allocations: readonly number[], index: number, value: number): number[] {
  const count = allocations.length;
  if (count === 0 || index < 0 || index >= count) return [...allocations];
  if (count === 1) return [100];
  const fixed = Math.min(Math.max(Math.round(value), 1), 100 - (count - 1));
  const others = allocations.map((a, i) => (i === index ? 0 : Math.max(a, 0)));
  const otherTotal = allocationTotal(others);
  const remaining = 100 - fixed;
  const slots = count - 1;
  // Each other share gets 1 up front; the rest is spread by weight with largest remainders.
  const spare = remaining - slots;
  const raw = others.map((a, i) =>
    i === index ? 0 : otherTotal > 0 ? (a / otherTotal) * spare : spare / slots,
  );
  const floors = raw.map(Math.floor);
  let left = spare - allocationTotal(floors);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .filter(({ i }) => i !== index)
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] = (floors[i] ?? 0) + 1;
    left -= 1;
  }
  return floors.map((f, i) => (i === index ? fixed : f + 1));
}

/** Problems with a variant list, in plain words, matching SaveExperimentRequestSchema. */
export function variantIssues(variants: readonly VariantDraft[]): string[] {
  const issues: string[] = [];
  if (variants.length < MIN_VARIANTS) issues.push('Add a control and at least one variant.');
  if (variants.length > MAX_VARIANTS) issues.push('Use at most four variants besides the control.');
  if (variants.filter((v) => v.isControl).length !== 1) {
    issues.push('Exactly one variant must be the control.');
  }
  const total = allocationTotal(variants.map((v) => v.allocation));
  if (total !== 100) issues.push(`Allocations add up to ${total}%, they must add up to 100%.`);
  if (
    variants.some((v) => !Number.isInteger(v.allocation) || v.allocation < 1 || v.allocation > 100)
  ) {
    issues.push('Each allocation must be a whole number from 1 to 100.');
  }
  if (variants.some((v) => !VARIANT_KEY_PATTERN.test(v.key))) {
    issues.push('Variant keys use PascalCase and start with a letter.');
  }
  if (new Set(variants.map((v) => v.key)).size !== variants.length) {
    issues.push('Variant keys must be unique.');
  }
  if (variants.some((v) => !v.name.trim())) issues.push('Every variant needs a name.');
  for (const v of variants) {
    const parsed = parseTypedValue(v.valueType, v.valueText);
    if (!parsed.ok) {
      issues.push(`${v.name.trim() || v.key || 'A variant'}: ${parsed.error}`);
    }
  }
  return issues;
}

export type Parsed = { ok: true; value: unknown } | { ok: false; error: string };

/** Reads what a person typed as the given type. JSON must be an object or an array. */
export function parseTypedValue(type: ValueType, text: string): Parsed {
  switch (type) {
    case 'BOOLEAN':
      if (text === 'true') return { ok: true, value: true };
      if (text === 'false') return { ok: true, value: false };
      return { ok: false, error: 'Choose true or false.' };
    case 'NUMBER': {
      if (!text.trim()) return { ok: false, error: 'Enter a number.' };
      const value = Number(text);
      return Number.isFinite(value) ? { ok: true, value } : { ok: false, error: 'Enter a number.' };
    }
    case 'STRING':
      return text.length <= 2000
        ? { ok: true, value: text }
        : { ok: false, error: 'Text can be at most 2,000 characters.' };
    case 'JSON': {
      try {
        const value: unknown = JSON.parse(text);
        if (value === null || typeof value !== 'object') {
          return { ok: false, error: 'JSON must be an object or a list.' };
        }
        return { ok: true, value };
      } catch {
        return { ok: false, error: 'This is not valid JSON.' };
      }
    }
  }
}

/** The text an editor shows for a stored value. */
export function formatTypedValue(type: ValueType, value: unknown): string {
  if (type === 'JSON') return JSON.stringify(value ?? {}, null, 2);
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value) ?? '';
}

/** Best guess at a stored value's type, for variants that come back without one. */
export function inferValueType(value: unknown): ValueType {
  if (typeof value === 'boolean') return 'BOOLEAN';
  if (typeof value === 'number') return 'NUMBER';
  if (typeof value === 'string') return 'STRING';
  return 'JSON';
}

/** Short display of any value: strings quoted, JSON compact and cut. */
export function previewValue(value: unknown, max = 40): string {
  const text = typeof value === 'string' ? `"${value}"` : (JSON.stringify(value) ?? '—');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export interface Constraints {
  min?: number | undefined;
  max?: number | undefined;
  options?: string[] | undefined;
}

/** Checks a value against a config's constraints; null when it fits. */
export function constraintIssue(
  type: ValueType,
  value: unknown,
  constraints: Constraints | null | undefined,
): string | null {
  if (!constraints) return null;
  if (type === 'NUMBER' && typeof value === 'number') {
    if (constraints.min !== undefined && value < constraints.min) {
      return `Must be at least ${constraints.min}.`;
    }
    if (constraints.max !== undefined && value > constraints.max) {
      return `Must be at most ${constraints.max}.`;
    }
  }
  if (type === 'STRING' && typeof value === 'string' && constraints.options?.length) {
    if (!constraints.options.includes(value)) return 'Must be one of the allowed options.';
  }
  return null;
}

/** Moves one item up (-1) or down (+1) in a list, returning a new list. */
export function moveItem<T>(items: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(index, 1);
  if (moved !== undefined) next.splice(target, 0, moved);
  return next;
}

/** "Hard mode" → "hard_mode", for suggesting keys from names. */
export function toKey(name: string, max = 40): string {
  const key = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+/, '')
    .replace(/_+$/, '')
    .slice(0, max);
  return key;
}
