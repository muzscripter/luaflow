import type { InvitationDto, InviteLinkDto, MemberDto, OrgDto } from '@luaflow/contracts';
import type { Invitation, InviteLink, Membership, Organization, User } from '@luaflow/db';

export function toOrgDto(org: Organization): OrgDto {
  return {
    id: org.id,
    slug: org.slug,
    name: org.name,
    description: org.description,
    robloxGroupId: org.robloxGroupId === null ? null : org.robloxGroupId.toString(),
    iconUpdatedAt: org.iconUpdatedAt?.toISOString() ?? null,
    createdAt: org.createdAt.toISOString(),
  };
}

export function toInviteLinkDto(link: InviteLink): InviteLinkDto {
  return {
    id: link.id,
    role: link.role,
    expiresAt: link.expiresAt.toISOString(),
    maxUses: link.maxUses,
    uses: link.uses,
    revokedAt: link.revokedAt?.toISOString() ?? null,
    createdAt: link.createdAt.toISOString(),
  };
}

export function toMemberDto(membership: Membership & { user: User }): MemberDto {
  return {
    membershipId: membership.id,
    userId: membership.userId,
    email: membership.user.email,
    displayName: membership.user.displayName,
    username: membership.user.username,
    title: membership.title,
    role: membership.role,
    joinedAt: membership.createdAt.toISOString(),
  };
}

export function toInvitationDto(invitation: Invitation): InvitationDto {
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt.toISOString(),
    createdAt: invitation.createdAt.toISOString(),
  };
}
