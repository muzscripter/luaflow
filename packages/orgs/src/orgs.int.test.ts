import { randomUUID } from 'node:crypto';
import { AuditLogService } from '@luaflow/audit-log';
import { AppError, type OrgRoleDto } from '@luaflow/contracts';
import { createPrismaClient, type User } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import type { InvitationNotice, InvitationNotifier } from './invitation-notifier.js';
import { OrgsService } from './orgs.service.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
const audit = new AuditLogService(db);

class CapturingNotifier implements InvitationNotifier {
  readonly sent: InvitationNotice[] = [];
  send(notice: InvitationNotice) {
    this.sent.push(notice);
    return Promise.resolve();
  }
}
const notifier = new CapturingNotifier();
const service = new OrgsService(db, audit, notifier);
const request = { ipAddress: '198.51.100.1', userAgent: 'vitest', requestId: 'r' };

afterAll(async () => {
  await db.$disconnect();
});

async function makeUser(): Promise<User> {
  return db.user.create({
    data: { id: uuidv7(), email: `u-${randomUUID()}@example.com`, displayName: 'User' },
  });
}

async function makeOrg(owner?: User) {
  const user = owner ?? (await makeUser());
  const result = await service.createOrg(
    user,
    { name: 'Studio', slug: `s-${randomUUID().slice(0, 12)}` },
    request,
  );
  return { owner: user, orgId: result.org.id };
}

async function addMember(orgId: string, role: OrgRoleDto) {
  const user = await makeUser();
  const membership = await db.membership.create({
    data: { id: uuidv7(), orgId, userId: user.id, role },
  });
  return { user, membership };
}

const ctxFor = (orgId: string, user: User) => service.getMembershipContext(orgId, user.id);

async function expectCode(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error, `expected AppError ${code}`).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe('organizations', () => {
  it('makes the creator OWNER and audit-logs creation', async () => {
    const { owner, orgId } = await makeOrg();
    const ctx = await ctxFor(orgId, owner);
    expect(ctx.membership.role).toBe('OWNER');
    expect(await db.auditLog.count({ where: { orgId, action: 'org.created' } })).toBe(1);
  });

  it('rejects duplicate slugs with conflict', async () => {
    const user = await makeUser();
    const slug = `dup-${randomUUID().slice(0, 8)}`;
    await service.createOrg(user, { name: 'A', slug }, request);
    await expectCode(service.createOrg(user, { name: 'B', slug }, request), 'conflict');
  });

  it('hides orgs from non-members (not_found, not forbidden)', async () => {
    const { orgId } = await makeOrg();
    const outsider = await makeUser();
    await expectCode(ctxFor(orgId, outsider), 'not_found');
    await expectCode(ctxFor(randomUUID(), outsider), 'not_found');
  });

  it('lists only my orgs', async () => {
    const user = await makeUser();
    const { orgId: mine } = await makeOrg(user);
    await makeOrg();
    const orgs = await service.listMyOrgs(user.id);
    expect(orgs.map((o) => o.org.id)).toEqual([mine]);
  });

  it('lets admins but not developers update the org, and logs the denial', async () => {
    const { orgId } = await makeOrg();
    const admin = await addMember(orgId, 'ADMIN');
    const dev = await addMember(orgId, 'DEVELOPER');
    const updated = await service.updateOrg(
      await ctxFor(orgId, admin.user),
      { name: 'Renamed' },
      request,
    );
    expect(updated.name).toBe('Renamed');
    await expectCode(
      service.updateOrg(await ctxFor(orgId, dev.user), { name: 'Nope' }, request),
      'forbidden',
    );
    const denial = await db.auditLog.findFirst({
      where: { orgId, action: 'authz.denied', actorUserId: dev.user.id },
    });
    expect(denial?.metadata).toMatchObject({
      attemptedAction: 'org.update',
      reason: 'role_insufficient',
    });
  });
});

