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

/** Login answer when the account has two-step sign-in: no session yet, only a challenge. */
export const MfaChallengeResponseSchema = z.object({
  mfaRequired: z.literal(true),
  challengeToken: z.string(),
  expiresAt: z.iso.datetime(),
});
export type MfaChallengeResponse = z.infer<typeof MfaChallengeResponseSchema>;
export type LoginResponse = AuthResponse | MfaChallengeResponse;

/** A 6-digit authenticator code, or a recovery code like `abcde-fghjk`. */
const SecondFactorCodeSchema = z.string().trim().min(6).max(16);

export const MfaLoginRequestSchema = z
  .object({ challengeToken: z.string().min(20).max(200), code: SecondFactorCodeSchema })
  .strict();
export type MfaLoginRequest = z.infer<typeof MfaLoginRequestSchema>;

export const MfaCodeRequestSchema = z.object({ code: SecondFactorCodeSchema }).strict();
export type MfaCodeRequest = z.infer<typeof MfaCodeRequestSchema>;

export const MfaDisableRequestSchema = z
  .object({ password: PasswordInputSchema, code: SecondFactorCodeSchema })
  .strict();
export type MfaDisableRequest = z.infer<typeof MfaDisableRequestSchema>;

export const MfaStatusSchema = z.object({
  enabled: z.boolean(),
  enabledAt: z.iso.datetime().nullable(),
  recoveryCodesRemaining: z.number().int(),
  /** False when the server has no key service to protect authenticator secrets. */
  available: z.boolean(),
});
export type MfaStatus = z.infer<typeof MfaStatusSchema>;

export const MfaEnrollmentSchema = z.object({ secret: z.string(), uri: z.string() });
export type MfaEnrollment = z.infer<typeof MfaEnrollmentSchema>;

export const RecoveryCodesSchema = z.object({ recoveryCodes: z.array(z.string()) });
export type RecoveryCodes = z.infer<typeof RecoveryCodesSchema>;
