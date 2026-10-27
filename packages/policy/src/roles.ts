export const ORG_ROLES = [
  'OWNER',
  'ADMIN',
  'PROJECT_MANAGER',
  'DEVELOPER',
  'ANALYST',
  'VIEWER',
] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const ROLE_RANK: Readonly<Record<OrgRole, number>> = Object.freeze({
  OWNER: 50,
  ADMIN: 40,
  PROJECT_MANAGER: 35,
  DEVELOPER: 30,
  ANALYST: 20,
  VIEWER: 10,
});

export function isRole(value: unknown): value is OrgRole {
  return typeof value === 'string' && (ORG_ROLES as readonly string[]).includes(value);
}

export function outranksOrEquals(role: OrgRole, minimum: OrgRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}
