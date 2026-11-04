import { describe, expect, it } from 'vitest';
import { DEFAULT_FREE_AUDIT_CREDITS, PLANS, TOP_UP_PACKS } from './catalog.js';
import { notIncluded } from './plan-cards.js';
import { HOLD_CREDITS } from './pricing.js';
import { buildPublicCatalog } from './public-catalog.js';

describe('buildPublicCatalog', () => {
  it('mirrors plan and pack definitions with purchasable off by default', () => {
    const catalog = buildPublicCatalog();
    expect(catalog.plans.map((plan) => plan.id)).toEqual(PLANS.map((plan) => plan.id));
    expect(catalog.plans.every((plan) => plan.purchasable === false)).toBe(true);
    expect(catalog.packs.map((pack) => pack.id)).toEqual(TOP_UP_PACKS.map((pack) => pack.id));
    expect(catalog.packs.every((pack) => pack.purchasable === false)).toBe(true);
    expect(catalog.holdEstimates).toEqual(HOLD_CREDITS);
    expect(catalog.freeAuditAllowance).toBe(DEFAULT_FREE_AUDIT_CREDITS);
    expect(catalog.demoEnabled).toBe(false);
    expect(catalog.earlyAccess).toBe(true);
  });

  it('marks only priced Stripe products as purchasable', () => {
    const catalog = buildPublicCatalog({
      purchasable: { CREATOR: true, credits_1000: true },
      demoEnabled: true,
      freeAuditAllowance: 5,
    });
    expect(catalog.plans.find((plan) => plan.id === 'CREATOR')?.purchasable).toBe(true);
    expect(catalog.plans.find((plan) => plan.id === 'STUDIO')?.purchasable).toBe(false);
    expect(catalog.plans.find((plan) => plan.id === 'FREE')?.purchasable).toBe(false);
    expect(catalog.packs.find((pack) => pack.id === 'credits_1000')?.purchasable).toBe(true);
    expect(catalog.packs.find((pack) => pack.id === 'credits_3000')?.purchasable).toBe(false);
    expect(catalog.demoEnabled).toBe(true);
    expect(catalog.freeAuditAllowance).toBe(5);
    expect(catalog.plans.find((plan) => plan.id === 'FREE')?.limits.freeAuditCredits).toBe(5);
    // Individual has no shipLua AI, so free audits are not offered and the row is left out.
    const rowKeys = catalog.comparison?.flatMap((section) => section.rows.map((row) => row.key));
    expect(rowKeys).not.toContain('free_reviews');
    const withAi = buildPublicCatalog({
      freeAuditAllowance: 5,
      aiTerms: { FREE: { hostedTiers: ['lite'] } },
    });
    const reviews = withAi.comparison
      ?.flatMap((section) => section.rows)
      .find((row) => row.key === 'free_reviews');
    expect(reviews?.values.FREE).toBe('5');
  });

  it('lists what each plan lacks against higher plans, from the plan config', () => {
    const missing = Object.fromEntries(
      buildPublicCatalog().plans.map((plan) => [plan.id, plan.notIncluded]),
    );
    expect(missing).toEqual({
      FREE: [
        'Advanced Market filters',
        'Full Market intelligence',
        'Scheduled agents',
        'shiplua chat on shipLua credits',
        'Priority support',
      ],
      CREATOR: ['Full Market intelligence', 'Scheduled agents', 'Priority support'],
      STUDIO: ['Priority support'],
      STUDIO_PRO: [],
    });
    // A row never claims a plan lacks something it actually has.
    for (const plan of PLANS) {
      if (plan.limits.marketFinderAdvanced) {
        expect(notIncluded(plan.id)).not.toContain('Advanced Market filters');
      }
      if (plan.limits.marketIntelFull) {
        expect(notIncluded(plan.id)).not.toContain('Full Market intelligence');
      }
    }
  });

  it('words key limits the same way on every plan, from the limits', () => {
    const rows = Object.fromEntries(
      buildPublicCatalog().plans.map((plan) => [plan.id, plan.keyLimits]),
    );
    expect(rows).toEqual({
      FREE: ['1 game, 1 studio', 'AI with your own key', 'Top 3 Market opportunities'],
      CREATOR: [
        '5 games across up to 3 studios',
        '1,000 AI credits a month',
        'Top 25 Market opportunities',
      ],
      STUDIO: [
        'Unlimited games and studios',
        '3,000 AI credits a month',
        'Every Market opportunity',
      ],
      STUDIO_PRO: [
        'Unlimited games and studios',
        '8,000 AI credits a month',
        'Every Market opportunity',
      ],
    });
    // Highlights never repeat a key limit.
    for (const plan of PLANS) {
      expect(
        plan.highlights.some((line) =>
          /AI credits|market opportunit|games? across|unlimited games/i.test(line),
        ),
      ).toBe(false);
    }
  });

  it('follows AI_PLAN_TERMS for the credits and CLI rows', () => {
    const catalog = buildPublicCatalog({
      aiTerms: { FREE: { cliChat: false, monthlyCredits: 250 } },
    });
    const free = catalog.plans.find((plan) => plan.id === 'FREE');
    expect(free?.keyLimits).toContain('250 AI credits a month');
    expect(free?.notIncluded).toContain('shiplua chat on shipLua credits');
    const rows = catalog.comparison?.flatMap((section) => section.rows) ?? [];
    expect(rows.find((row) => row.key === 'credits')?.values.FREE).toBe('250');
    expect(rows.find((row) => row.key === 'cli_chat')?.values.FREE).toBe('Beta testers only');
  });

  it('builds a compare table with every plan on every row, from the plan config', () => {
    const sections = buildPublicCatalog().comparison ?? [];
    expect(sections.map((section) => section.title)).toEqual([
      'Audit and secure',
      'Usage',
      'Market',
      'AI and agents',
      'Support',
    ]);
    const rows = Object.fromEntries(
      sections.flatMap((section) => section.rows).map((row) => [row.key, row.values]),
    );
    for (const values of Object.values(rows)) {
      expect(Object.keys(values)).toEqual(PLANS.map((plan) => plan.id));
    }
    expect(rows.scope).toEqual({
      FREE: '1 game, 1 studio',
      CREATOR: '5 games across up to 3 studios',
      STUDIO: 'Unlimited games and studios',
      STUDIO_PRO: 'Unlimited games and studios',
    });
    expect(rows.market_filters).toEqual({
      FREE: false,
      CREATOR: true,
      STUDIO: true,
      STUDIO_PRO: true,
    });
    expect(rows.market_intel).toEqual({
      FREE: false,
      CREATOR: false,
      STUDIO: true,
      STUDIO_PRO: true,
    });
    expect(rows.scheduled_agents).toEqual({
      FREE: false,
      CREATOR: false,
      STUDIO: true,
      STUDIO_PRO: true,
    });
    expect(rows.priority_support).toEqual({
      FREE: false,
      CREATOR: false,
      STUDIO: false,
      STUDIO_PRO: true,
    });
    expect(rows.cli_chat).toEqual({
      FREE: 'Beta testers only',
      CREATOR: true,
      STUDIO: true,
      STUDIO_PRO: true,
    });
    expect(rows.ai_audits).toEqual({
      FREE: false,
      CREATOR: true,
      STUDIO: true,
      STUDIO_PRO: true,
    });
    expect(rows.security_checks?.FREE).toBe(true);
    expect(rows.credits?.FREE).toBe(false);
    // No plan grants a setup credit by default, so its all-dash row is left out.
    expect(rows.setup_credit).toBeUndefined();
    // Each paid plan's highlights are only what it adds, never "Everything in …".
    for (const plan of PLANS) {
      expect(plan.highlights.some((line) => /^Everything in/.test(line))).toBe(false);
    }
  });
});
