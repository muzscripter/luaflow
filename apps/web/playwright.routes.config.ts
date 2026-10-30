import { defineConfig } from '@playwright/test';

/**
 * Route smoke: every dashboard page at desktop and phone width (e2e/route-smoke.spec.ts).
 * Expects a running web (PLAYWRIGHT_BASE_URL) that proxies /v1 to a running API with the mock
 * Roblox adapter; globalSetup signs up and seeds a studio and a game.
 * Screenshots: test-results/route-smoke/ (uploaded as a CI artifact).
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: 'route-smoke.spec.ts',
  globalSetup: './e2e/route-smoke.setup.ts',
  fullyParallel: true,
  workers: process.env.CI ? 3 : 3,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-routes' }]],
  outputDir: 'test-results/route-smoke-traces',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3000',
    colorScheme: 'light',
    storageState: 'test-results/route-smoke-state.json',
    // Only for machines whose preinstalled Chromium is not the build this Playwright expects.
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {},
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'mobile',
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
});
