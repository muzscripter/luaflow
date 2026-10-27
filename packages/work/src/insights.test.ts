import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, resolveToday } from './dates.js';
import { buildAttention, computeReadiness, releaseRisk, type TaskFacts } from './insights.js';

const task = (overrides: Partial<TaskFacts> = {}): TaskFacts => ({
  id: crypto.randomUUID(),
  number: 1,
  title: 'Task',
  status: 'TODO',
  priority: 'NONE',
  dueDate: null,
  assigneeId: 'u1',
  releaseId: null,
  openBlockers: 0,
  ...overrides,
});

describe('dates', () => {
  it('adds and compares calendar days', () => {
    expect(addDays('2026-10-30', 3)).toBe('2026-11-02');
    expect(daysBetween('2026-10-26', '2026-10-30')).toBe(4);
  });

  it('accepts the browser date only within a day of the server date', () => {
    const now = new Date('2026-10-26T23:30:00Z');
    expect(resolveToday('2026-10-27', now)).toBe('2026-10-27');
    expect(resolveToday('2026-10-25', now)).toBe('2026-10-25');
    expect(resolveToday('2026-11-20', now)).toBe('2026-10-26');
    expect(resolveToday(undefined, now)).toBe('2026-10-26');
  });
});

describe('computeReadiness', () => {
  it('counts done share without canceled tasks', () => {
    const r = computeReadiness(
      [
        task({ status: 'DONE' }),
        task({ status: 'CANCELED' }),
        task({ status: 'IN_PROGRESS', priority: 'URGENT', openBlockers: 1 }),
        task({ dueDate: '2026-10-20', assigneeId: null }),
      ],
      '2026-10-26',
    );
    expect(r).toEqual({
      total: 3,
      done: 1,
      open: 2,
      blocked: 1,
      highPriorityOpen: 1,
      overdue: 1,
      unassigned: 1,
      percent: 33,
    });
  });

  it('is 0% for an empty release', () => {
    expect(computeReadiness([], '2026-10-26').percent).toBe(0);
  });
});

describe('releaseRisk', () => {
  const base = {
    id: 'r1',
    name: 'Combat Update',
    status: 'IN_PROGRESS' as const,
    readiness: computeReadiness(
      [task({ status: 'DONE' }), task({ openBlockers: 1 })],
      '2026-10-26',
    ),
  };

  it('flags a release due soon with blocked work', () => {
    const risk = releaseRisk({ ...base, targetDate: '2026-10-30' }, '2026-10-26');
    expect(risk).toMatchObject({
      level: 'warning',
      title: 'Combat Update is due in 4 days at 50% done',
    });
    expect(risk?.detail).toContain('1 blocked');
  });

  it('is critical two days out and when past due', () => {
    expect(releaseRisk({ ...base, targetDate: '2026-10-27' }, '2026-10-26')?.level).toBe(
      'critical',
    );
    expect(releaseRisk({ ...base, targetDate: '2026-10-20' }, '2026-10-26')?.title).toContain(
      'past its target date',
    );
  });

  it('ignores far-off, shipped and finished releases', () => {
    expect(releaseRisk({ ...base, targetDate: '2026-12-30' }, '2026-10-26')).toBeNull();
    expect(
      releaseRisk({ ...base, status: 'RELEASED', targetDate: '2026-10-20' }, '2026-10-26'),
    ).toBeNull();
    const done = { ...base, readiness: computeReadiness([task({ status: 'DONE' })], '2026-10-26') };
    expect(releaseRisk({ ...done, targetDate: '2026-10-27' }, '2026-10-26')).toBeNull();
  });
});

describe('buildAttention', () => {
  it('puts critical items first and lists each task once', () => {
    const overdueBlocked = task({
      title: 'Fix inventory replication',
      dueDate: '2026-10-24',
      priority: 'HIGH',
      openBlockers: 2,
    });
    const items = buildAttention({
      today: '2026-10-26',
      tasks: [
        task({ title: 'Polish UI', dueDate: '2026-10-25' }),
        overdueBlocked,
        task({ title: 'Hotfix', priority: 'URGENT', assigneeId: null }),
        task({ title: 'Done', status: 'DONE', dueDate: '2026-10-01' }),
      ],
      releases: [],
      untrackedCriticalFindings: [
        {
          id: 'f1',
          projectId: 'p1',
          projectName: 'Yugen',
          title: 'No purchase handler',
          severity: 'CRITICAL',
        },
      ],
    });
    expect(items.map((item) => [item.level, item.title])).toEqual([
      ['critical', 'No purchase handler'],
      ['critical', 'Fix inventory replication'],
      ['warning', 'Polish UI'],
      ['warning', 'Hotfix'],
    ]);
    expect(items[1]?.detail).toBe('2 days overdue.');
  });
});
