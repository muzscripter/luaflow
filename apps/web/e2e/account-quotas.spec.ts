import { expect, test, type Page } from '@playwright/test';

const orgId = '00000000-0000-4000-8000-000000000001';
const createdAt = '2026-10-01T00:00:00.000Z';

async function fixture(page: Page, used: number, limit: number) {
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/v1', '');
    const allowance = { planName: 'Test plan', used, limit, canAdd: used < limit };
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
        name: 'Test plan',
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
