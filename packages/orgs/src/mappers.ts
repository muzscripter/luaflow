import type { InvitationDto, MemberDto, OrgDto } from '@luaflow/contracts';
import type { Invitation, Membership, Organization, User } from '@luaflow/db';

export function toOrgDto(org: Organization): OrgDto {
  return { id: org.id, slug: org.slug, name: org.name, createdAt: org.createdAt.toISOString() };
}

export function toMemberDto(membership: Membership & { user: User }): MemberDto {
  return {
    membershipId: membership.id,
    userId: membership.userId,
    email: membership.user.email,
    displayName: membership.user.displayName,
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
