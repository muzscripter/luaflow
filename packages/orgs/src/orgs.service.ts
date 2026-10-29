import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  ORG_ICON_MAX_BYTES,
  ORG_ICON_TYPES,
  type CreateInvitationRequest,
  type CreateInviteLinkRequest,
  type CreateOrgRequest,
  type InvitationDto,
  type MyInvitationDto,
  type InviteLinkCreatedDto,
  type InviteLinkDto,
  type InviteLinkPreviewDto,
  type MemberDto,
  type OrgDto,
  type OrgRoleDto,
  type OrgWithRole,
  type UpdateOrgRequest,
} from '@luaflow/contracts';
import {
  Prisma,
  isUniqueViolation,
  type DatabaseClient,
  type Invitation,
  type InviteLink,
  type Membership,
  type Organization,
  type TransactionClient,
  type User,
} from '@luaflow/db';
import { authorize, type Action, type AuthorizationRequest } from '@luaflow/policy';
import { generateToken, hashToken, uuidv7 } from '@luaflow/security';
import { loadGameScope, type GameScope } from './game-access.js';
import type { InvitationNotifier } from './invitation-notifier.js';
import { toInvitationDto, toInviteLinkDto, toMemberDto, toOrgDto } from './mappers.js';

export interface OrgsServiceOptions {
  invitationTtlHours?: number;
  maxMembershipsPerUser?: number;
  /** Room for another studio on the account's plan (billing AccountLimits); absent = no limit. */
  studioAllowance?: (
    userId: string,
  ) => Promise<{ planName: string; limit: number | null; canAdd: boolean; used?: number }>;
  /** Public web origin, for building invite links (no trailing slash). */
  appUrl?: string;
  clock?: () => Date;
  /**
   * When true, OWNER/ADMIN must have two-step confirmed before any org action.
   * Defaults off; production turns it on via MFA_REQUIRE_PRIVILEGED / isProduction.
   */
  requirePrivilegedMfa?: boolean;
  /** Returns whether the user has a confirmed authenticator factor. */
  isMfaEnabled?: (userId: string) => Promise<boolean>;
}

export interface OrgIcon {
  contentType: string;
  bytes: Buffer;
  updatedAt: Date;
}

const INVALID_LINK = () => new AppError('not_found', 'This invite link is invalid or has expired.');

/** Verified membership of the acting user in the org named by the route. */
export interface MembershipContext {
  readonly org: Organization;
  readonly membership: Membership;
  /** The games this member may open: null for all of them (see game-access.ts). */
  readonly games: GameScope;
}

const NOT_FOUND = 'Organization not found.';
const MFA_REQUIRED =
  'Turn on two-step sign-in in Settings → Account before continuing as an owner or admin.';

