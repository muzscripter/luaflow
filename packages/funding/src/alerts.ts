import type { FundingAlertDto } from '@luaflow/contracts';

/** Derive remaining and alert state from allocated vs recorded spend. */
export function fundingAlert(
  totalAllocated: number,
  totalSpend: number,
  alertThresholdPct: number,
): { remaining: number; alert: FundingAlertDto } {
  const remaining = roundMoney(totalAllocated - totalSpend);
  if (totalAllocated <= 0) {
    if (totalSpend > 0) {
      return {
        remaining,
        alert: {
          level: 'over',
          spendPct: null,
          message: 'Spend is recorded but this budget has no allocation.',
        },
      };
    }
    return {
      remaining,
      alert: { level: 'ok', spendPct: null, message: 'No allocation yet.' },
    };
  }
  const spendPct = Math.round((totalSpend / totalAllocated) * 10_000) / 100;
  if (totalSpend > totalAllocated) {
    return {
      remaining,
      alert: {
        level: 'over',
        spendPct,
        message: `Over budget by ${formatMoney(totalSpend - totalAllocated)} (${spendPct}% spent).`,
      },
    };
  }
  if (spendPct >= alertThresholdPct) {
    return {
      remaining,
      alert: {
        level: 'warning',
        spendPct,
        message: `${spendPct}% of the budget is spent (alert at ${alertThresholdPct}%).`,
      },
    };
  }
  return {
    remaining,
    alert: {
      level: 'ok',
      spendPct,
      message: `${spendPct}% of the budget is spent.`,
    },
  };
}

/** Worst alert across budgets: over > warning > ok. */
export function worstAlert(alerts: FundingAlertDto[]): FundingAlertDto {
  const over = alerts.find((a) => a.level === 'over');
  if (over) return over;
  const warning = alerts.find((a) => a.level === 'warning');
  if (warning) return warning;
  return alerts[0] ?? { level: 'ok', spendPct: null, message: 'No budgets yet.' };
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatMoney(value: number): string {
  return value.toLocaleString('en', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
