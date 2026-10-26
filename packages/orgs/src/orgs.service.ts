import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type CreateInvitationRequest,
  type CreateOrgRequest,
  type InvitationDto,
  type MemberDto,
  type OrgDto,
  type OrgRoleDto,
  type OrgWithRole,
  type UpdateOrgRequest,
} from '@luaflow/contracts';
import {
  isUniqueViolation,
  type DatabaseClient,
  type Membership,
  type Organization,
  type TransactionClient,
  type User,
} from '@luaflow/db';
import { authorize, type Action, type AuthorizationRequest } from '@luaflow/policy';
import { generateToken, hashToken, uuidv7 } from '@luaflow/security';
import type { InvitationNotifier } from './invitation-notifier.js';
import { toInvitationDto, toMemberDto, toOrgDto } from './mappers.js';

export interface OrgsServiceOptions {
  invitationTtlHours?: number;
  maxMembershipsPerUser?: number;
  clock?: () => Date;
}

/** Verified membership of the acting user in the org named by the route. */
export interface MembershipContext {
  readonly org: Organization;
  readonly membership: Membership;
}

const NOT_FOUND = 'Organization not found.';

// Denials of these actions are security-relevant and go to the audit log.
const AUDITED_DENIALS: ReadonlySet<Action> = new Set<Action>([
  'org.update',
  'member.invite',
  'member.remove',
  'member.change_role',
  'audit_log.read',
]);

