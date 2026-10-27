import { AppError, SegmentDefinitionSchema, type SegmentDefinition } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { assertSegmentCompiles, compileSegment, escapeLike } from './segment-sql.js';

const scope = {
  orgId: '0190f0b8-0000-7000-8000-000000000001',
  projectId: '0190f0b8-0000-7000-8000-000000000002',
  now: new Date('2026-10-27T12:00:00Z'),
};

const parse = (d: unknown): SegmentDefinition => SegmentDefinitionSchema.parse(d);

describe('segment compiler', () => {
  it('binds every value as a parameter', () => {
    const sql = compileSegment(
      parse({
        type: 'group',
        op: 'and',
        conditions: [
          { type: 'condition', field: 'sessions', operator: 'gte', value: 3 },
          { type: 'condition', field: 'country', operator: 'in', value: ['us', "x' OR 1=1 --"] },
          { type: 'condition', field: 'is_payer', operator: 'eq', value: true },
        ],
      }),
      scope,
    );
    expect(sql.text).not.toContain('OR 1=1');
    expect(sql.text).toContain('p.sessions >= $3::numeric');
    expect(sql.text).toContain('p.country::text IN ($4::text,$5::text)');
    expect(sql.text).toContain('(p.robux_spent > 0)');
    expect(sql.values).toEqual([scope.orgId, scope.projectId, 3, 'US', "X' OR 1=1 --"]);
  });

  it('joins groups with AND / OR in parentheses', () => {
    const sql = compileSegment(
      parse({
        type: 'group',
        op: 'or',
        conditions: [
          { type: 'condition', field: 'level', operator: 'gt', value: 10 },
          {
            type: 'group',
            op: 'and',
            conditions: [
              { type: 'condition', field: 'last_seen_days_ago', operator: 'lte', value: 7 },
              { type: 'condition', field: 'platform', operator: 'neq', value: 'Console' },
            ],
          },
        ],
      }),
      scope,
    );
    expect(sql.text).toMatch(/\(.*attributes->>'level'.* OR \(FLOOR\(EXTRACT\(EPOCH FROM/s);
    expect(sql.text).toContain('p.platform IS DISTINCT FROM');
    expect(sql.values).toContain(scope.now);
  });

  it('compiles event conditions with exact or escaped prefix names', () => {
    const sql = compileSegment(
      parse({
        type: 'group',
        op: 'and',
        conditions: [
          { type: 'event', category: 'design', name: 'Quest_1:*', operator: 'did', minCount: 2 },
          { type: 'event', category: 'purchase', name: 'Shop:Gems', operator: 'did_not' },
        ],
      }),
      scope,
    );
    expect(sql.text).toContain("e.environment = 'LIVE'");
    expect(sql.text).toContain('e.name LIKE $');
    expect(sql.text).toContain('e.name = $');
    expect(sql.values).toContain('Quest\\_1:%');
    expect(sql.values).toContain('Shop:Gems');
    const since = sql.values.find(
      (v) => v instanceof Date && v.getTime() === scope.now.getTime() - 30 * 86_400_000,
    );
    expect(since).toBeDefined();
    expect(sql.text).toMatch(/>= \$\d+::int/);
    expect(sql.text).toMatch(/< \$\d+::int/);
  });

  it('refuses field/operator/value mismatches', () => {
    const bad = [
      { type: 'condition', field: 'sessions', operator: 'eq', value: 'many' },
      { type: 'condition', field: 'is_payer', operator: 'gt', value: true },
      { type: 'condition', field: 'country', operator: 'gt', value: 'US' },
      { type: 'condition', field: 'country', operator: 'in', value: 'US' },
      { type: 'condition', field: 'level', operator: 'in', value: ['1'] },
    ];
    for (const condition of bad) {
      expect(() =>
        assertSegmentCompiles(parse({ type: 'group', op: 'and', conditions: [condition] })),
      ).toThrow(AppError);
    }
  });

  it('escapes LIKE wildcards', () => {
    expect(escapeLike('a%b_c\\d')).toBe('a\\%b\\_c\\\\d');
  });
});
