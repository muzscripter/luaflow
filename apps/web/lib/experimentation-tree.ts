import {
  SEGMENT_FIELDS,
  type EventCategory,
  type SegmentDefinition,
  type SegmentField,
  type SegmentNode,
} from '@luaflow/contracts';

/*
 * Editing helpers for a segment's condition tree. Every function returns a new tree and leaves
 * the one it was given untouched, so React state can hold the tree directly. A node is found by
 * its path: the child indexes from the root group down, `[]` being the root itself.
 */

export type Path = readonly number[];
export type GroupNode = Extract<SegmentNode, { type: 'group' }>;
export type FieldCondition = Extract<SegmentNode, { type: 'condition' }>;
export type EventCondition = Extract<SegmentNode, { type: 'event' }>;
export type Operator = FieldCondition['operator'];

/** Mirrors SegmentDefinitionSchema: the root is depth 1 and groups nest at most three deep. */
export const MAX_GROUP_DEPTH = 3;
/** Mirrors the schema's `.max(20)` on every group's conditions. */
export const MAX_CONDITIONS_PER_GROUP = 20;

export type FieldKind = 'number' | 'boolean' | 'country' | 'platform' | 'text';

export const PLATFORMS = ['desktop', 'mobile', 'tablet', 'console', 'vr', 'unknown'] as const;

export const FIELD_META: Record<
  SegmentField,
  { label: string; kind: FieldKind; unit?: string; hint?: string }
> = {
  sessions: { label: 'Sessions played', kind: 'number', unit: 'sessions' },
  playtime_seconds: { label: 'Total playtime', kind: 'number', unit: 'minutes' },
  purchases: { label: 'Purchases made', kind: 'number', unit: 'purchases' },
  robux_spent: { label: 'Robux spent', kind: 'number', unit: 'Robux' },
  is_payer: { label: 'Has paid', kind: 'boolean' },
  first_seen_days_ago: { label: 'First seen', kind: 'number', unit: 'days ago' },
  last_seen_days_ago: { label: 'Last seen', kind: 'number', unit: 'days ago' },
  country: { label: 'Country', kind: 'country', hint: 'Two-letter codes, e.g. US, BR, DE' },
  platform: { label: 'Platform', kind: 'platform' },
  last_build: { label: 'Last build played', kind: 'text', hint: 'Your build label, e.g. 1.4.2' },
  level: { label: 'Level', kind: 'number', unit: 'level' },
};

export const FIELD_OPTIONS = SEGMENT_FIELDS.map((field) => ({
  value: field,
  label: FIELD_META[field].label,
}));

export const OPERATOR_LABEL: Record<Operator, string> = {
  gt: 'is more than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  eq: 'is',
  neq: 'is not',
  in: 'is any of',
  not_in: 'is none of',
};

export const OPERATORS_BY_KIND: Record<FieldKind, Operator[]> = {
  number: ['gte', 'gt', 'lte', 'lt', 'eq', 'neq'],
  boolean: ['eq'],
  country: ['in', 'not_in'],
  platform: ['eq', 'neq', 'in', 'not_in'],
  text: ['eq', 'neq', 'in', 'not_in'],
};

/** Playtime is stored in seconds and edited in minutes. */
export const toDisplayNumber = (field: SegmentField, value: number) =>
  field === 'playtime_seconds' ? Math.round(value / 60) : value;
export const fromDisplayNumber = (field: SegmentField, value: number) =>
  field === 'playtime_seconds' ? value * 60 : value;

export function defaultCondition(field: SegmentField = 'sessions'): FieldCondition {
  switch (FIELD_META[field].kind) {
    case 'boolean':
      return { type: 'condition', field, operator: 'eq', value: true };
    case 'country':
      return { type: 'condition', field, operator: 'in', value: ['US'] };
    case 'platform':
      return { type: 'condition', field, operator: 'eq', value: 'mobile' };
    case 'text':
      return { type: 'condition', field, operator: 'eq', value: '' };
    default:
      return { type: 'condition', field, operator: 'gte', value: fromDisplayNumber(field, 1) };
  }
}

export function defaultEventCondition(category: EventCategory = 'design'): EventCondition {
  return { type: 'event', category, name: '', operator: 'did', minCount: 1, withinDays: 30 };
}

