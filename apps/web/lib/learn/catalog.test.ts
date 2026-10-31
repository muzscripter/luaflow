import { describe, expect, it } from 'vitest';
import { LEARN_LESSONS, learnChapters, learnLesson, searchLessons } from './catalog';

describe('learn catalog', () => {
  it('has the course topics the brief asked for', () => {
    const slugs = LEARN_LESSONS.map((l) => l.slug);
    for (const needed of [
      'analytics-basics',
      'retention',
      'funnels',
      'ab-testing',
      'case-studies',
      'genre-release-prep',
      'monetization',
      'live-ops',
    ]) {
      expect(slugs).toContain(needed);
    }
  });

  it('searches by keyword', () => {
    expect(searchLessons('funnel drop').map((l) => l.slug)).toContain('funnels');
    expect(searchLessons('d1').map((l) => l.slug)).toContain('retention');
  });

  it('groups chapters in order', () => {
    const chapters = learnChapters();
    expect(chapters[0]?.chapter).toBe('Foundations');
    expect(learnLesson('funnels')?.docs).toContain('/docs/funnels');
  });
});
