import { ONBOARDING_TOUR_VERSION } from '@luaflow/contracts';
import { request, type APIRequestContext, type FullConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** What the spec needs to fill in dynamic route segments. */
export interface Seed {
  org: string;
  userId: string;
  projectId: string;
  releaseId: string | null;
  eventId: string | null;
  docId: string | null;
}

export const STATE_DIR = path.resolve('test-results');
export const STATE_FILE = path.join(STATE_DIR, 'route-smoke-state.json');
export const SEED_FILE = path.join(STATE_DIR, 'route-smoke-seed.json');

const PASSWORD = 'correct horse battery staple';

async function post<T>(
  api: APIRequestContext,
  origin: string,
  csrf: string | null,
  url: string,
  data: unknown,
): Promise<T | null> {
  const res = await api.post(url, {
    data,
    headers: { origin, ...(csrf ? { 'x-csrf-token': csrf } : {}) },
  });
  if (!res.ok()) {
    console.warn(`seed ${url} -> ${res.status()}`);
    return null;
  }
  return (await res.json()) as T;
}

/** Signs up a fresh user against the API (mock Roblox adapter) and seeds one studio + game. */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error('baseURL is required');
  const origin = new URL(baseURL).origin;
  const api = await request.newContext({ baseURL });
  const id = randomUUID().slice(0, 12);

  // Sign-up accepts the current Terms and Data Use Policy and the 13+ check, as the form does.
  const policies = await api.get('/v1/auth/policies/current');
  if (!policies.ok()) throw new Error(`policies -> ${policies.status()}`);
  const { documents } = (await policies.json()) as {
    documents: { kind: 'TERMS' | 'DATA_USE'; version: string }[];
  };
  const version = (kind: 'TERMS' | 'DATA_USE') => {
    const found = documents.find((d) => d.kind === kind)?.version;
    if (!found) throw new Error(`no current ${kind} policy`);
    return found;
  };
  const signup = await post<{ user: { id: string }; csrfToken: string }>(
    api,
    origin,
    null,
    '/v1/auth/signup',
    {
      email: `route-smoke-${id}@example.com`,
      password: PASSWORD,
      displayName: 'Route Smoke',
      termsVersion: version('TERMS'),
      dataUseVersion: version('DATA_USE'),
      ageConfirmed: true,
    },
  );
  if (!signup) throw new Error('signup failed (is the API up and invite_only off?)');
  const csrf = signup.csrfToken;

  const slug = `smoke-${id}`;
  const org = await post<{ org: { id: string; slug: string } }>(api, origin, csrf, '/v1/orgs', {
    name: 'Smoke Studio',
    slug,
  });
  if (!org) throw new Error('create studio failed');
  const base = `/v1/orgs/${org.org.id}`;

  const project = await post<{ project: { id: string } }>(api, origin, csrf, `${base}/projects`, {
    name: 'Smoke Game',
    robloxUniverseId: String(Math.floor(Math.random() * 1e9) + 1),
  });
  if (!project) throw new Error('create game failed');
  const projectId = project.project.id;

  // The rest are best effort: a route whose record is missing is checked as "not found".
  const release = await post<{ release: { id: string } }>(api, origin, csrf, `${base}/releases`, {
    name: 'Smoke update',
    projectId,
  });
  const start = Date.now() + 2 * 86_400_000;
  const event = await post<{ event: { id: string } }>(api, origin, csrf, `${base}/liveops/events`, {
    name: 'Smoke event',
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + 86_400_000).toISOString(),
    projectId,
  });
  const doc = await post<{ doc: { id: string } }>(api, origin, csrf, `${base}/docs`, {
    kind: 'NOTES',
    title: 'Smoke notes',
    body: 'Notes for the route smoke.',
    projectId,
  });

  const seed: Seed = {
    org: slug,
    userId: signup.user.id,
    projectId,
    releaseId: release?.release.id ?? null,
    eventId: event?.event.id ?? null,
    docId: doc?.doc.id ?? null,
  };
  await mkdir(STATE_DIR, { recursive: true });
  await writeFile(SEED_FILE, JSON.stringify(seed));
  await api.storageState({ path: STATE_FILE });
  await api.dispose();
  // A new account opens the onboarding tour on every page; mark it seen so the checks see the
  // dashboard underneath (the key matches components/app/onboarding-tour.tsx).
  const state = JSON.parse(await readFile(STATE_FILE, 'utf8')) as {
    cookies: unknown[];
    origins: { origin: string; localStorage: { name: string; value: string }[] }[];
  };
  state.origins = [
    ...state.origins.filter((o) => o.origin !== origin),
    { origin, localStorage: [{ name: `shiplua.tour.v${ONBOARDING_TOUR_VERSION}`, value: '1' }] },
  ];
  await writeFile(STATE_FILE, JSON.stringify(state));
}
