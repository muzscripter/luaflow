import { describe, expect, it } from 'vitest';
import { deadlineClause, progressCopy } from './event-progress';

const now = new Date(2026, 9, 29, 12, 0, 0);
const r = { total: 8, done: 0, blocked: 7, overdue: 4 };

describe('progressCopy', () => {
  it('says oldest overdue when the date is past', () => {
    expect(progressCopy(r, '2026-10-27', now)).toBe(
      '0 of 8 done, 7 blocked, 4 overdue, oldest overdue since Oct 27',
    );
  });
  it('says next due for a future date', () => {
    expect(progressCopy({ ...r, blocked: 0, overdue: 0 }, '2026-10-30', now)).toBe(
      '0 of 8 done, next due Oct 30',
    );
  });
  it('omits zero counts and a missing deadline', () => {
    expect(progressCopy({ total: 3, done: 3, blocked: 0, overdue: 0 }, null, now)).toBe(
      '3 of 3 done',
    );
  });
  it('handles an empty event', () => {
    expect(progressCopy({ total: 0, done: 0, blocked: 0, overdue: 0 }, '2026-10-30', now)).toBe(
      'No prep tasks yet',
    );
  });
});

describe('deadlineClause', () => {
  it('treats today as due today', () => {
    expect(deadlineClause('2026-10-29', now)).toBe('next due today');
  });
});
