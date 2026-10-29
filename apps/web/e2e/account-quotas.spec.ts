import { readFile } from 'node:fs/promises';
import { buildPublicCatalog } from '@luaflow/billing/public-catalog';
import type { BillingOverviewDto, UsageSummaryDto } from '@luaflow/contracts';
import { expect, test, type Page } from '@playwright/test';

const orgId = '00000000-0000-4000-8000-000000000001';
const createdAt = '2026-10-01T00:00:00.000Z';

async function fixture(page: Page, used: number, limit: number, planName = 'Test plan') {
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/v1', '');
    const allowance = { planName, used, limit, canAdd: used < limit };
    let body: unknown;
    if (path === '/auth/me') {
      body = {
        user: {
          id: orgId,
          email: 'quota@example.test',
          displayName: 'Quota owner',
          username: null,
          emailVerified: true,
          createdAt,
          jobRole: 'developer',
          startWith: 'games',
          productNews: false,
          onboarded: true,
        },
        csrfToken: 'test-csrf',
        emailDelivery: false,
        mfaRequired: false,
      };
    } else if (path === '/orgs') {
      body = {
        items: [
          {
            org: {
              id: orgId,
              name: 'Quota studio',
              slug: 'quota-studio',
              description: null,
              robloxGroupId: null,
              iconUpdatedAt: null,
              createdAt,
            },
            role: 'OWNER',
          },
        ],
      };
    } else if (path.endsWith('/allowance')) {
      body = allowance;
    } else if (path === `/orgs/${orgId}/projects`) {
      body = {
        items: Array.from({ length: used }, (_, i) => ({
          id: `00000000-0000-4000-8000-${String(i + 10).padStart(12, '0')}`,
          name: `Quota game ${i + 1}`,
          status: 'ACTIVE',
          robloxUniverseId: null,
          createdAt,
          updatedAt: createdAt,
          notes: null,
          lastAudit: null,
          openFindings: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
        })),
      };
    } else if (path.endsWith('/plan-policy')) {
      body = {
        id: 'FREE',
        name: planName,
        model: 'test-model',
        modelName: 'shipLua Quick',
        messagesPerMonth: 30,
        funnelGroupsPerGame: 1,
        experimentsPerGame: 1,
        winnerAnalysis: false,
        historyDays: 14,
        brain: true,
        monitoring: true,
      };
    } else if (
      path.endsWith('/projects/live') ||
      path.includes('experience-candidates') ||
      path === '/inbox' ||
      path.includes('announcements')
    ) {
      body = { items: [], unread: 0, isDemo: false };
    } else {
      await route.fulfill({
        status: 503,
        json: {
          error: { code: 'provider_unavailable', message: 'Not needed by this quota fixture.' },
        },
      });
      return;
    }
    await route.fulfill({ json: body });
  });
}

test('Studios uses the server count and locks the next card at capacity', async ({
  page,
}, info) => {
  await fixture(page, 3, 3);
  await page.goto('/app/studios');
  await expect(page.getByText('3 of 3 studios', { exact: false })).toBeVisible();
  const locked = page.locator('main').getByRole('link', { name: 'Upgrade to add more' });
  await expect(locked).toHaveAttribute('href', '/pricing');
  await expect(locked.locator('svg')).toBeVisible();
  await page.screenshot({ path: info.outputPath('studios-at-limit.png'), fullPage: true });
});

test('Studios keeps creation available below the server limit', async ({ page }) => {
  await fixture(page, 2, 3);
  await page.goto('/app/studios');
  await expect(page.getByText('2 of 3 studios', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Create a studio' })).toHaveAttribute(
    'href',
    '/app/new',
  );
  await expect(page.getByRole('link', { name: 'Upgrade to add more' })).toHaveCount(0);
});

test('Games shows quota and a locked next slot linking to pricing', async ({ page }, info) => {
  await fixture(page, 3, 3);
  await page.goto('/app/quota-studio/experiences');
  await expect(page.getByText('3 of 3 games', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Upgrade to add more' }).first()).toHaveAttribute(
    'href',
    '/pricing',
  );
  await expect(
    page.locator('main').getByText('Quota game 1', { exact: true }).first(),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath('games-at-limit.png'), fullPage: true });
});

for (const spent of [160, 200]) {
  test(`Credit usage shows the ${spent === 160 ? 80 : 100}% warning, chart, log and CSV`, async ({
    page,
  }, info) => {
    await fixture(page, 1, 3, 'Configured Free');
    const catalog = buildPublicCatalog();
    catalog.plans[0] = { ...catalog.plans[0]!, name: 'Configured Free' };
    const overview: BillingOverviewDto = {
      ...catalog,
      plan: 'FREE',
      effectivePlan: 'FREE',
      status: 'NONE',
      periodStart: createdAt,
      periodEnd: '2026-11-01T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      trialEndsAt: null,
      trialAvailable: false,
      pastDueSince: null,
      graceEndsAt: null,
      frozen: false,
      balances: { monthly: 200 - spent, promo: 0, purchased: 0, held: 0, total: 200 - spent },
      spentThisPeriod: spent,
      monthlySpendLimit: null,
      payments: { enabled: false, mode: null, portal: false },
      canManage: false,
      metering: true,
      nextPayment: null,
      comp: null,
      gifts: { enabled: false, months: [1, 3, 12] },
      staffAccess: false,
      freeAudit: { remaining: 2, granted: 2 },
      demo: false,
    };
    const usage: UsageSummaryDto = {
      events: [
        {
          id: orgId,
          purpose: 'conversation',
          label: 'Assistant reply',
          model: 'shipLua Quick',
          inputTokens: 1000,
          outputTokens: 500,
          credits: spent,
          createdAt,
        },
      ],
      byPurpose: [{ purpose: 'conversation', label: 'Assistant reply', credits: spent, jobs: 1 }],
      byDay: [{ day: '2026-10-01', credits: spent }],
    };
    await page.route(`**/v1/orgs/${orgId}/billing**`, async (route) => {
      const path = new URL(route.request().url()).pathname;
      await route.fulfill({
        json: path.endsWith('/usage') ? usage : path.endsWith('/ledger') ? { items: [] } : overview,
      });
    });
    await page.goto('/app/quota-studio/billing?tab=usage');
    const warning = spent === 160 ? '80% of included AI credits used.' : 'AI credits are at 100%.';
    await expect(page.locator('main').getByText(warning, { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Upgrade for more AI credits' })).toHaveAttribute(
      'href',
      '/pricing',
    );
    await expect(page.getByRole('img', { name: 'AI credits used per day' })).toBeVisible();
    await expect(
      page.getByRole('table', { name: 'Most recent AI jobs' }).getByText('Assistant reply'),
    ).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('shiplua-credit-usage.csv');
    const file = info.outputPath('credit-usage.csv');
    await download.saveAs(file);
    const csv = await readFile(file, 'utf8');
    expect(csv).toContain('"Assistant reply","shipLua Quick","1000","500","' + spent + '"');
    await page.screenshot({ path: info.outputPath('credit-usage.png'), fullPage: true });
    await page
      .getByRole('navigation', { name: 'Billing sections' })
      .getByRole('link', { name: 'Plan and billing', exact: true })
      .click();
    await expect(
      page.locator('main').getByText('Configured Free', { exact: true }).first(),
    ).toBeVisible();
  });
}