describe('roles and membership', () => {
  it('protects the last owner from demotion, removal and leaving', async () => {
    const { owner, orgId } = await makeOrg();
    const ctx = await ctxFor(orgId, owner);
    const second = await addMember(orgId, 'OWNER');
    // Owner demotes the other owner: allowed (2 owners).
    await service.changeRole(ctx, second.membership.id, 'ADMIN', request);
    // Now only one owner left; the ADMIN cannot remove or demote them, and the owner cannot leave.
    const adminCtx = await ctxFor(orgId, second.user);
    await expectCode(
      service.changeRole(adminCtx, ctx.membership.id, 'VIEWER', request),
      'forbidden',
    );
    await expectCode(service.removeMember(adminCtx, ctx.membership.id, request), 'forbidden');
    await expectCode(service.removeMember(ctx, ctx.membership.id, request), 'forbidden');
  });

  it('prevents admins granting OWNER or changing their own role', async () => {
    const { orgId } = await makeOrg();
    const admin = await addMember(orgId, 'ADMIN');
    const viewer = await addMember(orgId, 'VIEWER');
    const ctx = await ctxFor(orgId, admin.user);
    await expectCode(service.changeRole(ctx, viewer.membership.id, 'OWNER', request), 'forbidden');
    await expectCode(service.changeRole(ctx, admin.membership.id, 'VIEWER', request), 'forbidden');
    const member = await service.changeRole(ctx, viewer.membership.id, 'DEVELOPER', request);
    expect(member.role).toBe('DEVELOPER');
    const log = await db.auditLog.findFirst({
      where: { orgId, action: 'org.member.role_changed' },
    });
    expect(log?.metadata).toMatchObject({ fromRole: 'VIEWER', toRole: 'DEVELOPER' });
  });

  it('stops viewers from removing members but lets anyone leave', async () => {
    const { orgId } = await makeOrg();
    const viewer = await addMember(orgId, 'VIEWER');
    const other = await addMember(orgId, 'VIEWER');
    const ctx = await ctxFor(orgId, viewer.user);
    await expectCode(service.removeMember(ctx, other.membership.id, request), 'forbidden');
    await service.removeMember(ctx, viewer.membership.id, request);
    await expectCode(ctxFor(orgId, viewer.user), 'not_found');
  });

  it('cannot reach memberships of another org by id', async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const victim = await addMember(b.orgId, 'VIEWER');
    const ctx = await ctxFor(a.orgId, a.owner);
    await expectCode(service.changeRole(ctx, victim.membership.id, 'ADMIN', request), 'not_found');
    await expectCode(service.removeMember(ctx, victim.membership.id, request), 'not_found');
  });

  it('keeps at least one owner when two owners demote each other concurrently', async () => {
    const { owner, orgId } = await makeOrg();
    const second = await addMember(orgId, 'OWNER');
    const ctxA = await ctxFor(orgId, owner);
    const ctxB = await ctxFor(orgId, second.user);
    const results = await Promise.allSettled([
      service.changeRole(ctxA, second.membership.id, 'ADMIN', request),
      service.changeRole(ctxB, ctxA.membership.id, 'ADMIN', request),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.membership.count({ where: { orgId, role: 'OWNER' } })).toBe(1);
  });
});

describe('invitations', () => {
  it('delivers the token through the notifier and stores only its hash', async () => {
    const { owner, orgId } = await makeOrg();
    const invitee = await makeUser();
    const invitation = await service.createInvitation(
      await ctxFor(orgId, owner),
      owner,
      { email: invitee.email, role: 'DEVELOPER' },
      request,
    );
    const notice = notifier.sent.at(-1)!;
    expect(notice.email).toBe(invitee.email);
    const row = await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } });
    expect(Buffer.from(row.tokenHash).toString('base64url')).not.toBe(notice.token);
    expect(JSON.stringify(invitation)).not.toContain(notice.token);

    const accepted = await service.acceptInvitation(invitee, notice.token, request);
    expect(accepted.role).toBe('DEVELOPER');
    // Single use.
    await expectCode(service.acceptInvitation(invitee, notice.token, request), 'not_found');
  });

  it('requires the invited email', async () => {
    const { owner, orgId } = await makeOrg();
    await service.createInvitation(
      await ctxFor(orgId, owner),
      owner,
      { email: `x-${randomUUID()}@example.com`, role: 'VIEWER' },
      request,
    );
    const notice = notifier.sent.at(-1)!;
    const someoneElse = await makeUser();
    await expectCode(service.acceptInvitation(someoneElse, notice.token, request), 'forbidden');
  });

  it('rejects expired and revoked invitations', async () => {
    let now = new Date();
    const timed = new OrgsService(db, audit, notifier, { clock: () => now, invitationTtlHours: 1 });
    const owner = await makeUser();
    const { org } = await timed.createOrg(
      owner,
      { name: 'T', slug: `t-${randomUUID().slice(0, 8)}` },
      request,
    );
    const ctx = await timed.getMembershipContext(org.id, owner.id);
    const invitee = await makeUser();
    await timed.createInvitation(ctx, owner, { email: invitee.email, role: 'VIEWER' }, request);
    const expiredToken = notifier.sent.at(-1)!.token;
    now = new Date(now.getTime() + 2 * 3_600_000);
    await expectCode(timed.acceptInvitation(invitee, expiredToken, request), 'not_found');

    // A new invitation can replace the expired one; revoking it makes it unusable.
    const fresh = await timed.createInvitation(
      ctx,
      owner,
      { email: invitee.email, role: 'VIEWER' },
      request,
    );
    const freshToken = notifier.sent.at(-1)!.token;
    await timed.revokeInvitation(ctx, fresh.id, request);
    await expectCode(timed.acceptInvitation(invitee, freshToken, request), 'not_found');
  });

  it('enforces role ceilings on invitations', async () => {
    const { orgId } = await makeOrg();
    const admin = await addMember(orgId, 'ADMIN');
    const viewer = await addMember(orgId, 'VIEWER');
    await expectCode(
      service.createInvitation(
        await ctxFor(orgId, admin.user),
        admin.user,
        { email: 'a@example.com', role: 'OWNER' },
        request,
      ),
      'forbidden',
    );
    await expectCode(
      service.createInvitation(
        await ctxFor(orgId, viewer.user),
        viewer.user,
        { email: 'b@example.com', role: 'VIEWER' },
        request,
      ),
      'forbidden',
    );
  });

  it('rejects duplicate pending invitations and inviting existing members', async () => {
    const { owner, orgId } = await makeOrg();
    const ctx = await ctxFor(orgId, owner);
    const address = `dup-${randomUUID()}@example.com`;
    await service.createInvitation(ctx, owner, { email: address, role: 'VIEWER' }, request);
    await expectCode(
      service.createInvitation(ctx, owner, { email: address, role: 'VIEWER' }, request),
      'conflict',
    );
    await expectCode(
      service.createInvitation(ctx, owner, { email: owner.email, role: 'VIEWER' }, request),
      'conflict',
    );
  });
});
