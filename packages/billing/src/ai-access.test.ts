import { describe, expect, it } from 'vitest';
import { aiBenefitRows, aiTermsFor, cliAccess } from './ai-access.js';
import { planById } from './catalog.js';
import { buildPublicCatalog } from './public-catalog.js';

describe('aiTermsFor', () => {
  it('keeps each plan’s monthly credits and gives Free a setup credit and CLI chat', () => {
    expect(aiTermsFor('FREE')).toEqual({
      monthlyCredits: planById('FREE').monthlyCredits,
      cliChat: true,
      setupCredits: 50,
      hardSpendCap: 500,
      cliMessages: 30,
      hostedTiers: ['lite'],
    });
    expect(aiTermsFor('CREATOR')).toMatchObject({ cliChat: true, setupCredits: 0 });
  });

  it('caps hosted chat messages on every plan, higher on bigger plans', () => {
    const limits = (['FREE', 'CREATOR', 'STUDIO', 'STUDIO_PRO'] as const).map(
      (plan) => aiTermsFor(plan).cliMessages,
    );
    expect(limits).toEqual([30, 300, 1_000, 3_000]);
    expect(aiTermsFor('FREE', { FREE: { cliMessages: 5 } }).cliMessages).toBe(5);
  });

  it('takes overrides per plan', () => {
    expect(
      aiTermsFor('FREE', { FREE: { setupCredits: 0, hardSpendCap: null, monthlyCredits: 0 } }),
    ).toMatchObject({ setupCredits: 0, hardSpendCap: null, monthlyCredits: 0 });
  });
});

describe('cliAccess', () => {
  it('allows hosted chat on every plan by default', () => {
    for (const plan of ['FREE', 'CREATOR', 'STUDIO', 'STUDIO_PRO'] as const) {
      expect(cliAccess({ plan, betaTester: false, staff: false }).allowed).toBe(true);
    }
  });

  it('follows config, and points to own keys when hosted chat is off', () => {
    const off = { FREE: { cliChat: false } };
    expect(cliAccess({ plan: 'FREE', betaTester: true, staff: false }, off).allowed).toBe(true);
    expect(cliAccess({ plan: 'FREE', betaTester: false, staff: true }, off).allowed).toBe(true);
    expect(cliAccess({ plan: 'FREE', betaTester: false, staff: false }, off)).toEqual({
      allowed: false,
      reason: expect.stringContaining('Your own AI key works on every plan'),
    });
  });
});

describe('aiBenefitRows', () => {
  it('builds the pricing rows from the plan terms', () => {
    const rows = aiBenefitRows({ CREATOR: { hardSpendCap: 1234 } });
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r.values]));
    expect(byKey.cli_chat).toMatchObject({ FREE: 'Included', CREATOR: 'Included' });
    expect(byKey.hosted_models).toEqual({
      FREE: 'shipLua Lite',
      CREATOR: 'shipLua Lite and Plus',
      STUDIO: 'shipLua Lite, Plus and Max',
      STUDIO_PRO: 'shipLua Lite, Plus and Max',
    });
    expect(byKey.cli_messages).toMatchObject({ FREE: '30 a month', CREATOR: '300 a month' });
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
