import { describe, expect, it } from 'vitest';
import { learnLesson } from './catalog';
import { chartMeaning } from './metrics';

describe('chart meanings', () => {
  it('covers Roblox and SDK metrics and always links to a real lesson', () => {
    for (const id of ['DailyActiveUsers', 'sdk.active_users', 'sdk.revenue_robux', 'sdk.errors']) {
      const meaning = chartMeaning(id);
      expect(meaning).toBeDefined();
      expect(learnLesson(meaning!.lesson)).toBeDefined();
    }
    expect(chartMeaning('sdk.unknown')).toBeUndefined();
  });
});
