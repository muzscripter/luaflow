import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Public routes to capture for PR attachment.
 *
 * `/market` is the public Market overview (site nav "Market"); the in-app
 * Market lives at `/app/:org/market`.
 */
const ROUTES = [
  { slug: 'home', path: '/' },
  { slug: 'login', path: '/login' },
  { slug: 'pricing', path: '/pricing' },
  { slug: 'install', path: '/install' },
  { slug: 'cli', path: '/docs/cli' },
  { slug: 'market', path: '/market' },
] as const;

const ARTIFACT_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'test-results',
  'visual-smoke',
);

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('domcontentloaded');
  // Give client islands a beat without failing when the API is down.
  await page.waitForTimeout(500);
  await page.evaluate(() => document.fonts.ready).catch(() => undefined);
}

test.describe('visual smoke', () => {
  test.beforeAll(async () => {
    await mkdir(ARTIFACT_DIR, { recursive: true });
  });

  for (const route of ROUTES) {
    test(`${route.slug} (${route.path})`, async ({ page }, testInfo) => {
      const response = await page.goto(route.path, { waitUntil: 'domcontentloaded' });
      // Hash-only navigation still loads `/`; require a successful document.
      expect(response?.ok() ?? true).toBeTruthy();
      await settle(page);

      if (route.path.includes('#')) {
        const id = route.path.split('#')[1];
        if (id) {
          const section = page.locator(`#${id}`);
          await expect(section).toBeVisible({ timeout: 15_000 });
          await section.scrollIntoViewIfNeeded();
          await page.waitForTimeout(200);
        }
      }

      const file = path.join(ARTIFACT_DIR, `${route.slug}-${testInfo.project.name}.png`);
      await page.screenshot({ path: file, fullPage: true });
      await testInfo.attach(`${route.slug}-${testInfo.project.name}`, {
        path: file,
        contentType: 'image/png',
      });
    });
  }
});
