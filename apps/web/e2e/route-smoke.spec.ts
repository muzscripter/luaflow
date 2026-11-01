import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED_FILE, type Seed } from './route-smoke.setup';
import { pageProbe, type Probe } from './route-smoke.probe';

/**
 * Every page under app/app/** at 1440 and 390 wide, signed in against the mock Roblox adapter.
 * The route list comes from the filesystem, so a new page.tsx is covered on its first run; a new
 * dynamic segment name fails here until PARAMS says what to put in it.
 * Per page: no error screen, no horizontal scroll, no unexpected console errors, no two
 * interactive elements on top of each other, no text spilling out of its box. A screenshot of
 * each goes to test-results/route-smoke/.
 */
const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_DIR = path.join(WEB_DIR, 'app', 'app');
const SHOTS = path.join(WEB_DIR, 'test-results', 'route-smoke');

async function pageFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await pageFiles(full)));
    else if (entry.name === 'page.tsx') out.push(path.relative(APP_DIR, path.dirname(full)));
  }
  return out;
}

/** Segment names that no seeded record backs; the page must show its "not found" state. */
const MISSING = randomUUID();

/** Value for each dynamic segment; null means "no record was seeded" and is allowed to 404. */
function params(seed: Seed, lesson: string): Record<string, string | null> {
  return {
    org: seed.org,
    projectId: seed.projectId,
    userId: seed.userId,
    releaseId: seed.releaseId,
    eventId: seed.eventId,
    docId: seed.docId,
    slug: lesson,
    universeId: '1818',
    type: 'User',
    creatorId: '1',
    // Need analytics data, a saved funnel or an audit upload to exist; checked as "not found".
    runId: MISSING,
    configId: MISSING,
    experimentId: MISSING,
    segmentId: MISSING,
    analysisId: MISSING,
  };
}

interface Route {
  file: string;
  url: string;
  /** True when a segment has no seeded record, so a 404 page is the expected result. */
  mayBeMissing: boolean;
}

async function routes(seed: Seed): Promise<Route[]> {
  const lessons = (await readdir(path.join(WEB_DIR, 'content', 'learn'))).filter((f) =>
    f.endsWith('.mdx'),
  );
  const values = params(seed, lessons[0]?.replace(/\.mdx$/, '') ?? 'ab-testing');
  const list: Route[] = [];
  for (const rel of (await pageFiles(APP_DIR)).sort()) {
    let mayBeMissing = false;
    const segments = rel
      .split(path.sep)
      .filter((s) => s && !/^\(.*\)$/.test(s))
      .map((s) => {
        const m = /^\[(.+)\]$/.exec(s);
        if (!m?.[1]) return s;
        if (!(m[1] in values)) {
          throw new Error(
            `Route ${rel} has a new [${m[1]}] segment: add it to params() in e2e/route-smoke.spec.ts`,
          );
        }
        const value = values[m[1]] ?? null;
        if (value === null || value === MISSING) mayBeMissing = true;
        return value ?? MISSING;
      });
    list.push({ file: rel, url: `/app/${segments.join('/')}`.replace(/\/$/, ''), mayBeMissing });
  }
  return list;
}

/** Console noise that is not a page bug. Keep this short and say why for each entry. */
const KNOWN_NOISE: RegExp[] = [
  // Missing records answer 404 on purpose; the browser logs the failed fetch itself.
  /Failed to load resource: the server responded with a status of (404|403)/,
];

const ERROR_TEXT = [
  'Application error',
  'Internal Server Error',
  'Couldn’t load this. Try again',
  'Something went wrong',
];

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('load');
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready).catch(() => undefined);
  await page.waitForTimeout(300);
}

// globalSetup has already written the seed when this file is loaded.
const seed = JSON.parse(await readFile(SEED_FILE, 'utf8')) as Seed;
const all = await routes(seed);
await mkdir(SHOTS, { recursive: true });

test('route list is not empty', () => {
  expect(all.length).toBeGreaterThan(50);
});

for (const route of all) {
  test(`/app/${route.file.split(path.sep).join('/')}`, async ({ page }, testInfo) => {
    const url = route.url;
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

    const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
    await settle(page);

    const status = response?.status() ?? 0;
    expect(status, `${url} status`).toBeLessThan(500);
    if (!route.mayBeMissing) expect(status, `${url} status`).toBeLessThan(400);
    expect(new URL(page.url()).pathname, 'bounced to sign-in').not.toMatch(/^\/login/);

    const body = (await page.locator('body').innerText()).slice(0, 20_000);
    for (const text of ERROR_TEXT) expect(body, `error screen "${text}"`).not.toContain(text);

    const probe: Probe = await page.evaluate(pageProbe);
    const problems: string[] = [];
    if (probe.overflowX > 1) {
      problems.push(
        `horizontal scroll: page is ${probe.overflowX}px wider than the window. Widest: ${probe.wide.join(' | ')}`,
      );
    }
    for (const o of probe.overlaps) problems.push(`overlap: ${o}`);
    for (const t of probe.textOverflow) problems.push(`text spills out: ${t}`);
    const errors = consoleErrors.filter((e) => !KNOWN_NOISE.some((re) => re.test(e)));
    for (const e of errors) problems.push(`console: ${e.slice(0, 300)}`);

    const name = `${route.file.split(path.sep).join('_').replace(/[[\]]/g, '') || 'home'}-${testInfo.project.name}`;
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });

    expect(problems, problems.join('\n')).toEqual([]);
  });
}
