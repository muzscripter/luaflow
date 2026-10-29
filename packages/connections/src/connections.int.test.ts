import { randomBytes, randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant, type User } from '@luaflow/db';
import { OrgsService, type MembershipContext } from '@luaflow/orgs';
import { EnvelopeEncryptor, LocalDevKms, uuidv7 } from '@luaflow/security';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConnectionsService, type DiscoveryScheduler } from './connections.service.js';
import { RobloxHttpAdapter } from './roblox-http.js';
import { FakeRoblox } from './testing/fake-roblox.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
const orgs = new OrgsService(db, audit, { send: () => Promise.resolve() });
const encryptor = new EnvelopeEncryptor(
  new LocalDevKms(randomBytes(32).toString('base64'), 'test'),
);
const request = { ipAddress: '198.51.100.7', userAgent: 'vitest', requestId: 'conn' };
const fake = new FakeRoblox();
let service: ConnectionsService;
let now = new Date();
const scheduled: string[] = [];
const scheduler: DiscoveryScheduler = {
  scheduleDiscovery: (_orgId, connectionId) => {
    scheduled.push(connectionId);
    return Promise.resolve();
  },
};

beforeAll(async () => {
  await fake.start();
  const roblox = new RobloxHttpAdapter({
    clientId: fake.clientId,
    clientSecret: fake.clientSecret,
    redirectUri: 'http://localhost:4000/v1/connections/roblox/oauth/callback',
    baseUrl: fake.baseUrl,
  });
  service = new ConnectionsService(db, audit, orgs, {
    roblox,
    encryptor,
    scheduler,
    clock: () => now,
  });
});
afterAll(async () => {
  await fake.stop();
  await db.$disconnect();
});

async function workspace(): Promise<{ user: User; ctx: MembershipContext; projectId: string }> {
  const user = await db.user.create({
    data: { id: uuidv7(), email: `c-${randomUUID()}@example.com`, displayName: 'Conn' },
  });
  const created = await orgs.createOrg(
    user,
    { name: 'Studio', slug: `c-${randomUUID().slice(0, 12)}` },
    request,
  );
  const ctx = await orgs.getMembershipContext(created.org.id, user.id);
  const projectId = uuidv7();
  await withTenant(db, ctx.org.id, (tx) =>
    tx.project.create({
      data: {
        id: projectId,
        orgId: ctx.org.id,
        name: 'Shop',
        robloxUniverseId: 42n,
        createdById: user.id,
      },
    }),
  );
  return { user, ctx, projectId };
}

async function connectOAuth(sessionId = randomUUID()) {
  const w = await workspace();
  const { authorizationUrl } = await service.startOAuth(
    w.ctx,
    sessionId,
    { projectId: w.projectId, returnTo: `/app/${w.ctx.org.slug}/integrations` },
    request,
  );
  const url = new URL(authorizationUrl);
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('scope')?.split(' ')).toEqual(
    expect.arrayContaining([
      'openid',
      'profile',
      'developer-product:read',
      'game-pass:read',
      'universe.analytics:read',
    ]),
  );
  expect(url.searchParams.get('prompt')).toBeNull();
  const approval = fake.approve(authorizationUrl);
  return { ...w, sessionId, approval };
}

async function expectAppError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy(
    (error: unknown) => error instanceof AppError && error.code === code,
  );
}

