import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

const ARTIFACT_ROOT =
  process.env.PLAYBOOK_SCREENSHOT_DIR ??
  path.join(process.cwd(), 'test-results', 'playbook-rework');

const API = process.env.PLAYWRIGHT_API_URL ?? 'http://127.0.0.1:4000/v1';
/** Must match WEB_ORIGINS and the dev API default (localhost:4000). */
const ORIGIN = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3000';

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('domcontentloaded');
  await page.evaluate(() => document.fonts.ready).catch(() => undefined);
  await page.waitForTimeout(600);
}

async function seedSession(request: APIRequestContext): Promise<{
  email: string;
  password: string;
  orgSlug: string;
  projectId: string;
}> {
  const email = `playbook-${randomUUID()}@example.com`;
  const password = 'PlaybookTest1!Playbook';
  // Sign-up accepts the current Terms and Data Use Policy and the 13+ check, as the form does.
  const policies = await request.get(`${API}/auth/policies/current`);
  expect(policies.ok(), await policies.text()).toBeTruthy();
  const { documents } = (await policies.json()) as {
    documents: { kind: 'TERMS' | 'DATA_USE'; version: string }[];
  };
  const version = (kind: 'TERMS' | 'DATA_USE') =>
    documents.find((d) => d.kind === kind)?.version ?? '';
  const signup = await request.post(`${API}/auth/signup`, {
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
    data: {
      email,
      password,
      displayName: 'Playbook QA',
      termsVersion: version('TERMS'),
      dataUseVersion: version('DATA_USE'),
      ageConfirmed: true,
    },
  });
  expect(signup.ok(), await signup.text()).toBeTruthy();
  const auth = (await signup.json()) as { csrfToken: string };
  const rawCookie = signup.headers()['set-cookie'];
  const setCookie = Array.isArray(rawCookie) ? rawCookie.join('; ') : (rawCookie ?? '');
  const session =
    /__Host-lf_session=([^;]+)/.exec(setCookie)?.[1] ?? /lf_session=([^;]+)/.exec(setCookie)?.[1];
  expect(session).toBeTruthy();
  const cookieName = setCookie.includes('__Host-lf_session=') ? '__Host-lf_session' : 'lf_session';
  const cookie = `${cookieName}=${session}`;

  const orgSlug = `pb-${randomUUID().slice(0, 8)}`;
  const org = await request.post(`${API}/orgs`, {
    headers: {
      Origin: ORIGIN,
      'Content-Type': 'application/json',
      Cookie: cookie,
      'x-csrf-token': auth.csrfToken,
    },
    data: { name: 'Playbook Studio', slug: orgSlug },
  });
  expect(org.ok(), await org.text()).toBeTruthy();
  const orgId = ((await org.json()) as { org: { id: string } }).org.id;

  const project = await request.post(`${API}/orgs/${orgId}/projects`, {
    headers: {
      Origin: ORIGIN,
      'Content-Type': 'application/json',
      Cookie: cookie,
      'x-csrf-token': auth.csrfToken,
    },
    data: { name: 'Harbor Tycoon' },
  });
  expect(project.ok(), await project.text()).toBeTruthy();
  const projectId = ((await project.json()) as { project: { id: string } }).project.id;

  return { email, password, orgSlug, projectId };
}

test.describe('playbook checklist rework', () => {
  test.beforeAll(async () => {
    await mkdir(ARTIFACT_ROOT, { recursive: true });
  });

  test('capture playbook surfaces', async ({ page, request, baseURL }, testInfo) => {
    test.skip(
      !process.env.PLAYWRIGHT_APP_STACK,
      'Set PLAYWRIGHT_APP_STACK=1 with API + DB running',
    );
    test.setTimeout(120_000);

    const { email, password, orgSlug, projectId } = await seedSession(request);

    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.getByLabel(/^Email$/i).fill(email);
    await page.getByLabel(/^Password$/i).fill(password);
    await page.getByRole('button', { name: /log in/i }).click();
    await page.waitForURL(/\/app\//, { timeout: 60_000 });

    await page.goto(`/app/${orgSlug}/experiences/${projectId}/checklist`, {
      waitUntil: 'domcontentloaded',
    });
    await settle(page);
    await expect(page.getByRole('heading', { name: /^Checklist$/ })).toBeVisible({
      timeout: 30_000,
    });

    const shots = [
      { name: '01-playbook-overview', fullPage: true },
      { name: '02-playbook-setup-expanded', fullPage: false },
    ] as const;

    for (const shot of shots) {
      if (shot.name === '02-playbook-setup-expanded') {
        await page.getByText('Setup · About your game').click();
        await settle(page);
      }
      const file = path.join(ARTIFACT_ROOT, `${shot.name}-desktop.png`);
      await page.screenshot({ path: file, fullPage: shot.fullPage });
      await testInfo.attach(shot.name, { path: file, contentType: 'image/png' });
    }

    await writeFile(
      path.join(ARTIFACT_ROOT, 'context.json'),
      JSON.stringify(
        {
          orgSlug,
          projectId,
          playbookUrl: `${baseURL}/app/${orgSlug}/experiences/${projectId}/playbook`,
        },
        null,
        2,
      ),
    );
  });
});
