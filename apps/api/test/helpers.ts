import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { loadConfig } from '@luaflow/config';
import { createPrismaClient } from '@luaflow/db';
import { createLogger } from '@luaflow/observability';
import { MemoryMailer, type MailKind } from '@luaflow/mailer';
import { MemoryTransport } from '@luaflow/jobs';
import { LocalDevKms } from '@luaflow/security';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { createApp } from '../src/app.factory.js';
import type { AppDependencies } from '../src/app.module.js';

export const WEB_ORIGIN = 'http://localhost:3000';

/** The one-time token from the most recent email of a kind (links carry it in the fragment). */
export function lastMailToken(t: TestApp, kind: MailKind, to?: string): string {
  const message = t.mailer.sent.findLast(
    (m) => m.kind === kind && (to === undefined || m.to === to),
  );
  const match = message?.text.match(/#token=([A-Za-z0-9_%-]+)/);
  if (!match?.[1]) {
    throw new Error(`No ${kind} email${to ? ` to ${to}` : ''} was sent`);
  }
  return decodeURIComponent(match[1]);
}

export interface TestApp {
  app: NestFastifyApplication;
  http: FastifyInstance;
  logs: string[];
  mailer: MemoryMailer;
  /** Jobs the API enqueued (not executed in e2e tests). */
  jobs: MemoryTransport;
  db: ReturnType<typeof createPrismaClient>;
  close: () => Promise<void>;
}

export const FREE_WITH_AI_TERMS =
  '{"FREE":{"monthlyCredits":200,"setupCredits":50,"hostedTiers":["lite"]}}';

export async function startTestApp(
  env: Record<string, string> = {},
  deps: Partial<AppDependencies> = {},
): Promise<TestApp> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required for e2e tests');
  }
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    WEB_ORIGINS: WEB_ORIGIN,
    SESSION_COOKIE_SECURE: 'true',
    LOGIN_RATE_LIMIT_PER_MINUTE: '1000',
    GLOBAL_RATE_LIMIT_PER_MINUTE: '10000',
    // Suites sign in many accounts at once; login-gate.e2e.test.ts covers the busy path.
    PASSWORD_HASH_QUEUE: '1000',
    LOG_LEVEL: 'info',
    SHOWCASE_SOURCE: 'off',
    // Suites create many studios and games; plan-limits.e2e.test.ts turns the real limits on.
    PLAN_LIMITS_OVERRIDE:
      '{"FREE":{"games":null,"studios":null},"CREATOR":{"games":null,"studios":null}}',
    // Suites run AI on new (Free) studios. Individual has no shipLua AI by default, so give Free
    // the old allowance here; free-no-ai.e2e.test.ts checks the real default.
    AI_PLAN_TERMS: FREE_WITH_AI_TERMS,
    // Same for funnel and A/B test counts; plan-limits.e2e.test.ts uses the real ones.
    PLAN_FEATURE_LIMITS:
      '{"FREE":{"funnels":{"max":1000,"per":"studio"},"experiments":{"max":1000,"per":"studio"}},"CREATOR":{"funnels":{"max":1000,"per":"game"},"experiments":{"max":1000,"per":"game"}}}',
    ...env,
  });
  const logs: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      logs.push(chunk.toString('utf8'));
      callback();
    },
  });
  const logger = createLogger({ name: 'api-test', level: 'info', destination });
  const db = createPrismaClient({ databaseUrl });
  // Most API suites exercise open registration; invite enforcement has dedicated coverage.
  await db.featureFlag.upsert({
    where: { key: 'invite_only' },
    create: { key: 'invite_only', enabled: false },
    update: { enabled: false },
  });
  const mailer = new MemoryMailer();
  const kms = new LocalDevKms(randomBytes(32).toString('base64'), 'test');
  const jobs = new MemoryTransport();
  const app = await createApp({ config, db, logger, mailer, kms, jobs, ...deps });
  const http = app.getHttpAdapter().getInstance();
  return {
    app,
    http,
    logs,
    mailer,
    jobs,
    db,
    close: async () => {
      await app.close();
      await db.$disconnect();
    },
  };
}

export interface Client {
  cookie: string;
  csrfToken: string;
  userId: string;
  email: string;
}

export const PASSWORD = 'correct horse battery staple';