describe('Roblox OAuth connections', () => {
  it('links experiences picked on Roblox and adds the ones not in the studio yet', async () => {
    const w = await workspace();
    const sessionId = randomUUID();
    fake.grantedUniverseIds = ['42', '777'];
    try {
      // Started without choosing an experience: the pick on Roblox decides.
      const { authorizationUrl } = await service.startOAuth(
        w.ctx,
        sessionId,
        { returnTo: `/app/${w.ctx.org.slug}/integrations` },
        request,
      );
      await service.completeOAuth(w.user.id, sessionId, fake.approve(authorizationUrl), request);
    } finally {
      fake.grantedUniverseIds = ['42'];
    }
    const [connection] = await service.list(w.ctx);
    // 42 was already the studio's game; 777 was picked on Roblox and is added.
    expect(connection?.projectIds).toHaveLength(2);
    expect(connection?.projectIds).toContain(w.projectId);
    expect(
      connection?.scopes.filter((s) => s.universeId !== null).map((s) => s.universeId),
    ).toEqual(expect.arrayContaining(['42', '777']));
  });

  it('connects with PKCE, verifies the ID token, and stores tokens encrypted', async () => {
    const { user, ctx, sessionId, approval } = await connectOAuth();
    const result = await service.completeOAuth(user.id, sessionId, approval, request);
    expect(result.redirectTo).toMatch(
      new RegExp(`^/app/${ctx.org.slug}/integrations\\?connected=`),
    );
    const [connection] = await service.list(ctx);
    expect(connection).toMatchObject({
      method: 'ROBLOX_OAUTH',
      status: 'ACTIVE',
      isMock: false,
      robloxOwner: { userId: '1001', name: 'builderman_test' },
    });
    expect(connection?.scopes.map((s) => s.scope)).toContain('game-pass:read');
    expect(scheduled).toContain(connection?.id);
    const secrets = await withTenant(db, ctx.org.id, (tx) =>
      tx.encryptedSecret.findMany({ where: { connectionId: connection?.id } }),
    );
    expect(secrets.map((s) => s.kind).sort()).toEqual([
      'ROBLOX_ACCESS_TOKEN',
      'ROBLOX_REFRESH_TOKEN',
    ]);
    for (const secret of secrets) {
      expect(Buffer.from(secret.ciphertext).toString('utf8')).not.toMatch(/^(at|rt)_/);
    }
    expect(JSON.stringify(connection)).not.toMatch(/(at|rt)_[0-9a-f]{8}/);
  });

  it('rejects a reused, expired or cross-session state', async () => {
    const first = await connectOAuth();
    await service.completeOAuth(first.user.id, first.sessionId, first.approval, request);
    const reused = await service.completeOAuth(
      first.user.id,
      first.sessionId,
      first.approval,
      request,
    );
    expect(reused.redirectTo).toContain('connection_error=state_expired');

    const other = await connectOAuth();
    const crossSession = await service.completeOAuth(
      other.user.id,
      randomUUID(),
      other.approval,
      request,
    );
    expect(crossSession.redirectTo).toContain('connection_error=state_expired');

    const late = await connectOAuth();
    now = new Date(now.getTime() + 11 * 60_000);
    try {
      const expired = await service.completeOAuth(
        late.user.id,
        late.sessionId,
        late.approval,
        request,
      );
      expect(expired.redirectTo).toContain('connection_error=state_expired');
    } finally {
      now = new Date();
    }
    expect(await service.list(other.ctx)).toEqual([]);
  });

  it('rejects an ID token with the wrong audience or nonce', async () => {
    fake.idTokenAudience = 'someone-else';
    try {
      const a = await connectOAuth();
      const result = await service.completeOAuth(a.user.id, a.sessionId, a.approval, request);
      expect(result.redirectTo).toContain('connection_error=exchange_failed');
      expect(await service.list(a.ctx)).toEqual([]);
    } finally {
      fake.idTokenAudience = null;
    }
    fake.idTokenNonceOverride = 'not-the-nonce';
    try {
      const b = await connectOAuth();
      const result = await service.completeOAuth(b.user.id, b.sessionId, b.approval, request);
      expect(result.redirectTo).toContain('connection_error=exchange_failed');
    } finally {
      fake.idTokenNonceOverride = null;
    }
  });

  it('serializes refreshes so a concurrent refresh never burns the connection', async () => {
    const c = await connectOAuth();
    await service.completeOAuth(c.user.id, c.sessionId, c.approval, request);
    const [connection] = await service.list(c.ctx);
    const id = connection?.id ?? '';
    // Jump past the access token's lifetime so both callers need a refresh.
    now = new Date(Date.now() + 20 * 60_000);
    const before = fake.refreshCalls;
    try {
      const [one, two] = await Promise.all([
        service.getAccessCredential(c.ctx.org.id, id),
        service.getAccessCredential(c.ctx.org.id, id),
      ]);
      expect(fake.refreshCalls - before).toBe(1);
      const tokens = await Promise.all(
        [one, two].map((cred) => cred.use((v) => Promise.resolve(v))),
      );
      expect(tokens[0]).toEqual(tokens[1]);
      expect(JSON.stringify({ one })).toBe('{"one":"[redacted]"}');
      expect((await service.list(c.ctx))[0]?.status).toBe('ACTIVE');
    } finally {
      now = new Date();
    }
  });

  it('marks the connection expired when Roblox rejects the refresh token', async () => {
    const c = await connectOAuth();
    await service.completeOAuth(c.user.id, c.sessionId, c.approval, request);
    const id = (await service.list(c.ctx))[0]?.id ?? '';
    fake.forgetRefreshTokens();
    now = new Date(Date.now() + 20 * 60_000);
    try {
      await expectAppError(service.getAccessCredential(c.ctx.org.id, id), 'conflict');
    } finally {
      now = new Date();
    }
    expect((await service.list(c.ctx))[0]).toMatchObject({ status: 'EXPIRED' });
    const live = await withTenant(db, c.ctx.org.id, (tx) =>
      tx.encryptedSecret.count({ where: { connectionId: id, destroyedAt: null } }),
    );
    expect(live).toBe(0);
  });

  it('discovers capabilities per experience and flags missing scopes', async () => {
    const c = await connectOAuth();
    await service.completeOAuth(c.user.id, c.sessionId, c.approval, request);
    const id = (await service.list(c.ctx))[0]?.id ?? '';
    await service.discover(c.ctx.org.id, id);
    const capabilities = await service.capabilitiesForProject(c.ctx, c.projectId);
    const states = Object.fromEntries(capabilities.map((cap) => [cap.capability, cap.state]));
    expect(states).toEqual({
      UNIVERSE_READ: 'AVAILABLE',
      DEVELOPER_PRODUCT_READ: 'AVAILABLE',
      GAME_PASS_READ: 'AVAILABLE',
      ANALYTICS_READ: 'MISSING_SCOPE',
      INSTANCE_READ: 'UNSUPPORTED',
    });
    expect(capabilities.find((cap) => cap.capability === 'UNIVERSE_READ')?.detail).toBe(
      'Fake Shop',
    );
  });

  it('asks Roblox to show login, account picker and consent when reconnecting', async () => {
    const w = await workspace();
    const { authorizationUrl } = await service.startOAuth(
      w.ctx,
      randomUUID(),
      {
        projectId: w.projectId,
        returnTo: `/app/${w.ctx.org.slug}/integrations`,
        prompt: 'login consent select_account',
      },
      request,
    );
    const url = new URL(authorizationUrl);
    expect(url.searchParams.get('prompt')).toBe('login consent select_account');
    expect(url.searchParams.get('scope')).toContain('universe.analytics:read');
  });

  it('reads analytics once the scope is granted and the experience was selected', async () => {
    const previousScopes = fake.grantedScopes;
    const previousFormat = fake.universeIdFormat;
    fake.grantedScopes = `${previousScopes} universe-analytics:read`;
    fake.universeIdFormat = 'number';
    try {
      const c = await connectOAuth();
      await service.completeOAuth(c.user.id, c.sessionId, c.approval, request);
      const id = (await service.list(c.ctx))[0]?.id ?? '';
      await service.discover(c.ctx.org.id, id);
      const capabilities = await service.capabilitiesForProject(c.ctx, c.projectId);
      expect(capabilities.find((cap) => cap.capability === 'ANALYTICS_READ')?.state).toBe(
        'AVAILABLE',
      );
    } finally {
      fake.grantedScopes = previousScopes;
      fake.universeIdFormat = previousFormat;
    }
  });

  it('treats a star resource list as every experience', async () => {
    const previousScopes = fake.grantedScopes;
    const previousFormat = fake.universeIdFormat;
    fake.grantedScopes = `${previousScopes} universe.analytics:read`;
    fake.universeIdFormat = 'star';
    try {
      const c = await connectOAuth();
      await service.completeOAuth(c.user.id, c.sessionId, c.approval, request);
      const id = (await service.list(c.ctx))[0]?.id ?? '';
      await service.discover(c.ctx.org.id, id);
      const capabilities = await service.capabilitiesForProject(c.ctx, c.projectId);
      expect(capabilities.find((cap) => cap.capability === 'ANALYTICS_READ')?.state).toBe(
        'AVAILABLE',
      );
    } finally {
      fake.grantedScopes = previousScopes;
      fake.universeIdFormat = previousFormat;
    }
  });

  it('disconnects by revoking at Roblox and crypto-shredding secrets', async () => {
    const c = await connectOAuth();
    await service.completeOAuth(c.user.id, c.sessionId, c.approval, request);
    const id = (await service.list(c.ctx))[0]?.id ?? '';
    const revokedBefore = fake.revoked.length;
    await service.revoke(c.ctx, id, request);
    expect(fake.revoked.length).toBe(revokedBefore + 1);
    const secrets = await withTenant(db, c.ctx.org.id, (tx) =>
      tx.encryptedSecret.findMany({ where: { connectionId: id } }),
    );
    expect(secrets.length).toBeGreaterThan(0);
    for (const secret of secrets) {
      expect(secret.destroyedAt).not.toBeNull();
      expect(secret.ciphertext.length).toBe(0);
      expect(secret.encryptedDataKey.length).toBe(0);
    }
    expect((await service.list(c.ctx))[0]?.status).toBe('REVOKED');
    await expectAppError(service.getAccessCredential(c.ctx.org.id, id), 'conflict');
  });

  it('revokes and deletes a grant during account erasure, even after the person has left', async () => {
    const c = await connectOAuth();
    await service.completeOAuth(c.user.id, c.sessionId, c.approval, request);
    const id = (await service.list(c.ctx))[0]?.id ?? '';
    await db.membership.deleteMany({ where: { userId: c.user.id } });
    const before = fake.revoked.length;
    const result = await service.revokeGrantedBy({
      userId: c.user.id,
      // Null so this only matches grants this person created. The fake Roblox user id is shared
      // by every connection in this file, which is not how real Roblox accounts work.
      robloxUserId: null,
      soleOrgIds: [],
      actorUserId: c.user.id,
      request,
    });
    expect(result).toEqual({ revoked: 1, remoteFailed: 0 });
    expect(fake.revoked.length).toBe(before + 1);
    const left = await withTenant(db, c.ctx.org.id, (tx) =>
      tx.connection.findMany({ where: { id } }),
    );
    expect(left).toEqual([]);
  });
});