export const emptyGroup = (op: 'and' | 'or' = 'and'): GroupNode => ({
  type: 'group',
  op,
  conditions: [],
});

export const newDefinition = (): SegmentDefinition => ({
  type: 'group',
  op: 'and',
  conditions: [defaultCondition()],
});

/**
 * Changing a condition's operator keeps its value when it still fits: a list operator needs an
 * array, a single-value operator needs one value.
 */
export function withOperator(condition: FieldCondition, operator: Operator): FieldCondition {
  const isList = operator === 'in' || operator === 'not_in';
  const value = condition.value;
  if (isList && !Array.isArray(value)) {
    return { ...condition, operator, value: typeof value === 'string' && value ? [value] : [''] };
  }
  if (!isList && Array.isArray(value)) {
    return { ...condition, operator, value: value[0] ?? '' };
  }
  return { ...condition, operator };
}

export function getNode(root: GroupNode, path: Path): SegmentNode | undefined {
  let node: SegmentNode | undefined = root;
  for (const index of path) {
    if (node?.type !== 'group') return undefined;
    node = node.conditions[index];
  }
  return node;
}

/** Replaces the node at `path` with what `update` returns. Unknown paths leave the tree as is. */
export function updateNode<T extends SegmentNode>(
  root: T,
  path: Path,
  update: (node: SegmentNode) => SegmentNode,
): T {
  if (path.length === 0) return update(root) as T;
  if (root.type !== 'group') return root;
  const [head, ...rest] = path;
  if (head === undefined || head < 0 || head >= root.conditions.length) return root;
  return {
    ...root,
    conditions: root.conditions.map((child, index) =>
      index === head ? updateNode(child, rest, update) : child,
    ),
  };
}

function updateGroup<T extends SegmentNode>(
  root: T,
  path: Path,
  update: (group: GroupNode) => GroupNode,
): T {
  return updateNode(root, path, (node) => (node.type === 'group' ? update(node) : node));
}

/** Appends `node` to the group at `groupPath`, unless that would break the group or depth limits. */
export function addNode<T extends GroupNode>(root: T, groupPath: Path, node: SegmentNode): T {
  if (node.type === 'group' && !canAddGroup(root, groupPath)) return root;
  return updateGroup(root, groupPath, (group) =>
    group.conditions.length >= MAX_CONDITIONS_PER_GROUP
      ? group
      : { ...group, conditions: [...group.conditions, node] },
  );
}

/**
 * Removes the node at `path`. A nested group left empty is removed too, since the schema needs
 * at least one condition per group; the root may be left empty while editing.
 */
export function removeNode<T extends GroupNode>(root: T, path: Path): T {
  if (path.length === 0) return root;
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1] as number;
  const next = updateGroup(root, parentPath, (group) => ({
    ...group,
    conditions: group.conditions.filter((_, i) => i !== index),
  }));
  const parent = getNode(next, parentPath);
  if (parentPath.length > 0 && parent?.type === 'group' && parent.conditions.length === 0) {
    return removeNode(next, parentPath);
  }
  return next;
}

/** Moves the node at `path` up (-1) or down (+1) among its siblings. */
export function moveNode<T extends GroupNode>(root: T, path: Path, delta: -1 | 1): T {
  if (path.length === 0) return root;
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1] as number;
  return updateGroup(root, parentPath, (group) => {
    const target = index + delta;
    if (target < 0 || target >= group.conditions.length) return group;
    const conditions = [...group.conditions];
    const [moved] = conditions.splice(index, 1);
    if (moved) conditions.splice(target, 0, moved);
    return { ...group, conditions };
  });
}

export const setGroupOp = <T extends GroupNode>(root: T, path: Path, op: 'and' | 'or'): T =>
  updateGroup(root, path, (group) => ({ ...group, op }));

/** Depth of the deepest group, the root being 1. Conditions add nothing. */
export function treeDepth(node: SegmentNode): number {
  return node.type === 'group' ? 1 + Math.max(0, ...node.conditions.map(treeDepth)) : 0;
}

/** Depth the group at `groupPath` sits at: the root is 1. */
export const groupDepth = (groupPath: Path) => groupPath.length + 1;

