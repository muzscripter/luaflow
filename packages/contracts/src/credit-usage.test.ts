import { describe, expect, it } from 'vitest';
import { creditUsageCsv, creditUsageWarning } from './credit-usage.js';

describe('credit usage', () => {
  it('warns at 80 and 100 percent without saying non-AI features stop', () => {
    expect(creditUsageWarning(21, 79, 100)).toBeNull();
    expect(creditUsageWarning(20, 80, 100)).toContain('80%');
    expect(creditUsageWarning(50, 100, 100)).toContain('remaining promotional or purchased');
    expect(creditUsageWarning(0, 100, 100)).toContain('Only hosted AI is paused');
  });

  it('exports token charges with CSV quoting and spreadsheet formula protection', () => {
    const csv = creditUsageCsv({
      byDay: [],
      byPurpose: [],
      events: [
        {
          id: 'id',
          purpose: 'conversation',
          label: '=HYPERLINK("evil")',
          model: 'shipLua, Quick',
          createdAt: '2026-10-29',
          inputTokens: 10,
          outputTokens: 2,
          credits: 1,
        },
      ],
    });
    expect(csv).toContain('"\'=HYPERLINK(""evil"")"');
    expect(csv).toContain('"shipLua, Quick"');
    expect(csv.endsWith('\r\n')).toBe(true);
  });
});
