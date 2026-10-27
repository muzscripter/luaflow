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
