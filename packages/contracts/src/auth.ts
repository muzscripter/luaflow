import { z } from 'zod';
import { DisplayNameSchema, EmailSchema, IdSchema } from './common.js';

// Length bounds only; strength rules are enforced server-side by @luaflow/security.
const PasswordInputSchema = z.string().min(1).max(128);

export const SignupRequestSchema = z
  .object({
    email: EmailSchema,
    password: PasswordInputSchema,
    displayName: DisplayNameSchema,
  })
  .strict();
export type SignupRequest = z.infer<typeof SignupRequestSchema>;

export const LoginRequestSchema = z
  .object({
    email: EmailSchema,
    password: PasswordInputSchema,
  })
  .strict();
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserDtoSchema = z.object({
  id: IdSchema,
  email: z.string(),
  displayName: z.string(),
  emailVerified: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type UserDto = z.infer<typeof UserDtoSchema>;

export const AuthResponseSchema = z.object({
  user: UserDtoSchema,
  csrfToken: z.string(),
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const SessionSummarySchema = z.object({
  id: IdSchema,
  current: z.boolean(),
  createdAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
});
export type SessionSummary = z.infer<typeof SessionSummarySchema>;

export const SessionParamsSchema = z.object({ sessionId: IdSchema }).strict();

/** One-time tokens from email links (verification, password reset). */
const EmailTokenSchema = z.string().min(20).max(200);

export const VerifyEmailRequestSchema = z.object({ token: EmailTokenSchema }).strict();
export type VerifyEmailRequest = z.infer<typeof VerifyEmailRequestSchema>;

export const ForgotPasswordRequestSchema = z.object({ email: EmailSchema }).strict();
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

export const ResetPasswordRequestSchema = z
  .object({ token: EmailTokenSchema, password: PasswordInputSchema })
  .strict();
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;
