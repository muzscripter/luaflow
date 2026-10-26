import { z } from 'zod';

export const IdSchema = z.uuid();

export const OrgRoleSchema = z.enum([
  'OWNER',
  'ADMIN',
  'PROJECT_MANAGER',
  'DEVELOPER',
  'ANALYST',
  'VIEWER',
]);
export type OrgRoleDto = z.infer<typeof OrgRoleSchema>;

/** Trimmed, lowercased email. Max 320 per RFC 5321 limits. */
export const EmailSchema = z
  .string()
  .trim()
  .max(320)
  .pipe(z.email())
  .transform((value) => value.toLowerCase());

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  // No control characters; keeps names safe to show in UI and logs.
  .regex(/^[^\p{Cc}]+$/u, 'Display name contains invalid characters');

export const PaginationQuerySchema = z
  .object({
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

export const OrgParamsSchema = z.object({ orgId: IdSchema }).strict();