const PRIVILEGED_ROLES: ReadonlySet<string> = new Set(['OWNER', 'ADMIN']);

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
  private readonly studioAllowance: OrgsServiceOptions['studioAllowance'];
  private readonly appUrl: string;
  private readonly requirePrivilegedMfa: boolean;
  private readonly isMfaEnabled: ((userId: string) => Promise<boolean>) | undefined;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly notifier: InvitationNotifier,
    options: OrgsServiceOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.invitationTtlMs = (options.invitationTtlHours ?? 72) * 3_600_000;
    this.maxMemberships = options.maxMembershipsPerUser ?? 20;
    this.studioAllowance = options.studioAllowance;
    this.appUrl = (options.appUrl ?? 'http://localhost:3000').replace(/\/+$/, '');
    this.requirePrivilegedMfa = options.requirePrivilegedMfa ?? false;
    this.isMfaEnabled = options.isMfaEnabled;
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
    const games = await loadGameScope(this.db, orgId, userId, rest.role);
    return { org, membership: rest, games };
  }

  /** Evaluates the policy and throws `forbidden` on denial (audit-logged for privileged actions). */
  async assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'> = {},
    request: RequestMeta = {},
  ): Promise<void> {
    if (
      this.requirePrivilegedMfa &&
      PRIVILEGED_ROLES.has(ctx.membership.role) &&
      this.isMfaEnabled &&
      !(await this.isMfaEnabled(ctx.membership.userId))
    ) {
      throw new AppError('forbidden', MFA_REQUIRED);
    }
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

  async ownedStudioAllowance(userId: string) {
    const allowance = await this.studioAllowance?.(userId);
    return {
      planName: allowance?.planName ?? '',
      limit: allowance?.limit ?? null,
      used:
        allowance?.used ??
        (await this.db.membership.count({
          where: { userId, role: 'OWNER', org: { deletedAt: null } },
        })),
      canAdd: allowance?.canAdd ?? true,
    };
  }

  async createOrg(user: User, input: CreateOrgRequest, request: RequestMeta): Promise<OrgWithRole> {
    const studios = await this.studioAllowance?.(user.id);
    if (studios && !studios.canAdd) {
      throw new AppError(
        'plan_limit_reached',
        `Upgrade to add more studios. Your ${studios.planName} plan includes ${studios.limit ?? 0} ${studios.limit === 1 ? 'studio' : 'studios'}.`,
      );
    }
    const memberships = await this.db.membership.count({ where: { userId: user.id } });
    if (memberships >= this.maxMemberships) {
      throw new AppError(
        'conflict',
        `You can belong to at most ${this.maxMemberships} organizations.`,
      );
    }
    try {
      return await this.db.$transaction(async (tx) => {
        if (this.studioAllowance) {
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM users WHERE id = ${user.id}::uuid FOR UPDATE`,
          );
          const current = await this.studioAllowance(user.id);
          if (!current.canAdd)
            throw new AppError(
              'plan_limit_reached',
              `Upgrade to add more studios. Your ${current.planName} plan includes ${current.limit ?? 0}.`,
            );
        }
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
            ...(input.description !== undefined
              ? { description: input.description === '' ? null : input.description }
              : {}),
            ...(input.robloxGroupId !== undefined
              ? { robloxGroupId: input.robloxGroupId === null ? null : BigInt(input.robloxGroupId) }
              : {}),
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

  // ───────────── Studio icon ─────────────

  /** Replaces the studio icon. The body is the raw image; type and size are checked here too. */
  async setIcon(
    ctx: MembershipContext,
    contentType: string,
    bytes: Buffer,
    request: RequestMeta,
  ): Promise<OrgDto> {
    await this.assertAllowed(ctx, 'org.update', {}, request);
    const type = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
    if (!(ORG_ICON_TYPES as readonly string[]).includes(type)) {
      throw new AppError('validation_failed', 'Use a PNG, JPEG or WebP image.');
    }
    if (bytes.length === 0 || bytes.length > ORG_ICON_MAX_BYTES) {
      throw new AppError('validation_failed', 'The icon must be between 1 byte and 512 KB.');
    }
    if (!looksLikeImage(type, bytes)) {
      throw new AppError('validation_failed', 'That file is not the image type it claims to be.');
    }
    const now = this.clock();
    const data = new Uint8Array(bytes);
    return this.db.$transaction(async (tx) => {
      await tx.orgIcon.upsert({
        where: { orgId: ctx.org.id },
        create: { orgId: ctx.org.id, contentType: type, bytes: data },
        update: { contentType: type, bytes: data },
      });
      const org = await tx.organization.update({
        where: { id: ctx.org.id },
        data: { iconUpdatedAt: now },
      });
      await this.audit.record(
        {
          orgId: org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'org.icon.updated',
          targetType: 'organization',
          targetId: org.id,
          metadata: { contentType: type, bytes: bytes.length },
          request,
        },
        tx,
      );
      return toOrgDto(org);
    });
  }

  async getIcon(ctx: MembershipContext): Promise<OrgIcon | null> {
    await this.assertAllowed(ctx, 'org.read');
    const icon = await this.db.orgIcon.findUnique({ where: { orgId: ctx.org.id } });
    return icon
      ? { contentType: icon.contentType, bytes: Buffer.from(icon.bytes), updatedAt: icon.updatedAt }
      : null;
  }

  async removeIcon(ctx: MembershipContext, request: RequestMeta): Promise<OrgDto> {
    await this.assertAllowed(ctx, 'org.update', {}, request);
    return this.db.$transaction(async (tx) => {
      await tx.orgIcon.deleteMany({ where: { orgId: ctx.org.id } });
      const org = await tx.organization.update({
        where: { id: ctx.org.id },
        data: { iconUpdatedAt: null },
      });
      await this.audit.record(
        {
          orgId: org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'org.icon.removed',
          targetType: 'organization',
          targetId: org.id,
          request,
        },
        tx,
      );
      return toOrgDto(org);
    });
  }

  // ───────────── Invite links ─────────────

  /** Creates a shareable link. The URL is returned once; only the token's hash is stored. */
  async createInviteLink(
    ctx: MembershipContext,
    input: CreateInviteLinkRequest,
    request: RequestMeta,
  ): Promise<InviteLinkCreatedDto> {
    await this.assertAllowed(ctx, 'member.invite', { grantedRole: input.role }, request);
    const open = await this.db.inviteLink.count({
      where: { orgId: ctx.org.id, revokedAt: null, expiresAt: { gt: this.clock() } },
    });
    if (open >= 20) {
      throw new AppError('conflict', 'This studio already has 20 active invite links.');
    }
    const token = generateToken(32);
    const now = this.clock();
    const expiresAt = new Date(now.getTime() + input.expiresInDays * 86_400_000);
    const link = await this.db.$transaction(async (tx) => {
      const created = await tx.inviteLink.create({
        data: {
          id: uuidv7(),
          orgId: ctx.org.id,
          role: input.role,
          tokenHash: hashToken(token),
          createdById: ctx.membership.userId,
          expiresAt,
          maxUses: input.maxUses,
          createdAt: now,
        },
      });
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'org.invite_link.created',
          targetType: 'invite_link',
          targetId: created.id,
          metadata: {
            role: input.role,
            expiresInDays: input.expiresInDays,
            maxUses: input.maxUses,
          },
          request,
        },
        tx,
      );
      return created;
    });
    return {
      link: toInviteLinkDto(link),
      url: `${this.appUrl}/join#token=${encodeURIComponent(token)}`,
    };
  }

  /** Active and recently closed links, newest first. */
  async listInviteLinks(ctx: MembershipContext): Promise<InviteLinkDto[]> {
    await this.assertAllowed(ctx, 'member.invite', { grantedRole: 'VIEWER' });
    const links = await this.db.inviteLink.findMany({
      where: { orgId: ctx.org.id, revokedAt: null, expiresAt: { gt: this.clock() } },
      orderBy: { createdAt: 'desc' },
    });
    return links.map(toInviteLinkDto);
  }

  async revokeInviteLink(
    ctx: MembershipContext,
    linkId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.assertAllowed(ctx, 'member.invite', { grantedRole: 'VIEWER' }, request);
    const link = await this.db.inviteLink.findFirst({
      where: { id: linkId, orgId: ctx.org.id },
    });
    if (!link) {
      throw new AppError('not_found', 'Invite link not found.');
    }
    if (link.revokedAt !== null) {
      return;
    }
    await this.db.$transaction(async (tx) => {
      await tx.inviteLink.update({ where: { id: link.id }, data: { revokedAt: this.clock() } });
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'org.invite_link.revoked',
          targetType: 'invite_link',
          targetId: link.id,
          request,
        },
        tx,
      );
    });
  }

  private async findUsableLink(token: string): Promise<InviteLink & { org: Organization }> {
    const link = await this.db.inviteLink.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { org: true },
    });
    if (
      !link ||
      link.revokedAt !== null ||
      link.expiresAt <= this.clock() ||
      (link.maxUses !== null && link.uses >= link.maxUses) ||
      link.org.deletedAt !== null
    ) {
      throw INVALID_LINK();
    }
    return link;
  }

  /** What the link grants, for the join page. Holding the token is the only credential. */
  async previewInviteLink(token: string): Promise<InviteLinkPreviewDto> {
    const link = await this.findUsableLink(token);
    return {
      orgName: link.org.name,
      orgDescription: link.org.description,
      role: link.role,
      expiresAt: link.expiresAt.toISOString(),
    };
  }

  /** Joins the signed-in user through a link. Counted per use, so a limit holds under races. */
  async acceptInviteLink(user: User, token: string, request: RequestMeta): Promise<OrgWithRole> {
    const link = await this.findUsableLink(token);
    // A link can be forwarded anywhere, so the joiner must at least own a real address.
    if (user.emailVerifiedAt === null) {
      throw new AppError('forbidden', 'Verify your email address before joining a studio.');
    }
    const existing = await this.db.membership.findUnique({
      where: { orgId_userId: { orgId: link.orgId, userId: user.id } },
    });
    if (existing) {
      return { org: toOrgDto(link.org), role: existing.role };
    }
    const memberships = await this.db.membership.count({ where: { userId: user.id } });
    if (memberships >= this.maxMemberships) {
      throw new AppError(
        'conflict',
        `You can belong to at most ${this.maxMemberships} organizations.`,
      );
    }
    return this.db.$transaction(async (tx) => {
      const claimed = await tx.inviteLink.updateMany({
        where: {
          id: link.id,
          revokedAt: null,
          ...(link.maxUses !== null ? { uses: { lt: link.maxUses } } : {}),
        },
        data: { uses: { increment: 1 } },
      });
      if (claimed.count !== 1) {
        throw INVALID_LINK();
      }
      await tx.membership.create({
        data: { id: uuidv7(), orgId: link.orgId, userId: user.id, role: link.role },
      });
      await this.audit.record(
        {
          orgId: link.orgId,
          actor: { type: 'USER', userId: user.id },
          action: 'org.invite_link.accepted',
          targetType: 'invite_link',
          targetId: link.id,
          metadata: { role: link.role },
          request,
        },
        tx,
      );
      return { org: toOrgDto(link.org), role: link.role };
    });
  }

  /** Accepts an invitation for the signed-in user. Single use; email must match. */
  async acceptInvitation(user: User, token: string, request: RequestMeta): Promise<OrgWithRole> {
    const invitation = await this.db.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { org: true },
    });
    return this.claimInvitation(user, invitation, request);
  }

  /**
   * Pending invitations sent to the member's own address, for "Waiting for an invite?". Only a
   * verified address counts: otherwise anyone could sign up with a teammate's email and see them.
   */
  async listMyInvitations(user: User): Promise<MyInvitationDto[]> {
    if (user.emailVerifiedAt === null) {
      return [];
    }
    const invitations = await this.db.invitation.findMany({
      where: {
        email: user.email,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: this.clock() },
        org: { deletedAt: null },
      },
      include: { org: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return invitations.map((invitation) => ({
      id: invitation.id,
      orgName: invitation.org.name,
      role: invitation.role,
      expiresAt: invitation.expiresAt.toISOString(),
    }));
  }

  /** Joins from the onboarding list. Same rules as the emailed link, plus a verified email. */
  async acceptMyInvitation(
    user: User,
    invitationId: string,
    request: RequestMeta,
  ): Promise<OrgWithRole> {
    if (user.emailVerifiedAt === null) {
      throw new AppError('forbidden', 'Verify your email address first, then join from here.');
    }
    const invitation = await this.db.invitation.findUnique({
      where: { id: invitationId },
      include: { org: true },
    });
    if (invitation && invitation.email !== user.email) {
      // Somebody else's invitation looks exactly like one that does not exist.
      return this.claimInvitation(user, null, request);
    }
    return this.claimInvitation(user, invitation, request);
  }

  private async claimInvitation(
    user: User,
    invitation: (Invitation & { org: Organization }) | null,
    request: RequestMeta,
  ): Promise<OrgWithRole> {
    const now = this.clock();
    const invalid = new AppError('not_found', 'This invitation is invalid or has expired.');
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

/** Magic-number check so a renamed file cannot be served as an image of another type. */
function looksLikeImage(type: string, bytes: Buffer): boolean {
  switch (type) {
    case 'image/png':
      return bytes
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/jpeg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/webp':
      return (
        bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
        bytes.subarray(8, 12).toString('latin1') === 'WEBP'
      );
    default:
      return false;
  }
}
