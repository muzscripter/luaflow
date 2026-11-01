import { expect, test } from '@playwright/test';

/**
 * Signup must require ToS + Data Use acceptance without inventing homepage copy.
 * Policies may 404 if the API is down locally; the checkbox and DRAFT pages still render.
 */
test.describe('signup policy acceptance', () => {
  test('signup shows Terms and Data Use acceptance', async ({ page }) => {
    await page.goto('/signup', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    const accept = page.getByRole('checkbox', { name: /Terms of Service/i });
    await expect(accept).toBeVisible();
    await expect(page.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
      'href',
      '/terms',
    );
    await expect(page.getByRole('link', { name: 'Data Use Policy' })).toHaveAttribute(
      'href',
      '/data-use',
    );
  });

  test('terms and data-use pages show the final text without a DRAFT notice', async ({ page }) => {
    await page.goto('/terms', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Terms of service' }).first()).toBeVisible();
    await expect(page.getByText(/DRAFT for lawyer review/i)).toHaveCount(0);
    await page.goto('/data-use', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Data Use Policy' }).first()).toBeVisible();
    await expect(page.getByText(/DRAFT for lawyer review/i)).toHaveCount(0);
  });
});