describe('API key connections', () => {
  it('stores a key encrypted after introspection and never returns it', async () => {
    const w = await workspace();
    const apiKey = `key_${randomBytes(24).toString('hex')}`;
    fake.apiKeys.set(apiKey, {
      enabled: true,
      expired: false,
      scopes: [{ name: 'universe.place.instance', operations: ['read'], universeIds: ['42'] }],
    });
    const dto = await service.addApiKey(
      w.ctx,
      { label: 'CI key', apiKey, projectId: w.projectId },
      request,
    );
    expect(JSON.stringify(dto)).not.toContain(apiKey);
    expect(dto.scopes).toEqual([{ scope: 'universe.place.instance:read', universeId: '42' }]);
    const stored = await withTenant(db, w.ctx.org.id, (tx) =>
      tx.encryptedSecret.findFirstOrThrow({ where: { connectionId: dto.id } }),
    );
    expect(Buffer.from(stored.ciphertext).toString('utf8')).not.toContain(apiKey);
    const logs = await db.auditLog.findMany({ where: { orgId: w.ctx.org.id } });
    expect(JSON.stringify(logs)).not.toContain(apiKey);

    await service.discover(w.ctx.org.id, dto.id);
    const states = Object.fromEntries(
      (await service.capabilitiesForProject(w.ctx, w.projectId)).map((c) => [
        c.capability,
        c.state,
      ]),
    );
    expect(states).toMatchObject({
      INSTANCE_READ: 'AVAILABLE',
      DEVELOPER_PRODUCT_READ: 'MISSING_SCOPE',
    });
  });

  it('rejects unknown and disabled keys', async () => {
    const w = await workspace();
    await expectAppError(
      service.addApiKey(w.ctx, { label: 'x', apiKey: 'k'.repeat(40) }, request),
      'validation_failed',
    );
    const disabled = `key_${randomBytes(24).toString('hex')}`;
    fake.apiKeys.set(disabled, { enabled: false, expired: false, scopes: [] });
    await expectAppError(
      service.addApiKey(w.ctx, { label: 'x', apiKey: disabled }, request),
      'validation_failed',
    );
  });
});

