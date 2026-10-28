import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── Platform admin (the ShipLua team) ─────────────

const ReasonSchema = z
  .string()
  .trim()
  .min(8, 'Say why in a few words; it goes in the audit log')
  .max(200);

export const AdminSearchQuerySchema = z
  .object({ q: z.string().trim().max(100).default('') })
  .strict();
export type AdminSearchQuery = z.infer<typeof AdminSearchQuerySchema>;

export const AdminIdParamsSchema = z.object({ id: IdSchema }).strict();

export const AdminSuspendRequestSchema = z
  .object({ suspended: z.boolean(), reason: ReasonSchema })
  .strict();
export type AdminSuspendRequest = z.infer<typeof AdminSuspendRequestSchema>;

export const AdminGrantCreditsRequestSchema = z
  .object({
    amount: z.number().int().min(1).max(100_000),
    reason: ReasonSchema,
    confirmSlug: z.string().trim().min(1).max(48),
  })
  .strict();
export type AdminGrantCreditsRequest = z.infer<typeof AdminGrantCreditsRequestSchema>;

/** Gives a studio a plan without a subscription; plan null takes a given plan away. */
export const AdminCompPlanRequestSchema = z
  .object({
    plan: z.enum(['CREATOR', 'STUDIO', 'STUDIO_PRO']).nullable(),
    months: z.number().int().min(1).max(24),
    reason: ReasonSchema,
    confirmSlug: z.string().trim().min(1).max(48),
  })
  .strict();
export type AdminCompPlanRequest = z.infer<typeof AdminCompPlanRequestSchema>;

export const AdminFreezeRequestSchema = z
  .object({
    frozen: z.boolean(),
    reason: ReasonSchema,
    confirmSlug: z.string().trim().min(1).max(48),
  })
  .strict();
export type AdminFreezeRequest = z.infer<typeof AdminFreezeRequestSchema>;

export const AdminHostedAiRequestSchema = z
  .object({ enabled: z.boolean(), reason: ReasonSchema })
  .strict();
export type AdminHostedAiRequest = z.infer<typeof AdminHostedAiRequestSchema>;

export const AdminCreateBetaCodeRequestSchema = z
  .object({
    label: z.string().trim().min(2).max(100),
    credits: z.number().int().min(1).max(10_000),
    maxUses: z.number().int().min(1).max(1_000),
    expiresInDays: z.number().int().min(1).max(365).nullable(),
  })
  .strict();
export type AdminCreateBetaCodeRequest = z.infer<typeof AdminCreateBetaCodeRequestSchema>;

const ConfirmSlugSchema = z.string().trim().min(1).max(48);

export const AdminMemberParamsSchema = z.object({ id: IdSchema, membershipId: IdSchema }).strict();

export const AdminRemoveMemberRequestSchema = z
  .object({ reason: ReasonSchema, confirmSlug: ConfirmSlugSchema })
  .strict();
export type AdminRemoveMemberRequest = z.infer<typeof AdminRemoveMemberRequestSchema>;

export const AdminCancelSubscriptionRequestSchema = z
  .object({ atPeriodEnd: z.boolean(), reason: ReasonSchema, confirmSlug: ConfirmSlugSchema })
  .strict();
export type AdminCancelSubscriptionRequest = z.infer<typeof AdminCancelSubscriptionRequestSchema>;

export const AdminRefundRequestSchema = z
  .object({
    paymentId: z.string().regex(/^pi_[A-Za-z0-9]{8,60}$/, 'Not a Stripe payment id'),
    /** Null refunds whatever is left of the payment. */
    amountCents: z.number().int().min(1).max(1_000_000).nullable(),
    reason: ReasonSchema,
    confirmSlug: ConfirmSlugSchema,
  })
  .strict();
export type AdminRefundRequest = z.infer<typeof AdminRefundRequestSchema>;

export const AdminInviteOnlyRequestSchema = z
  .object({ enabled: z.boolean(), reason: ReasonSchema })
  .strict();
export type AdminInviteOnlyRequest = z.infer<typeof AdminInviteOnlyRequestSchema>;

export const AdminCreateAccessInviteRequestSchema = z
  .object({
    label: z.string().trim().min(2).max(100),
    /** When given, only this email can use the invite, once. */
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(320)
      .transform((value) => (value === '' ? null : value))
      .pipe(z.email('Enter a valid email').nullable())
      .nullable(),
    maxUses: z.number().int().min(1).max(500),
    expiresInDays: z.number().int().min(1).max(365).nullable(),
  })
  .strict();
export type AdminCreateAccessInviteRequest = z.infer<typeof AdminCreateAccessInviteRequestSchema>;

export const AdminReferralCodeRequestSchema = z
  .object({ disabled: z.boolean(), reason: ReasonSchema })
  .strict();
export type AdminReferralCodeRequest = z.infer<typeof AdminReferralCodeRequestSchema>;

export const AdminRejectReferralRequestSchema = z.object({ reason: ReasonSchema }).strict();
export type AdminRejectReferralRequest = z.infer<typeof AdminRejectReferralRequestSchema>;

export const AdminBanKindSchema = z.enum(['account', 'ip', 'fingerprint']);
export type AdminBanKind = z.infer<typeof AdminBanKindSchema>;

export const AdminBanRequestSchema = z
  .object({
    kind: AdminBanKindSchema,
    reason: ReasonSchema,
    /** An extra IP to ban, along with addresses seen on this person's recent sessions. */
    ip: z.string().trim().min(3).max(64).optional(),
  })
  .strict();
export type AdminBanRequest = z.infer<typeof AdminBanRequestSchema>;

export const AdminUnbanRequestSchema = z
  .object({ kind: AdminBanKindSchema, reason: ReasonSchema })
  .strict();
export type AdminUnbanRequest = z.infer<typeof AdminUnbanRequestSchema>;

export const AdminKickRequestSchema = z.object({ reason: ReasonSchema }).strict();
export type AdminKickRequest = z.infer<typeof AdminKickRequestSchema>;

export const AdminDeleteUserRequestSchema = z.object({ reason: ReasonSchema }).strict();
export type AdminDeleteUserRequest = z.infer<typeof AdminDeleteUserRequestSchema>;

export const AdminMessageRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(140),
    body: z.string().trim().min(1).max(2000),
    reason: ReasonSchema,
  })
  .strict();
export type AdminMessageRequest = z.infer<typeof AdminMessageRequestSchema>;

/** Removes a complimentary plan. Does not call Stripe or charge anyone. */
export const AdminResetPlanRequestSchema = z
  .object({ reason: ReasonSchema, confirmSlug: ConfirmSlugSchema })
  .strict();
export type AdminResetPlanRequest = z.infer<typeof AdminResetPlanRequestSchema>;
