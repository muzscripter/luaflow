import { describe, expect, it } from 'vitest';
import { aiBenefitRows, aiTermsFor, cliAccess, cliMessageLimit } from './ai-access.js';
import { planById } from './catalog.js';
import { buildPublicCatalog } from './public-catalog.js';

describe('aiTermsFor', () => {
  it('gives Individual (Free) no shipLua-hosted AI: no tiers, credits, setup credit or hosted chat', () => {
    expect(aiTermsFor('FREE')).toEqual({
      monthlyCredits: 0,
      cliChat: false,
      setupCredits: 0,
      hardSpendCap: 500,
      cliMessages: 0,
      hostedTiers: [],
    });
    expect(planById('FREE').monthlyCredits).toBe(0);
    expect(aiTermsFor('CREATOR')).toMatchObject({ cliChat: true, setupCredits: 0 });
  });

  it('caps hosted chat messages on every paid plan, higher on bigger plans', () => {
    const limits = (['FREE', 'CREATOR', 'STUDIO', 'STUDIO_PRO'] as const).map(
      (plan) => aiTermsFor(plan).cliMessages,
    );
    expect(limits).toEqual([0, 300, 1_000, 3_000]);
    expect(aiTermsFor('FREE', { FREE: { cliMessages: 5 } }).cliMessages).toBe(5);
  });

  it('gives beta-tester studios at least the Pro allowance', () => {
    expect(cliMessageLimit('FREE', true)).toBe(300);
    expect(cliMessageLimit('FREE', false)).toBe(0);
    expect(cliMessageLimit('STUDIO', true)).toBe(1_000);
  });

  it('takes overrides per plan', () => {
    expect(
      aiTermsFor('FREE', { FREE: { setupCredits: 0, hardSpendCap: null, monthlyCredits: 0 } }),
    ).toMatchObject({ setupCredits: 0, hardSpendCap: null, monthlyCredits: 0 });
  });
});

describe('cliAccess', () => {
  it('allows hosted chat on Pro and up, and for beta testers and staff on Free', () => {
    for (const plan of ['CREATOR', 'STUDIO', 'STUDIO_PRO'] as const) {
      expect(cliAccess({ plan, betaTester: false, staff: false }).allowed).toBe(true);
    }
    expect(cliAccess({ plan: 'FREE', betaTester: false, staff: false }).allowed).toBe(false);
    expect(cliAccess({ plan: 'FREE', betaTester: true, staff: false }).allowed).toBe(true);
    expect(cliAccess({ plan: 'FREE', betaTester: false, staff: true }).allowed).toBe(true);
  });

  it('follows config, and points to an upgrade when the CLI is off', () => {
    const off = { FREE: { cliChat: false } };
    expect(cliAccess({ plan: 'FREE', betaTester: true, staff: false }, off).allowed).toBe(true);
    expect(cliAccess({ plan: 'FREE', betaTester: false, staff: true }, off).allowed).toBe(true);
    expect(cliAccess({ plan: 'FREE', betaTester: false, staff: false }, off)).toEqual({
      allowed: false,
      reason: expect.stringContaining('come with Pro and up and with beta access'),
    });
  });
});

describe('aiBenefitRows', () => {
  it('builds the pricing rows from the plan terms', () => {
    const rows = aiBenefitRows({ CREATOR: { hardSpendCap: 1234 } });
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r.values]));
    expect(byKey.cli_chat).toMatchObject({ FREE: 'Beta testers only', CREATOR: 'Included' });
    expect(byKey.hosted_models).toEqual({
      FREE: 'Your own key only',
      CREATOR: 'shipLua Lite and Plus',
      STUDIO: 'shipLua Lite, Plus and Max',
      STUDIO_PRO: 'shipLua Lite, Plus and Max',
    });
    expect(byKey.cli_messages).toMatchObject({ FREE: 'Own key only', CREATOR: '300 a month' });
    expect(byKey.setup_credit).toMatchObject({ FREE: '—', CREATOR: '—' });
    expect(byKey.spend_cap?.FREE).toBe('—');
    expect(byKey.hosted_ai?.FREE).toBe('—');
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

  it('keeps the CLI off on Individual even with an own key, without beta or staff', () => {
    expect(cliAccess({ plan: 'FREE', staff: false, betaTester: false }).allowed).toBe(false);
    expect(cliAccess({ plan: 'CREATOR', staff: false, betaTester: false }).allowed).toBe(true);
  });
});