/** A new group inside the one at `groupPath` would sit one level deeper. */
export function canAddGroup(root: GroupNode, groupPath: Path): boolean {
  const group = getNode(root, groupPath);
  return (
    group?.type === 'group' &&
    groupDepth(groupPath) + 1 <= MAX_GROUP_DEPTH &&
    group.conditions.length < MAX_CONDITIONS_PER_GROUP
  );
}

export const countConditions = (node: SegmentNode): number =>
  node.type === 'group' ? node.conditions.reduce((sum, c) => sum + countConditions(c), 0) : 1;

/**
 * What would stop the definition from saving, in plain words. Mirrors SegmentDefinitionSchema
 * and its condition schemas so the builder can explain before the API refuses.
 */
export function definitionIssues(root: GroupNode): string[] {
  const issues = new Set<string>();
  if (treeDepth(root) > MAX_GROUP_DEPTH) {
    issues.add('Groups can be nested at most three levels deep.');
  }
  const visit = (node: SegmentNode) => {
    if (node.type === 'group') {
      if (node.conditions.length === 0) issues.add('Add at least one condition.');
      if (node.conditions.length > MAX_CONDITIONS_PER_GROUP) {
        issues.add(`A group can hold at most ${MAX_CONDITIONS_PER_GROUP} conditions.`);
      }
      node.conditions.forEach(visit);
      return;
    }
    if (node.type === 'event') {
      if (!node.name.trim()) issues.add('Every event condition needs an event name.');
      if (!Number.isInteger(node.minCount) || node.minCount < 1 || node.minCount > 10_000) {
        issues.add('Event counts must be whole numbers from 1 to 10,000.');
      }
      if (!Number.isInteger(node.withinDays) || node.withinDays < 1 || node.withinDays > 90) {
        issues.add('Event look-back windows must be 1 to 90 days.');
      }
      return;
    }
    const { value } = node;
    if (Array.isArray(value)) {
      const cleaned = value.map((v) => v.trim()).filter(Boolean);
      if (cleaned.length === 0) issues.add(`${FIELD_META[node.field].label} needs a value.`);
      if (value.length > 50) issues.add('A list can hold at most 50 values.');
      if (node.field === 'country' && cleaned.some((v) => !/^[A-Z]{2}$/.test(v))) {
        issues.add('Countries are two-letter codes such as US or BR.');
      }
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value)) issues.add(`${FIELD_META[node.field].label} needs a number.`);
    } else if (typeof value === 'string') {
      if (!value.trim()) issues.add(`${FIELD_META[node.field].label} needs a value.`);
      if (value.length > 40) issues.add('Values can be at most 40 characters.');
    }
  };
  visit(root);
  return [...issues];
}

/** Trims list values before saving, so "US, BR" typed with spaces matches. */
export function cleanDefinition(root: SegmentDefinition): SegmentDefinition {
  const clean = (node: SegmentNode): SegmentNode => {
    if (node.type === 'group') return { ...node, conditions: node.conditions.map(clean) };
    if (node.type === 'event') return { ...node, name: node.name.trim() };
    if (Array.isArray(node.value)) {
      return { ...node, value: node.value.map((v) => v.trim()).filter(Boolean) };
    }
    if (typeof node.value === 'string') return { ...node, value: node.value.trim() };
    return node;
  };
  return clean(root) as SegmentDefinition;
}

/** One-line reading of a condition, for lists and review screens. */
export function describeNode(node: SegmentNode): string {
  if (node.type === 'group') {
    const joiner = node.op === 'and' ? ' and ' : ' or ';
    return node.conditions
      .map((c) => (c.type === 'group' ? `(${describeNode(c)})` : describeNode(c)))
      .join(joiner);
  }
  if (node.type === 'event') {
    const verb = node.operator === 'did' ? 'did' : 'did not do';
    return `${verb} ${node.category} "${node.name || '…'}" at least ${node.minCount}× in ${node.withinDays} days`;
  }
  const meta = FIELD_META[node.field];
  const value = Array.isArray(node.value)
    ? node.value.join(', ')
    : typeof node.value === 'number'
      ? `${toDisplayNumber(node.field, node.value)}${meta.unit ? ` ${meta.unit}` : ''}`
      : typeof node.value === 'boolean'
        ? node.value
          ? 'yes'
          : 'no'
        : node.value;
  return `${meta.label} ${OPERATOR_LABEL[node.operator]} ${value}`;
}
