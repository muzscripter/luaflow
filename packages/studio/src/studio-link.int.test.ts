import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError, type OrgRoleDto } from '@luaflow/contracts';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { OrgsService, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { StudioLinkService } from './studio-link.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);
const orgs = new OrgsService(db, audit, { send: () => Promise.resolve() });
const request = { ipAddress: '198.51.100.7', userAgent: 'vitest', requestId: 'studio' };
let now = new Date('2026-10-26T12:00:00Z');
const service = new StudioLinkService(db, audit, orgs, {
  webBaseUrl: 'https://app.example.com/',
  clock: () => now,
});

afterAll(async () => {
  await db.$disconnect();
});

async function workspace() {
  const user = await db.user.create({
    data: { id: uuidv7(), email: `s-${randomUUID()}@example.com`, displayName: 'Owner' },
  });
  const created = await orgs.createOrg(
    user,
    { name: 'Studio Co', slug: `s-${randomUUID().slice(0, 12)}` },
    request,
  );
  const ctx = await orgs.getMembershipContext(created.org.id, user.id);
  const projectId = uuidv7();
  await withTenant(db, ctx.org.id, (tx) =>
    tx.project.create({
      data: { id: projectId, orgId: ctx.org.id, name: 'Tycoon', createdById: user.id },
    }),
  );
  return { ctx, projectId };
}

async function member(orgId: string, role: OrgRoleDto): Promise<MembershipContext> {
  const user = await db.user.create({
    data: { id: uuidv7(), email: `m-${randomUUID()}@example.com`, displayName: role },
  });
  await db.membership.create({ data: { id: uuidv7(), orgId, userId: user.id, role } });
  return orgs.getMembershipContext(orgId, user.id);
}

const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'resolved',
    (error: unknown) => (error instanceof AppError ? error.code : String(error)),
  );

async function pairAndApprove(ctx: MembershipContext, projectId: string) {
  const started = await service.startPairing({ placeName: 'Tycoon Place', placeId: 123 }, request);
  await service.approvePairing(ctx, { userCode: started.userCode, projectId }, request);
  const claim = await service.claimPairing(started.deviceCode);
  if (claim.status !== 'approved') {
    throw new Error(`expected approval, got ${claim.status}`);
  }
  return claim;
}

