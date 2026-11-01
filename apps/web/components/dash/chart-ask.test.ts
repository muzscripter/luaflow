import { describe, expect, it } from 'vitest';
import { chartQuestion } from './chart-ask.js';

const digest = {
  title: 'Live pulse',
  subtitle: 'Players by hour',
  rows: Array.from({ length: 20 }, (_, i) => `h${i}: Players ${i}`),
};

describe('chartQuestion', () => {
  it('names the chart and keeps the newest 14 rows', () => {
    const q = chartQuestion(digest);
    expect(q.startsWith('About the chart “Live pulse” (Players by hour) on this page.')).toBe(true);
    expect(q).toContain('h19: Players 19');
    expect(q).toContain('h6: Players 6');
    expect(q).not.toContain('h5: Players 5');
    expect(q).toContain('What does it show');
  });

  it('asks why for a clicked point, or passes a typed question', () => {
    expect(chartQuestion(digest, { point: 'Oct 28: Players 1,204' })).toContain(
      'Look at Oct 28: Players 1,204. Why did this happen?',
    );
    expect(chartQuestion({ title: 'Revenue', rows: [] }, { question: 'is this normal?' })).toBe(
      'About the chart “Revenue” on this page. My question: is this normal?',
    );
  });
});
