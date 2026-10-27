import { SaveExperimentRequestSchema, SegmentDefinitionSchema } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import {
  allowedTransitions,
  formatEstimate,
  formatLift,
  formatMetric,
  sampleProgress,
  unwrap,
  VERDICT,
} from './experimentation';
import {
  addNode,
  canAddGroup,
  defaultCondition,
  defaultEventCondition,
  definitionIssues,
  emptyGroup,
  getNode,
  moveNode,
  newDefinition,
  removeNode,
  setGroupOp,
  treeDepth,
  withOperator,
  type GroupNode,
} from './experimentation-tree';
import {
  allocationTotal,
  constraintIssue,
  evenSplit,
  moveItem,
  parseTypedValue,
  rebalance,
  toKey,
  variantIssues,
  type VariantDraft,
} from './experimentation-values';
import {
  activeKeys,
  categoryRows,
  isHealthy,
  isOutdated,
  SDK_STAGE,
  statusRefreshMs,
} from './sdk-setup';

describe('allocation', () => {
  it('splits evenly and always sums to 100', () => {
    expect(evenSplit(2)).toEqual([50, 50]);
    expect(evenSplit(3)).toEqual([34, 33, 33]);
    for (let n = 1; n <= 5; n++) expect(allocationTotal(evenSplit(n))).toBe(100);
  });

  it('rebalances the other shares in proportion and keeps every share at least 1', () => {
    expect(rebalance([50, 50], 0, 70)).toEqual([70, 30]);
    expect(rebalance([50, 25, 25], 0, 20)).toEqual([20, 40, 40]);
    const tight = rebalance([34, 33, 33], 1, 100);
    expect(tight).toEqual([1, 98, 1]);
    for (const [allocs, i, v] of [
      [[20, 20, 20, 20, 20], 3, 37],
      [[1, 99], 0, 0],
      [[10, 80, 10], 2, 55],
    ] as const) {
      const next = rebalance(allocs, i, v);
      expect(allocationTotal(next)).toBe(100);
      expect(Math.min(...next)).toBeGreaterThanOrEqual(1);
    }
  });

  const variant = (over: Partial<VariantDraft> = {}): VariantDraft => ({
    key: 'control',
    name: 'Control',
    isControl: true,
    allocation: 50,
    valueType: 'NUMBER',
    valueText: '1',
    ...over,
  });

  it('flags the same problems as the contract refinements', () => {
    const ok = [
      variant(),
      variant({ key: 'hard', name: 'Hard', isControl: false, valueText: '2' }),
    ];
    expect(variantIssues(ok)).toEqual([]);
    const body = {
      key: 'difficulty',
      name: 'Difficulty',
      primaryMetric: 'd1_retention',
      variants: ok.map((v) => ({
        key: v.key,
        name: v.name,
        isControl: v.isControl,
        allocation: v.allocation,
        value: Number(v.valueText),
      })),
    };
    expect(SaveExperimentRequestSchema.safeParse(body).success).toBe(true);

    const bad = [variant(), variant({ name: 'Copy', allocation: 40 })];
    const issues = variantIssues(bad);
    expect(issues).toContain('Exactly one variant must be the control.');
    expect(issues).toContain('Allocations add up to 90%, they must add up to 100%.');
    expect(issues).toContain('Variant keys must be unique.');
    expect(variantIssues([variant({ allocation: 100 })])).toContain(
      'Add a control and at least one variant.',
    );
    expect(
      variantIssues([
        variant(),
        variant({ key: 'big', name: 'Big', isControl: false, valueType: 'JSON', valueText: '{' }),
      ]),
    ).toContain('Big: This is not valid JSON.');
  });
});

