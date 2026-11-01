import { describe, expect, it } from 'vitest';
import { aiBenefitRows, aiTermsFor, cliAccess, hostedAiAccess } from './ai-access.js';
import { planById } from './catalog.js';
import { buildPublicCatalog } from './public-catalog.js';

describe('aiTermsFor', () => {
  it('gives Individual no hosted AI, credits or setup credit, and Pro and up hosted AI and the CLI', () => {
    expect(aiTermsFor('FREE')).toEqual({
      hostedAi: false,
      monthlyCredits: 0,
      cliChat: false,
      setupCredits: 0,
      hardSpendCap: 500,
    });
    expect(planById('FREE').monthlyCredits).toBe(0);
    for (const plan of ['CREATOR', 'STUDIO', 'STUDIO_PRO'] as const) {
      expect(aiTermsFor(plan)).toMatchObject({ hostedAi: true, cliChat: true, setupCredits: 0 });
      expect(aiTermsFor(plan).monthlyCredits).toBeGreaterThan(0);
    }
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

describe('hostedAiAccess', () => {
  it('refuses Individual with an upgrade-or-own-key message, and lets beta testers and staff in', () => {
    const refused = hostedAiAccess({ plan: 'FREE', betaTester: false, staff: false });
    expect(refused.allowed).toBe(false);
    expect(refused.reason).toContain('Individual doesn’t include shipLua-hosted AI');
    expect(refused.reason).toContain('Upgrade to Pro');
    expect(refused.reason).toContain('your own AI');
    expect(refused.reason).not.toMatch(/FREE|CREATOR/);
    expect(hostedAiAccess({ plan: 'FREE', betaTester: true, staff: false }).allowed).toBe(true);
    expect(hostedAiAccess({ plan: 'FREE', betaTester: false, staff: true }).allowed).toBe(true);
    for (const plan of ['CREATOR', 'STUDIO', 'STUDIO_PRO'] as const) {
      expect(hostedAiAccess({ plan, betaTester: false, staff: false }).allowed).toBe(true);
    }
  });

  it('follows AI_PLAN_TERMS', () => {
    const on = { FREE: { hostedAi: true } };
    expect(hostedAiAccess({ plan: 'FREE', betaTester: false, staff: false }, on).allowed).toBe(
      true,
    );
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
    expect(byKey.hosted_ai?.FREE).toBe('—');
    expect(byKey.spend_cap?.FREE).toBe('—');
    expect(byKey.hosted_models).toEqual({
      FREE: '—',
      CREATOR: 'Haiku + Sonnet',
      STUDIO: 'All models',
      STUDIO_PRO: 'All models',
    });
    expect(byKey.setup_credit).toMatchObject({ FREE: '—', CREATOR: '—' });
    const freeOn = Object.fromEntries(
      aiBenefitRows({ FREE: { hostedAi: true, monthlyCredits: 200, setupCredits: 50 } }).map(
        (r) => [r.key, r.values.FREE],
      ),
    );
    expect(freeOn).toMatchObject({
      hosted_models: 'Haiku',
      hosted_ai: '200 credits a month',
      setup_credit: '50 credits',
    });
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