export function uniqueEmail(): string {
  return `e2e-${randomUUID()}@example.com`;
}

export function sessionCookieFrom(response: LightMyRequestResponse): string {
  const cookie = response.cookies.find((c) => c.name === '__Host-lf_session');
  if (!cookie) {
    throw new Error(`no session cookie in response (status ${response.statusCode})`);
  }
  return `${cookie.name}=${cookie.value}`;
}

export async function signup(t: TestApp, email = uniqueEmail()): Promise<Client> {
  const policies = await t.http.inject({ method: 'GET', url: '/v1/auth/policies/current' });
  const docs = policies.json<{
    documents: { kind: string; version: string }[];
  }>().documents;
  const termsVersion = docs.find((d) => d.kind === 'TERMS')?.version;
  const dataUseVersion = docs.find((d) => d.kind === 'DATA_USE')?.version;
  if (!termsVersion || !dataUseVersion) {
    throw new Error('signup helper: current policies missing');
  }
  const response = await t.http.inject({
    method: 'POST',
    url: '/v1/auth/signup',
    headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
    payload: {
      email,
      password: PASSWORD,
      displayName: 'E2E User',
      termsVersion,
      dataUseVersion,
      ageConfirmed: true,
    },
  });
  if (response.statusCode !== 201) {
    throw new Error(`signup failed: ${response.statusCode} ${response.body}`);
  }
  const body = response.json<{ user: { id: string }; csrfToken: string }>();
  return {
    cookie: sessionCookieFrom(response),
    csrfToken: body.csrfToken,
    userId: body.user.id,
    email,
  };
}

/** Authenticated request with Origin and CSRF header, like the web app sends. */
export function call(
  t: TestApp,
  client: Client | null,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  payload?: unknown,
) {
  return t.http.inject({
    method,
    url,
    headers: {
      origin: WEB_ORIGIN,
      ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(client ? { cookie: client.cookie, 'x-csrf-token': client.csrfToken } : {}),
    },
    ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
  });
}

export async function createOrg(t: TestApp, client: Client): Promise<string> {
  const response = await call(t, client, 'POST', '/v1/orgs', {
    name: 'E2E Studio',
    slug: `e2e-${randomUUID().slice(0, 12)}`,
  });
  if (response.statusCode !== 201) {
    throw new Error(`create org failed: ${response.statusCode} ${response.body}`);
  }
  return response.json<{ org: { id: string } }>().org.id;
}

/** Marks a test user's email as verified, as the link in the verification email would. */
export async function markEmailVerified(t: TestApp, client: Client): Promise<void> {
  await t.db.user.update({ where: { email: client.email }, data: { emailVerifiedAt: new Date() } });
}

/** Pairs a Studio plugin for this member and game, as the device-code flow does; returns its token. */
export async function pairStudio(
  t: TestApp,
  member: Client,
  orgId: string,
  projectId: string,
): Promise<string> {
  const started = await t.http.inject({
    method: 'POST',
    url: '/v1/studio/pairings',
    headers: { 'content-type': 'application/json' },
    payload: { placeName: 'E2E Place' },
  });
  const { deviceCode, userCode } = started.json<{ deviceCode: string; userCode: string }>();
  const approved = await call(t, member, 'POST', `/v1/orgs/${orgId}/studio/pairings/approve`, {
    userCode,
    projectId,
  });
  if (approved.statusCode !== 204) {
    throw new Error(`studio approve failed: ${approved.statusCode} ${approved.body}`);
  }
  const claim = await t.http.inject({
    method: 'POST',
    url: '/v1/studio/pairings/claim',
    headers: { 'content-type': 'application/json' },
    payload: { deviceCode },
  });
  return claim.json<{ token: string }>().token;
}

/** Runs a code check from the Studio plugin with the scripts of the open place. */
export function studioCheck(
  t: TestApp,
  token: string,
  scripts: { path: string; className: string; source: string }[],
  query = '',
) {
  return t.http.inject({
    method: 'POST',
    url: `/v1/studio/audits${query ? `?${query}` : ''}`,
    headers: {
      'user-agent': 'RobloxStudio/WinInet',
      authorization: `Bearer ${token}`,
      'content-type': 'application/octet-stream',
    },
    payload: Buffer.from(JSON.stringify({ placeName: 'E2E Place', scripts, instances: [] })),
  });
}