describe('studio link', () => {
  it('pairs with a code approved on the website and hands out the token once', async () => {
    const { ctx, projectId } = await workspace();
    const started = await service.startPairing({ placeName: 'Tycoon Place' }, request);
    expect(started.userCode).toMatch(/^[B-Z]{4}-[B-Z]{4}$/);
    expect(started.verifyUrl).toBe(`https://app.example.com/app/studio?code=${started.userCode}`);
    expect(await service.claimPairing(started.deviceCode)).toEqual({ status: 'pending' });

    const info = await service.getPairing(ctx, started.userCode);
    expect(info.placeName).toBe('Tycoon Place');

    await service.approvePairing(ctx, { userCode: started.userCode, projectId }, request);
    const claim = await service.claimPairing(started.deviceCode);
    expect(claim.status).toBe('approved');
    if (claim.status !== 'approved') return;
    expect(claim.token).toMatch(/^lfs_/);
    expect(claim.link).toMatchObject({
      project: { id: projectId, name: 'Tycoon' },
      role: 'OWNER',
      canAudit: true,
      canAsk: true,
    });
    // Second poll gets nothing, and the code cannot be approved again.
    expect(await service.claimPairing(started.deviceCode)).toEqual({ status: 'expired' });
    expect(
      await code(service.approvePairing(ctx, { userCode: started.userCode, projectId }, request)),
    ).toBe('not_found');

    const principal = await service.authenticate(claim.token);
    expect(principal.project.id).toBe(projectId);
    // Only the hash is stored.
    const row = await db.studioToken.findUniqueOrThrow({ where: { id: principal.tokenId } });
    expect(Buffer.from(row.tokenHash).toString('utf8')).not.toContain(claim.token);
  });

  it('expires codes, supports denial, and checks roles and projects', async () => {
    const { ctx, projectId } = await workspace();
    const viewer = await member(ctx.org.id, 'VIEWER');
    const started = await service.startPairing({}, request);
    expect(
      await code(
        service.approvePairing(viewer, { userCode: started.userCode, projectId }, request),
      ),
    ).toBe('forbidden');
    const other = await workspace();
    expect(
      await code(
        service.approvePairing(
          ctx,
          { userCode: started.userCode, projectId: other.projectId },
          request,
        ),
      ),
    ).toBe('not_found');

    await service.denyPairing(ctx, started.userCode, request);
    expect(await service.claimPairing(started.deviceCode)).toEqual({ status: 'denied' });

    const late = await service.startPairing({}, request);
    now = new Date(now.getTime() + 11 * 60_000);
    expect(await service.claimPairing(late.deviceCode)).toEqual({ status: 'expired' });
    expect(
      await code(service.approvePairing(ctx, { userCode: late.userCode, projectId }, request)),
    ).toBe('not_found');
    expect(await service.claimPairing('x'.repeat(43))).toEqual({ status: 'expired' });
  });

  it('offers recent sign-ins from the same public address, never private ones', async () => {
    const { ctx } = await workspace();
    const here = { ...request, ipAddress: `2001:db8::${randomUUID().slice(0, 4)}` };
    const started = await service.startPairing({ placeName: 'Obby' }, here);
    await service.startPairing({ placeName: 'Elsewhere' }, request);
    const nearby = await service.nearbyPairings(ctx, here);
    expect(nearby.map((p) => p.userCode)).toEqual([started.userCode]);
    expect(nearby[0]?.placeName).toBe('Obby');

    // Viewers cannot connect Studio, so they are not asked.
    const viewer = await member(ctx.org.id, 'VIEWER');
    expect(await service.nearbyPairings(viewer, here)).toEqual([]);

    // Behind a misconfigured proxy everyone shares a private address: never match it.
    const lan = { ...request, ipAddress: '10.0.0.5' };
    await service.startPairing({ placeName: 'LAN' }, lan);
    expect(await service.nearbyPairings(ctx, lan)).toEqual([]);

    // Older than ten minutes, or denied: gone.
    await service.denyPairing(ctx, started.userCode, here);
    expect(await service.nearbyPairings(ctx, here)).toEqual([]);
    const late = await service.startPairing({ placeName: 'Late' }, here);
    now = new Date(now.getTime() + 11 * 60_000);
    expect((await service.nearbyPairings(ctx, here)).map((p) => p.userCode)).not.toContain(
      late.userCode,
    );
  });

  it('follows the open place to another experience unless auto-switch is off', async () => {
    const { ctx, projectId } = await workspace();
    const otherId = uuidv7();
    await withTenant(db, ctx.org.id, (tx) =>
      tx.project.create({
        data: { id: otherId, orgId: ctx.org.id, name: 'Obby', createdById: ctx.membership.userId },
      }),
    );
    const claim = await pairAndApprove(ctx, projectId);
    const principal = await service.authenticate(claim.token);
    expect(await service.getPreferences(ctx)).toEqual({ autoSwitch: true });
    expect(await service.followPlace(principal, { id: otherId, name: 'Obby' }, request)).toBe(true);
    expect((await service.authenticate(claim.token)).project.id).toBe(otherId);

    await service.setPreferences(ctx, { autoSwitch: false });
    const moved = await service.authenticate(claim.token);
    expect(await service.followPlace(moved, { id: projectId, name: 'Tycoon' }, request)).toBe(
      false,
    );
    expect((await service.authenticate(claim.token)).project.id).toBe(otherId);
  });

  it('follows the member: role changes apply, removal and revocation sign the plugin out', async () => {
    const { ctx, projectId } = await workspace();
    const dev = await member(ctx.org.id, 'DEVELOPER');
    const claim = await pairAndApprove(dev, projectId);
    expect(claim.link).toMatchObject({ role: 'DEVELOPER', canAudit: true, canAsk: true });

    await db.membership.update({
      where: { orgId_userId: { orgId: ctx.org.id, userId: dev.membership.userId } },
      data: { role: 'VIEWER' },
    });
    const demoted = await service.authenticate(claim.token);
    expect(service.link(demoted)).toMatchObject({ role: 'VIEWER', canAudit: false, canAsk: false });

    await db.membership.delete({
      where: { orgId_userId: { orgId: ctx.org.id, userId: dev.membership.userId } },
    });
    expect(await code(service.authenticate(claim.token))).toBe('unauthenticated');

    const own = await pairAndApprove(ctx, projectId);
    const listed = await service.listTokens(ctx);
    expect(listed.map((t) => t.label)).toContain('Tycoon Place');
    const ownId = (await service.authenticate(own.token)).tokenId;
    expect(listed.find((t) => t.id === ownId)?.isMine).toBe(true);
    await service.signOut(await service.authenticate(own.token), request);
    expect(await code(service.authenticate(own.token))).toBe('unauthenticated');
    expect(await code(service.authenticate('lfs_nope'))).toBe('unauthenticated');
    expect(await code(service.authenticate(undefined))).toBe('unauthenticated');
  });

  it("only admins can revoke someone else's Studio, and tokens stay inside their workspace", async () => {
    const { ctx, projectId } = await workspace();
    const devA = await member(ctx.org.id, 'DEVELOPER');
    const devB = await member(ctx.org.id, 'DEVELOPER');
    const claim = await pairAndApprove(devA, projectId);
    const { tokenId } = await service.authenticate(claim.token);
    expect(await code(service.revokeToken(devB, tokenId, request))).toBe('forbidden');

    const other = await workspace();
    expect(await code(service.revokeToken(other.ctx, tokenId, request))).toBe('not_found');
    expect((await service.listTokens(other.ctx)).length).toBe(0);

    await service.revokeToken(ctx, tokenId, request);
    expect(await code(service.authenticate(claim.token))).toBe('unauthenticated');
    const entries = await db.auditLog.findMany({
      where: { orgId: ctx.org.id, action: { startsWith: 'studio.' } },
    });
    expect(entries.map((e) => e.action).sort()).toEqual([
      'studio.pairing_approved',
      'studio.token_revoked',
    ]);
  });
});
