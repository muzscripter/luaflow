import { expect, test } from '@playwright/test';

/**
 * An owner without two-step, on a server that enforces it: a module page must show the page's own
 * "Turn on two-factor authentication" prompt, not the module gate's spinner forever.
 * The API is faked here: everything but sign-in state and the studio list answers `mfa_required`.
 */
test('owner without two-step sees the MFA prompt on a module page', async ({ page }) => {
  const now = new Date().toISOString();
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/v1/auth/me') {
      return route.fulfill(
        json({
          user: {
            id: '0190a000-0000-7000-8000-000000000001',
            email: 'owner@example.com',
            displayName: 'Owner',
            username: null,
            emailVerified: true,
            createdAt: now,
            jobRole: null,
            startWith: null,
            productNews: false,
            onboarded: true,
          },
          csrfToken: 'x',
          mfaEnabled: false,
          privilegedMfaRequired: true,
          privilegedMfaEnforced: true,
        }),
      );
    }
    if (path === '/v1/orgs') {
      return route.fulfill(
        json({
          items: [
            {
              role: 'OWNER',
              org: {
                id: '0190a000-0000-7000-8000-000000000002',
                slug: 'mfa-studio',
                name: 'MFA Studio',
                description: null,
                robloxGroupId: null,
                iconUpdatedAt: null,
                createdAt: now,
              },
            },
          ],
        }),
      );
    }
    return route.fulfill(
      json({ error: { code: 'mfa_required', message: 'Two-step sign-in is required.' } }, 403),
    );
  });

  await page.goto('/app/mfa-studio/liveops', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Turn on two-factor authentication')).toBeVisible();
});
