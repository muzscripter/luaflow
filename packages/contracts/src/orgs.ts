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
  'market',
  'logout',
  'new',
  'settings',
  'signup',
  'support',
  'www',
  'luaflow',
  'shiplua',
  'status',
  'studio',
  'cli',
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

export const OrgDescriptionSchema = z.string().trim().max(500);
/** A Roblox group id as digits; BigInt on the server, a string on the wire. */
export const RobloxGroupIdSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{0,17}$/, 'Enter the group id from the group page URL');

export const UpdateOrgRequestSchema = z
  .object({
    name: OrgNameSchema.optional(),
    slug: OrgSlugSchema.optional(),
    description: OrgDescriptionSchema.nullable().optional(),
    robloxGroupId: RobloxGroupIdSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((v) => v !== undefined), 'Nothing to update');
export type UpdateOrgRequest = z.infer<typeof UpdateOrgRequestSchema>;

export const OrgDtoSchema = z.object({
  id: IdSchema,
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  robloxGroupId: z.string().nullable(),
  /** Changes whenever the icon does; null when the studio has no icon. */
  iconUpdatedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type OrgDto = z.infer<typeof OrgDtoSchema>;

export const ORG_ICON_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const ORG_ICON_MAX_BYTES = 512 * 1024;

export const OrgWithRoleSchema = z.object({ org: OrgDtoSchema, role: OrgRoleSchema });
export type OrgWithRole = z.infer<typeof OrgWithRoleSchema>;

export const MemberDtoSchema = z.object({
  membershipId: IdSchema,
  userId: IdSchema,
  email: z.string(),
  displayName: z.string(),
  username: z.string().nullable(),
  /** What the member does in this studio, in their words. */
  title: z.string().nullable(),
  role: OrgRoleSchema,
  joinedAt: z.iso.datetime(),
});
export type MemberDto = z.infer<typeof MemberDtoSchema>;

/** Which games a member may open. Not limited: every game, now and later. */
export const GameAccessDtoSchema = z.object({
  userId: IdSchema,
  limited: z.boolean(),
  projectIds: z.array(IdSchema),
});
export type GameAccessDto = z.infer<typeof GameAccessDtoSchema>;

export const UpdateGameAccessSchema = z
  .object({
    limited: z.boolean(),
    /** The game teams the member is on; only used while limited. */
    projectIds: z.array(IdSchema).max(200),
  })
  .strict();
export type UpdateGameAccess = z.infer<typeof UpdateGameAccessSchema>;

/** Add or take a member off one game's team. */
export const UpdateGameTeamSchema = z.object({ userId: IdSchema, onTeam: z.boolean() }).strict();
export type UpdateGameTeam = z.infer<typeof UpdateGameTeamSchema>;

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

/** An invitation addressed to the signed-in member's own verified email ("Waiting for an invite?"). */
export const MyInvitationDtoSchema = z.object({
  id: IdSchema,
  orgName: z.string(),
  role: OrgRoleSchema,
  expiresAt: z.iso.datetime(),
});
export type MyInvitationDto = z.infer<typeof MyInvitationDtoSchema>;

export const MyInvitationParamsSchema = z.object({ invitationId: IdSchema }).strict();

export const AcceptInvitationRequestSchema = z
  .object({ token: z.string().min(20).max(200) })
  .strict();
export type AcceptInvitationRequest = z.infer<typeof AcceptInvitationRequestSchema>;

// ───────────── Invite links ─────────────

/** Roles a link may grant. Owners are never added by a link anyone can forward. */
export const InviteLinkRoleSchema = OrgRoleSchema.exclude(['OWNER']);

export const CreateInviteLinkRequestSchema = z
  .object({
    role: InviteLinkRoleSchema,
    /** Days until the link stops working. */
    expiresInDays: z.number().int().min(1).max(30).default(7),
    /** How many people may join through it; omit for no limit. */
    maxUses: z.number().int().min(1).max(500).nullable().default(null),
  })
  .strict();
export type CreateInviteLinkRequest = z.infer<typeof CreateInviteLinkRequestSchema>;

export const InviteLinkDtoSchema = z.object({
  id: IdSchema,
  role: OrgRoleSchema,
  expiresAt: z.iso.datetime(),
  maxUses: z.number().int().nullable(),
  uses: z.number().int(),
  revokedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type InviteLinkDto = z.infer<typeof InviteLinkDtoSchema>;

/** The full link is shown once; only its hash is stored. */
export const InviteLinkCreatedDtoSchema = z.object({ link: InviteLinkDtoSchema, url: z.url() });
export type InviteLinkCreatedDto = z.infer<typeof InviteLinkCreatedDtoSchema>;

export const InviteLinkParamsSchema = z.object({ orgId: IdSchema, linkId: IdSchema }).strict();

export const InviteLinkTokenRequestSchema = z
  .object({ token: z.string().min(20).max(200) })
  .strict();
export type InviteLinkTokenRequest = z.infer<typeof InviteLinkTokenRequestSchema>;

/** What a person sees before joining through a link. */
export const InviteLinkPreviewDtoSchema = z.object({
  orgName: z.string(),
  orgDescription: z.string().nullable(),
  role: OrgRoleSchema,
  expiresAt: z.iso.datetime(),
});
export type InviteLinkPreviewDto = z.infer<typeof InviteLinkPreviewDtoSchema>;
