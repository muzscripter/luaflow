import { describe, expect, it } from 'vitest';
import { fundingAlert, worstAlert } from './alerts.js';

describe('fundingAlert', () => {
  it('reports ok under the threshold', () => {
    const result = fundingAlert(1000, 200, 80);
    expect(result.remaining).toBe(800);
    expect(result.alert.level).toBe('ok');
    expect(result.alert.spendPct).toBe(20);
  });

  it('warns at the configured threshold', () => {
    const result = fundingAlert(100, 80, 80);
    expect(result.alert.level).toBe('warning');
    expect(result.alert.spendPct).toBe(80);
  });

  it('marks over when spend exceeds allocation', () => {
    const result = fundingAlert(50, 75, 80);
    expect(result.remaining).toBe(-25);
    expect(result.alert.level).toBe('over');
  });

  it('handles zero allocation with spend as over', () => {
    expect(fundingAlert(0, 10, 80).alert.level).toBe('over');
    expect(fundingAlert(0, 0, 80).alert.level).toBe('ok');
  });
});

describe('worstAlert', () => {
  it('prefers over, then warning', () => {
    expect(
      worstAlert([
        { level: 'ok', spendPct: 10, message: 'ok' },
        { level: 'warning', spendPct: 80, message: 'warn' },
        { level: 'over', spendPct: 120, message: 'over' },
      ]).level,
    ).toBe('over');
    expect(
      worstAlert([
        { level: 'ok', spendPct: 10, message: 'ok' },
        { level: 'warning', spendPct: 80, message: 'warn' },
      ]).level,
    ).toBe('warning');
  });
});
