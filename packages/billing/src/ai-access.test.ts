import { describe, expect, it } from 'vitest';
import { aiBenefitRows, aiTermsFor, cliAccess } from './ai-access.js';
import { planById } from './catalog.js';
import { buildPublicCatalog } from './public-catalog.js';

describe('aiTermsFor', () => {
  it('keeps each plan’s monthly credits and gives Free a setup credit but no CLI', () => {
    expect(aiTermsFor('FREE')).toEqual({
      monthlyCredits: planById('FREE').monthlyCredits,
      cliChat: false,
      setupCredits: 50,
      hardSpendCap: 500,
    });
    expect(aiTermsFor('CREATOR')).toMatchObject({ cliChat: true, setupCredits: 0 });
  });

  it('takes overrides per plan', () => {
    expect(
      aiTermsFor('FREE', { FREE: { setupCredits: 0, hardSpendCap: null, monthlyCredits: 0 } }),
    ).toMatchObject({ setupCredits: 0, hardSpendCap: null, monthlyCredits: 0 });
  });
});

describe('cliAccess', () => {
  it('allows beta testers, staff and Pro and up, and says why not otherwise', () => {
    expect(cliAccess({ plan: 'CREATOR', betaTester: false, staff: false }).allowed).toBe(true);
    expect(cliAccess({ plan: 'FREE', betaTester: true, staff: false }).allowed).toBe(true);
    expect(cliAccess({ plan: 'FREE', betaTester: false, staff: true }).allowed).toBe(true);
    const free = cliAccess({ plan: 'FREE', betaTester: false, staff: false });
    expect(free).toEqual({
      allowed: false,
      reason: expect.stringContaining('beta testers and the Pro plan'),
    });
  });

  it('follows config', () => {
    expect(
      cliAccess({ plan: 'FREE', betaTester: false, staff: false }, { FREE: { cliChat: true } })
        .allowed,
    ).toBe(true);
  });
});

describe('aiBenefitRows', () => {
  it('builds the pricing rows from the plan terms', () => {
    const rows = aiBenefitRows({ CREATOR: { hardSpendCap: 1234 } });
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r.values]));
    expect(byKey.cli_chat).toMatchObject({ FREE: '—', CREATOR: 'Included' });
    expect(byKey.setup_credit).toMatchObject({ FREE: '50 credits', CREATOR: '—' });
    expect(byKey.spend_cap?.CREATOR).toBe('1,234 credits');
    expect(byKey.hosted_ai?.STUDIO).toBe('3,000 credits a month');
  });

  it('reaches the public catalog without changing prices', () => {
    const catalog = buildPublicCatalog({ aiTerms: { CREATOR: { monthlyCredits: 1500 } } });
    expect(catalog.aiBenefits.length).toBeGreaterThan(0);
    const pro = catalog.plans.find((p) => p.id === 'CREATOR');
    expect(pro).toMatchObject({ monthlyCredits: 1500, priceUsdMonthly: 15 });
  });
});

describe('bring your own key', () => {
  it.each(['FREE', 'CREATOR', 'STUDIO', 'STUDIO_PRO'] as const)(
    'allows own keys on %s without beta access',
    (plan) => {
      expect(cliAccess({ plan, staff: false, betaTester: false, ownKey: true })).toEqual({
        allowed: true,
        reason: null,
      });
      expect(aiBenefitRows().find((row) => row.key === 'own_ai')?.values[plan]).toBe('Included');
    },
  );
});
