import type { WhatsNewItem } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { isoWeekKey, pickRecentNotes } from './whats-new-week';

const note = (date: string): WhatsNewItem => ({
  id: date,
  date,
  title: `Note ${date}`,
  summary: '',
  changes: [],
  createdAt: `${date}T00:00:00.000Z`,
  read: false,
});

const NOW = Date.parse('2026-11-04T12:00:00Z');

describe('pickRecentNotes', () => {
  it('keeps notes from the last 7 days, newest first, at most 3', () => {
    const items = ['2026-10-20', '2026-11-03', '2026-10-29', '2026-11-01', '2026-11-04'].map(note);
    const picked = pickRecentNotes(items, NOW);
    expect(picked.notes.map((i) => i.date)).toEqual(['2026-11-04', '2026-11-03', '2026-11-01']);
    expect(picked.thisWeek).toBe(true);
  });

  it('falls back to the latest 3 when nothing is recent', () => {
    const items = ['2026-09-01', '2026-10-10', '2026-10-01', '2026-08-01'].map(note);
    const picked = pickRecentNotes(items, NOW);
    expect(picked.notes.map((i) => i.date)).toEqual(['2026-10-10', '2026-10-01', '2026-09-01']);
    expect(picked.thisWeek).toBe(false);
  });

  it('returns nothing when there are no notes', () => {
    expect(pickRecentNotes([], NOW)).toEqual({ notes: [], thisWeek: false });
  });
});

describe('isoWeekKey', () => {
  it('names the ISO week', () => {
    expect(isoWeekKey(NOW)).toBe('2026-W45');
    expect(isoWeekKey(Date.parse('2026-01-01T00:00:00Z'))).toBe('2026-W01');
    expect(isoWeekKey(Date.parse('2027-01-01T00:00:00Z'))).toBe('2026-W53');
    expect(isoWeekKey(Date.parse('2024-12-30T00:00:00Z'))).toBe('2025-W01');
  });
});
