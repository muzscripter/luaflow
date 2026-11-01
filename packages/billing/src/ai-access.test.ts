import { describe, expect, it } from 'vitest';
import { aiBenefitRows, aiTermsFor, cliAccess } from './ai-access.js';
import { planById } from './catalog.js';
import { buildPublicCatalog } from './public-catalog.js';

describe('aiTermsFor', () => {
  it('keeps each plan’s monthly credits, gives Free a setup credit, and the CLI from Pro up', () => {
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
  it('allows the CLI on Pro and up, and for beta testers and staff on Individual', () => {
    for (const plan of ['CREATOR', 'STUDIO', 'STUDIO_PRO'] as const) {
      expect(cliAccess({ plan, betaTester: false, staff: false }).allowed).toBe(true);
    }
    expect(cliAccess({ plan: 'FREE', betaTester: true, staff: false }).allowed).toBe(true);
    expect(cliAccess({ plan: 'FREE', betaTester: false, staff: true }).allowed).toBe(true);
  });

  it('refuses Individual with an upgrade message in display names', () => {
    const refused = cliAccess({ plan: 'FREE', betaTester: false, staff: false });
    expect(refused.allowed).toBe(false);
    expect(refused.reason).toContain('beta testers and the Pro plan and up');
    expect(refused.reason).toContain('on Individual');
    expect(refused.reason).toContain('Upgrade');
    expect(refused.reason).not.toMatch(/FREE|CREATOR/);
  });

  it('follows AI_PLAN_TERMS, and names the lowest plan that has the CLI', () => {
    const terms = { FREE: { cliChat: true } };
    expect(cliAccess({ plan: 'FREE', betaTester: false, staff: false }, terms).allowed).toBe(true);
    const proOff = { CREATOR: { cliChat: false } };
    expect(
      cliAccess({ plan: 'CREATOR', betaTester: false, staff: false }, proOff).reason,
    ).toContain('the Pro Plus plan and up');
  });
});

describe('aiBenefitRows', () => {
  it('builds the pricing rows from the plan terms', () => {
    const rows = aiBenefitRows({ CREATOR: { hardSpendCap: 1234 } });
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r.values]));
    expect(byKey.cli_chat).toEqual({
      FREE: 'Beta testers',
      CREATOR: 'Included',
      STUDIO: 'Included',
      STUDIO_PRO: 'Included',
    });
    expect(byKey.hosted_models).toEqual({
      FREE: 'Haiku',
      CREATOR: 'Haiku + Sonnet',
      STUDIO: 'All models',
      STUDIO_PRO: 'All models',
    });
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
    'lists own keys as included on %s',
    (plan) => {
      expect(aiBenefitRows().find((row) => row.key === 'own_ai')?.values[plan]).toBe('Included');
    },
  );
});