describe('tenant isolation and roles', () => {
  it('keeps connections inside their workspace', async () => {
    const a = await connectOAuth();
    await service.completeOAuth(a.user.id, a.sessionId, a.approval, request);
    const id = (await service.list(a.ctx))[0]?.id ?? '';
    const b = await workspace();
    expect(await service.list(b.ctx)).toEqual([]);
    await expectAppError(service.revoke(b.ctx, id, request), 'not_found');
    await expectAppError(service.linkProject(b.ctx, id, b.projectId, request), 'not_found');
    await expectAppError(service.getAccessCredential(b.ctx.org.id, id), 'not_found');
  });

  it('lets only owners and admins connect', async () => {
    const w = await workspace();
    const dev = await db.user.create({
      data: { id: uuidv7(), email: `d-${randomUUID()}@example.com`, displayName: 'Dev' },
    });
    await db.membership.create({
      data: { id: uuidv7(), orgId: w.ctx.org.id, userId: dev.id, role: 'DEVELOPER' },
    });
    const devCtx = await orgs.getMembershipContext(w.ctx.org.id, dev.id);
    await expectAppError(
      service.startOAuth(devCtx, randomUUID(), { returnTo: `/app/${w.ctx.org.slug}` }, request),
      'forbidden',
    );
    expect(await service.list(devCtx)).toEqual([]);
  });
});
