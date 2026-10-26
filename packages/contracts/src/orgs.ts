import { z } from 'zod';
import { DisplayNameSchema, EmailSchema, IdSchema, OrgRoleSchema } from './common.js';

const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'app',
  'auth',
  'billing',
  'dashboard',
  'docs',
  'help',
  'login',
  'logout',
  'new',
  'settings',
  'signup',
  'support',
  'www',
  'luaflow',
  'status',
  'studio',
  'invitations',
]);

export const OrgSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(48)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'Use lowercase letters, numbers and single hyphens')
  .refine((slug) => !slug.includes('--'), 'Use single hyphens')
  .refine((slug) => !RESERVED_SLUGS.has(slug), 'This name is reserved');

export const OrgNameSchema = DisplayNameSchema;

export const CreateOrgRequestSchema = z
  .object({ name: OrgNameSchema, slug: OrgSlugSchema })
  .strict();
export type CreateOrgRequest = z.infer<typeof CreateOrgRequestSchema>;

export const UpdateOrgRequestSchema = z
  .object({ name: OrgNameSchema.optional(), slug: OrgSlugSchema.optional() })
  .strict()
  .refine((value) => value.name !== undefined || value.slug !== undefined, 'Nothing to update');
export type UpdateOrgRequest = z.infer<typeof UpdateOrgRequestSchema>;

export const OrgDtoSchema = z.object({
  id: IdSchema,
  slug: z.string(),
  name: z.string(),
  createdAt: z.iso.datetime(),
});
export type OrgDto = z.infer<typeof OrgDtoSchema>;

export const OrgWithRoleSchema = z.object({ org: OrgDtoSchema, role: OrgRoleSchema });
export type OrgWithRole = z.infer<typeof OrgWithRoleSchema>;

export const MemberDtoSchema = z.object({
  membershipId: IdSchema,
  userId: IdSchema,
  email: z.string(),
  displayName: z.string(),
  role: OrgRoleSchema,
  joinedAt: z.iso.datetime(),
});
export type MemberDto = z.infer<typeof MemberDtoSchema>;

export const MemberParamsSchema = z.object({ orgId: IdSchema, membershipId: IdSchema }).strict();

export const ChangeRoleRequestSchema = z.object({ role: OrgRoleSchema }).strict();
export type ChangeRoleRequest = z.infer<typeof ChangeRoleRequestSchema>;

export const CreateInvitationRequestSchema = z
  .object({ email: EmailSchema, role: OrgRoleSchema })
  .strict();
export type CreateInvitationRequest = z.infer<typeof CreateInvitationRequestSchema>;

export const InvitationDtoSchema = z.object({
  id: IdSchema,
  email: z.string(),
  role: OrgRoleSchema,
  expiresAt: z.iso.datetime(),
  createdAt: z.iso.datetime(),
});
export type InvitationDto = z.infer<typeof InvitationDtoSchema>;

export const InvitationParamsSchema = z
  .object({ orgId: IdSchema, invitationId: IdSchema })
  .strict();

export const AcceptInvitationRequestSchema = z
  .object({ token: z.string().min(20).max(200) })
  .strict();
export type AcceptInvitationRequest = z.infer<typeof AcceptInvitationRequestSchema>;
