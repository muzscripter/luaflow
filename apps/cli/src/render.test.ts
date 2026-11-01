import { describe, expect, it } from 'vitest';
import { chartLines, diagnosisLines, renderMarkdown, sparkline, tableLines } from './render.js';
import { whyPrompt } from './slash.js';
import { makePaint, visible } from './tui.js';

const paint = makePaint(false);

describe('terminal rendering', () => {
  it('boxes markdown tables and right-aligns numbers', () => {
    const lines = renderMarkdown(
      ['Here:', '| Metric | Now |', '|---|---:|', '| D1 | 14% |', '| D7 | 6.5% |', 'Done.'].join(
        '\n',
      ),
      80,
      paint,
    );
    expect(lines[0]).toBe('Here:');
    expect(lines[1]).toMatch(/^┌─+┬─+┐$/);
    expect(lines).toContain('│ Metric │  Now │');
    expect(lines).toContain('│ D1     │  14% │');
    expect(lines.at(-1)).toBe('Done.');
  });

  it('shrinks a wide table to the terminal width', () => {
    const long = 'x'.repeat(200);
    const lines = tableLines(
      [
        ['A', 'B'],
        [long, 'short'],
      ],
      60,
      paint,
    );
    for (const line of lines) expect(visible(line)).toBeLessThanOrEqual(60);
  });

  it('draws headings, bullets and bold', () => {
    expect(renderMarkdown('## Why\n- **D1** is low', 80, paint)).toEqual(['Why', '• D1 is low']);
  });

  it('draws a trend line and the change from the period before', () => {
    expect(sparkline([1, 2, 3, 4, 5, 6, 7, 8], 8)).toBe('▁▂▃▄▅▆▇█');
    const lines = chartLines(
      {
        metric: { label: 'Daily players', unit: 'count' },
        series: [{ label: 'All', total: 900, latest: 120, points: [100, 110, 120] }],
        previousPeriod: [{ label: 'All', total: 1000 }],
      },
      80,
      paint,
    );
    expect(lines[0]).toContain('Daily players');
    expect(lines[1]).toContain('now 120');
    expect(lines[1]).toContain('▼ 10%');
  });

  it('shows each diagnosed number against its bar', () => {
    const lines = diagnosisLines(
      {
        readings: [
          {
            label: 'D1 retention',
            shown: '14.0%',
            bar: { shown: '20.0%' },
            verdict: 'below_bar',
            gap: { relative: 0.3 },
          },
        ],
      },
      80,
      paint,
    );
    expect(lines.join('\n')).toContain('30% off');
    expect(lines.join('\n')).toContain('20.0%');
  });

  it('turns /why into an analyst request that starts with the question', () => {
    expect(whyPrompt('  ')).toBeNull();
    const asked = whyPrompt("players don't come back") ?? '';
    expect(asked.split('\n')[0]).toBe("/why players don't come back");
    expect(asked).toContain('diagnose_game');
  });
});