describe('typed values', () => {
  it('parses each type and refuses what the contract refuses', () => {
    expect(parseTypedValue('BOOLEAN', 'true')).toEqual({ ok: true, value: true });
    expect(parseTypedValue('NUMBER', '1.5')).toEqual({ ok: true, value: 1.5 });
    expect(parseTypedValue('NUMBER', '').ok).toBe(false);
    expect(parseTypedValue('JSON', '{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseTypedValue('JSON', '3').ok).toBe(false);
    expect(parseTypedValue('STRING', 'x'.repeat(2001)).ok).toBe(false);
  });

  it('checks constraints', () => {
    expect(constraintIssue('NUMBER', 5, { min: 1, max: 10 })).toBeNull();
    expect(constraintIssue('NUMBER', 11, { max: 10 })).toBe('Must be at most 10.');
    expect(constraintIssue('STRING', 'b', { options: ['a'] })).not.toBeNull();
  });

  it('moves items and suggests keys', () => {
    expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(toKey('Hard mode 2!')).toBe('hard_mode_2');
    expect(toKey('2 lives')).toBe('lives');
  });
});

describe('condition tree', () => {
  const tree = (): GroupNode => ({
    type: 'group',
    op: 'and',
    conditions: [
      defaultCondition('sessions'),
      {
        type: 'group',
        op: 'or',
        conditions: [
          defaultCondition('country'),
          { ...defaultEventCondition(), name: 'Tutorial:Complete' },
        ],
      },
    ],
  });

  it('adds, removes and moves nodes without touching the original', () => {
    const original = tree();
    const snapshot = JSON.stringify(original);
    const added = addNode(original, [1], defaultCondition('platform'));
    expect((getNode(added, [1]) as GroupNode).conditions).toHaveLength(3);
    const moved = moveNode(added, [1, 2], -1);
    expect(getNode(moved, [1, 1])).toMatchObject({ field: 'platform' });
    const removed = removeNode(moved, [0]);
    expect(removed.conditions).toHaveLength(1);
    expect(setGroupOp(removed, [], 'or').op).toBe('or');
    expect(JSON.stringify(original)).toBe(snapshot);
  });

  it('removes a nested group when its last condition goes', () => {
    const one: GroupNode = {
      type: 'group',
      op: 'and',
      conditions: [
        defaultCondition(),
        { type: 'group', op: 'or', conditions: [defaultCondition()] },
      ],
    };
    expect(removeNode(one, [1, 0]).conditions).toHaveLength(1);
  });

  it('enforces the three-level depth limit', () => {
    let root = tree();
    expect(canAddGroup(root, [])).toBe(true);
    expect(canAddGroup(root, [1])).toBe(true);
    root = addNode(root, [1], { ...emptyGroup(), conditions: [defaultCondition()] });
    expect(treeDepth(root)).toBe(3);
    expect(canAddGroup(root, [1, 2])).toBe(false);
    const refused = addNode(root, [1, 2], { ...emptyGroup(), conditions: [defaultCondition()] });
    expect(refused).toEqual(root);
    expect(SegmentDefinitionSchema.safeParse(root).success).toBe(true);
  });

  it('explains what would fail validation', () => {
    expect(definitionIssues(newDefinition())).toEqual([]);
    expect(definitionIssues(emptyGroup())).toContain('Add at least one condition.');
    const root: GroupNode = {
      type: 'group',
      op: 'and',
      conditions: [defaultEventCondition(), { ...defaultCondition('country'), value: ['usa'] }],
    };
    const issues = definitionIssues(root);
    expect(issues).toContain('Every event condition needs an event name.');
    expect(issues).toContain('Countries are two-letter codes such as US or BR.');
  });

  it('keeps values compatible when the operator changes', () => {
    const c = { ...defaultCondition('last_build'), value: '1.2.0' };
    expect(withOperator(c, 'in').value).toEqual(['1.2.0']);
    expect(withOperator(withOperator(c, 'in'), 'eq').value).toBe('1.2.0');
  });
});

describe('labels and status', () => {
  it('maps status to transitions', () => {
    expect(allowedTransitions({ status: 'DRAFT', plannedStartAt: null })).toEqual([
      'start',
      'cancel',
    ]);
    expect(
      allowedTransitions({ status: 'DRAFT', plannedStartAt: '2026-11-01T00:00:00Z' }),
    ).toContain('schedule');
    expect(allowedTransitions({ status: 'RUNNING', plannedStartAt: null })).toEqual([
      'stop',
      'cancel',
    ]);
    expect(allowedTransitions({ status: 'ARCHIVED', plannedStartAt: null })).toEqual([]);
  });

  it('claims a difference only for the two significant verdicts', () => {
    const claims = Object.entries(VERDICT)
      .filter(([, v]) => v.tone === 'ok')
      .map(([k]) => k);
    expect(claims).toEqual(['variant_better']);
  });

  it('formats metrics, lift, estimates and progress', () => {
    expect(formatMetric('d1_retention', 0.3125)).toBe('31.3%');
    expect(formatMetric('playtime_per_user', 600)).toBe('10.0 min');
    expect(formatLift(0.042)).toBe('+4.2%');
    expect(formatLift(-0.01)).toBe('-1.0%');
    expect(formatEstimate({ size: 1240, activePlayers: 10_000, share: 0.124 })).toBe(
      '~1,240 players · 12% of active',
    );
    expect(formatEstimate({ size: 3, activePlayers: 10_000, share: null })).toBe(
      '~3 players · <1% of active',
    );
    expect(sampleProgress(50, 100)).toBe(0.5);
    expect(sampleProgress(500, 100)).toBe(1);
    expect(sampleProgress(5, null)).toBeNull();
  });

  it('accepts single resources with or without an envelope', () => {
    expect(unwrap({ segment: { id: 1 } }, 'segment')).toEqual({ id: 1 });
    expect(unwrap({ id: 1 }, 'segment')).toEqual({ id: 1 });
  });
});

describe('sdk setup', () => {
  it('only calls receiving_events healthy', () => {
    expect(isHealthy('receiving_events')).toBe(true);
    for (const stage of [
      'no_key',
      'waiting_for_first_event',
      'receiving_test_events',
      'stale',
    ] as const) {
      expect(isHealthy(stage)).toBe(false);
      expect(SDK_STAGE[stage].label).not.toBe('Healthy');
    }
  });

  it('polls every 10 s while waiting', () => {
    expect(statusRefreshMs('waiting_for_first_event')).toBe(10_000);
    expect(statusRefreshMs('no_key')).toBe(false);
  });

  it('lists every category and filters revoked keys', () => {
    const rows = categoryRows({ categories: [{ category: 'design', count: 4, lastAt: null }] });
    expect(rows).toHaveLength(10);
    expect(rows.find((r) => r.category === 'design')?.tracking).toBe(true);
    expect(rows.find((r) => r.category === 'purchase')?.tracking).toBe(false);
    const key = {
      id: 'a',
      label: 'a',
      environment: 'LIVE' as const,
      prefix: 'slk_',
      createdAt: '',
      lastUsedAt: null,
      revokedAt: null,
    };
    expect(activeKeys([key, { ...key, id: 'b', revokedAt: '2026-01-01T00:00:00Z' }])).toHaveLength(
      1,
    );
  });

  it('compares SDK versions', () => {
    expect(isOutdated('1.2.0', '1.10.0')).toBe(true);
    expect(isOutdated('1.10.0', '1.10.0')).toBe(false);
    expect(isOutdated(null, '1.0.0')).toBe(false);
  });
});