export class OrgsService {
  private readonly clock: () => Date;
  private readonly invitationTtlMs: number;
  private readonly maxMemberships: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly notifier: InvitationNotifier,
    options: OrgsServiceOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.invitationTtlMs = (options.invitationTtlHours ?? 72) * 3_600_000;
    this.maxMemberships = options.maxMembershipsPerUser ?? 20;
  }

  /** Resolves the caller's membership. Non-members get "not found" so org ids do not leak. */
  async getMembershipContext(orgId: string, userId: string): Promise<MembershipContext> {
    const membership = await this.db.membership.findUnique({
      where: { orgId_userId: { orgId, userId } },
      include: { org: true },
    });
    if (!membership || membership.org.deletedAt !== null) {
      throw new AppError('not_found', NOT_FOUND);
    }
    const { org, ...rest } = membership;
    return { org, membership: rest };
  }

  /** Evaluates the policy and throws `forbidden` on denial (audit-logged for privileged actions). */
  async assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'> = {},
    request: RequestMeta = {},
  ): Promise<void> {
    const decision = authorize({
      actor: { type: 'user', userId: ctx.membership.userId },
      role: ctx.membership.role,
      action,
      ...extra,
    });
    if (decision.allow) {
      return;
    }
    if (AUDITED_DENIALS.has(action)) {
      await this.audit.record({
        orgId: ctx.org.id,
        actor: { type: 'USER', userId: ctx.membership.userId },
        action: 'authz.denied',
        outcome: 'denied',
        metadata: { attemptedAction: action, reason: decision.reason },
        request,
      });
    }
    throw new AppError('forbidden', forbiddenMessage(decision.reason));
  }

  async createOrg(user: User, input: CreateOrgRequest, request: RequestMeta): Promise<OrgWithRole> {
    const memberships = await this.db.membership.count({ where: { userId: user.id } });
    if (memberships >= this.maxMemberships) {
      throw new AppError(
        'conflict',
        `You can belong to at most ${this.maxMemberships} organizations.`,
      );
    }
    try {
      return await this.db.$transaction(async (tx) => {
        const org = await tx.organization.create({
          data: { id: uuidv7(), name: input.name, slug: input.slug },
        });
        await tx.membership.create({
          data: { id: uuidv7(), orgId: org.id, userId: user.id, role: 'OWNER' },
        });
        await this.audit.record(
          {
            orgId: org.id,
            actor: { type: 'USER', userId: user.id },
            action: 'org.created',
            targetType: 'organization',
            targetId: org.id,
            metadata: { slug: org.slug },
            request,
          },
          tx,
        );
        return { org: toOrgDto(org), role: 'OWNER' as const };
      });
    } catch (error) {
      if (isUniqueViolation(error, 'slug')) {
        throw new AppError('conflict', 'That workspace URL is already taken.', [
          { path: 'slug', message: 'Already taken' },
        ]);
      }
      throw error;
    }
  }

  async listMyOrgs(userId: string): Promise<OrgWithRole[]> {
    const memberships = await this.db.membership.findMany({
      where: { userId, org: { deletedAt: null } },
      include: { org: true },
      orderBy: { createdAt: 'asc' },
    });
    return memberships.map((membership) => ({
      org: toOrgDto(membership.org),
      role: membership.role,
    }));
  }

  async getOrg(ctx: MembershipContext): Promise<OrgWithRole> {
    await this.assertAllowed(ctx, 'org.read');
    return { org: toOrgDto(ctx.org), role: ctx.membership.role };
  }

  async updateOrg(
    ctx: MembershipContext,
    input: UpdateOrgRequest,
    request: RequestMeta,
  ): Promise<OrgDto> {
    await this.assertAllowed(ctx, 'org.update', {}, request);
    try {
      return await this.db.$transaction(async (tx) => {
        const org = await tx.organization.update({
          where: { id: ctx.org.id },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.slug !== undefined ? { slug: input.slug } : {}),
          },
        });
        await this.audit.record(
          {
            orgId: org.id,
            actor: { type: 'USER', userId: ctx.membership.userId },
            action: 'org.updated',
            targetType: 'organization',
            targetId: org.id,
            metadata: {
              nameChanged: input.name !== undefined && input.name !== ctx.org.name,
              fromSlug: ctx.org.slug,
              toSlug: org.slug,
            },
            request,
          },
          tx,
        );
        return toOrgDto(org);
      });
    } catch (error) {
      if (isUniqueViolation(error, 'slug')) {
        throw new AppError('conflict', 'That workspace URL is already taken.', [
          { path: 'slug', message: 'That workspace URL is already taken.' },
        ]);
      }
      throw error;
    }
  }

  async listMembers(ctx: MembershipContext): Promise<MemberDto[]> {
    await this.assertAllowed(ctx, 'member.list');
    const members = await this.db.membership.findMany({
      where: { orgId: ctx.org.id },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });
    return members.map(toMemberDto);
  }

  async changeRole(
    ctx: MembershipContext,
    membershipId: string,
    role: OrgRoleDto,
    request: RequestMeta,
  ): Promise<MemberDto> {
    return this.db.$transaction(async (tx) => {
      const ownerCount = await lockOwners(tx, ctx.org.id);
      const target = await findMemberOrThrow(tx, ctx.org.id, membershipId);
      await this.assertAllowed(
        ctx,
        'member.change_role',
        { target: { userId: target.userId, role: target.role, ownerCount }, grantedRole: role },
        request,
      );
      if (target.role === role) {
        return toMemberDto(target);
      }
      const updated = await tx.membership.update({
        where: { id: target.id },
        data: { role },
        include: { user: true },
      });
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'org.member.role_changed',
          targetType: 'membership',
          targetId: target.id,
          metadata: { targetUserId: target.userId, fromRole: target.role, toRole: role },
          request,
        },
        tx,
      );
      return toMemberDto(updated);
    });
  }

  /** Removes a member. Removing your own membership is "leaving" and needs no admin role. */
  async removeMember(
    ctx: MembershipContext,
    membershipId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const ownerCount = await lockOwners(tx, ctx.org.id);
      const target = await findMemberOrThrow(tx, ctx.org.id, membershipId);
      const leaving = target.userId === ctx.membership.userId;
      await this.assertAllowed(
        ctx,
        leaving ? 'member.leave' : 'member.remove',
        { target: { userId: target.userId, role: target.role, ownerCount } },
        request,
      );
      await tx.membership.delete({ where: { id: target.id } });
      // Pending invitations created by the departing member stay valid; they were authorized when made.
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: leaving ? 'org.member.left' : 'org.member.removed',
          targetType: 'membership',
          targetId: target.id,
          metadata: { targetUserId: target.userId, role: target.role },
          request,
        },
        tx,
      );
    });
  }

  async createInvitation(
    ctx: MembershipContext,
    inviter: User,
    input: CreateInvitationRequest,
    request: RequestMeta,
  ): Promise<InvitationDto> {
    await this.assertAllowed(ctx, 'member.invite', { grantedRole: input.role }, request);
    const existingMember = await this.db.membership.findFirst({
      where: { orgId: ctx.org.id, user: { email: input.email } },
      select: { id: true },
    });
    if (existingMember) {
      throw new AppError('conflict', 'That person is already a member.');
    }
    const token = generateToken(32);
    const now = this.clock();
    const expiresAt = new Date(now.getTime() + this.invitationTtlMs);
    let invitation;
    try {
      invitation = await this.db.$transaction(async (tx) => {
        // Expired open invitations would block the partial unique index; close them first.
        await tx.invitation.updateMany({
          where: {
            orgId: ctx.org.id,
            email: input.email,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { lte: now },
          },
          data: { revokedAt: now },
        });
        const created = await tx.invitation.create({
          data: {
            id: uuidv7(),
            orgId: ctx.org.id,
            email: input.email,
            role: input.role,
            tokenHash: hashToken(token),
            invitedById: inviter.id,
            expiresAt,
            createdAt: now,
          },
        });
        await this.audit.record(
          {
            orgId: ctx.org.id,
            actor: { type: 'USER', userId: inviter.id },
            action: 'org.invitation.created',
            targetType: 'invitation',
            targetId: created.id,
            metadata: { role: input.role },
            request,
          },
          tx,
        );
        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('conflict', 'An invitation for that email is already pending.');
      }
      throw error;
    }
    await this.notifier.send({
      orgName: ctx.org.name,
      inviterName: inviter.displayName,
      email: input.email,
      role: input.role,
      token,
      expiresAt,
    });
    return toInvitationDto(invitation);
  }

  async listInvitations(ctx: MembershipContext): Promise<InvitationDto[]> {
    await this.assertAllowed(ctx, 'member.invite', { grantedRole: 'VIEWER' });
    const invitations = await this.db.invitation.findMany({
      where: {
        orgId: ctx.org.id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: this.clock() },
      },
      orderBy: { createdAt: 'desc' },
    });
    return invitations.map(toInvitationDto);
  }

  async revokeInvitation(
    ctx: MembershipContext,
    invitationId: string,
    request: RequestMeta,
  ): Promise<void> {
    const invitation = await this.db.invitation.findFirst({
      where: { id: invitationId, orgId: ctx.org.id, acceptedAt: null, revokedAt: null },
    });
    if (!invitation) {
      throw new AppError('not_found', 'Invitation not found.');
    }
    await this.assertAllowed(ctx, 'member.invite', { grantedRole: invitation.role }, request);
    await this.db.$transaction(async (tx) => {
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { revokedAt: this.clock() },
      });
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'org.invitation.revoked',
          targetType: 'invitation',
          targetId: invitation.id,
          request,
        },
        tx,
      );
    });
  }

  /** Accepts an invitation for the signed-in user. Single use; email must match. */
  async acceptInvitation(user: User, token: string, request: RequestMeta): Promise<OrgWithRole> {
    const now = this.clock();
    const invalid = new AppError('not_found', 'This invitation is invalid or has expired.');
    const invitation = await this.db.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { org: true },
    });
    if (
      !invitation ||
      invitation.acceptedAt !== null ||
      invitation.revokedAt !== null ||
      invitation.expiresAt <= now ||
      invitation.org.deletedAt !== null
    ) {
      throw invalid;
    }
    if (invitation.email !== user.email) {
      // Do not reveal which email the invitation was for.
      throw new AppError('forbidden', 'This invitation was sent to a different email address.');
    }
    return this.db.$transaction(async (tx) => {
      // Conditional update makes acceptance single-use even under concurrent requests.
      const claimed = await tx.invitation.updateMany({
        where: { id: invitation.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: now },
      });
      if (claimed.count !== 1) {
        throw invalid;
      }
      try {
        await tx.membership.create({
          data: { id: uuidv7(), orgId: invitation.orgId, userId: user.id, role: invitation.role },
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new AppError('conflict', 'You are already a member of this organization.');
        }
        throw error;
      }
      await this.audit.record(
        {
          orgId: invitation.orgId,
          actor: { type: 'USER', userId: user.id },
          action: 'org.invitation.accepted',
          targetType: 'invitation',
          targetId: invitation.id,
          metadata: { role: invitation.role },
          request,
        },
        tx,
      );
      return { org: toOrgDto(invitation.org), role: invitation.role };
    });
  }
}

/** Locks the org's owner memberships for the transaction and returns how many there are. */
async function lockOwners(tx: TransactionClient, orgId: string): Promise<number> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM memberships WHERE org_id = ${orgId}::uuid AND role = 'OWNER' FOR UPDATE`;
  return rows.length;
}

async function findMemberOrThrow(tx: TransactionClient, orgId: string, membershipId: string) {
  const target = await tx.membership.findFirst({
    where: { id: membershipId, orgId },
    include: { user: true },
  });
  if (!target) {
    throw new AppError('not_found', 'Member not found.');
  }
  return target;
}

function forbiddenMessage(reason: string): string {
  switch (reason) {
    case 'last_owner':
      return 'An organization must keep at least one owner.';
    case 'self_role_change':
      return 'You cannot change your own role.';
    case 'owner_target_requires_owner':
      return 'Only owners can grant, change or remove the owner role.';
    case 'grant_exceeds_actor':
      return 'You cannot grant a role higher than your own.';
    default:
      return 'You do not have permission to do that.';
  }
}
