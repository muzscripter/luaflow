import { z } from 'zod';
import { DisplayNameSchema, EmailSchema, IdSchema } from './common.js';

// Length bounds only; strength rules are enforced server-side by @luaflow/security.
const PasswordInputSchema = z.string().min(1).max(128);

/** Blank means none; the server checks the code itself. */
export const AccessCodeSchema = z
  .string()
  .trim()
  .max(40, 'Check the code and try again')
  .transform((value) => (value === '' ? undefined : value));

export const SignupModeSchema = z.object({ inviteOnly: z.boolean() });
export type SignupMode = z.infer<typeof SignupModeSchema>;

/** Asking to join the beta without an invite. The answer never says whether the email exists. */
export const AccessRequestCreateSchema = z
  .object({
    email: EmailSchema,
    name: DisplayNameSchema,
    note: z.string().trim().max(500).optional(),
  })
  .strict();
export type AccessRequestCreate = z.infer<typeof AccessRequestCreateSchema>;

export const SignupRequestSchema = z
  .object({
    email: EmailSchema,
    password: PasswordInputSchema,
    displayName: DisplayNameSchema,
    /** An invite or referral code; required while sign-up is invite-only. */
    accessCode: AccessCodeSchema.optional(),
    /** Current Terms of Service version the member accepts (from GET /auth/policies/current). */
    termsVersion: z.string().trim().min(1).max(32),
    /** Current Data Use Policy version the member accepts. */
    dataUseVersion: z.string().trim().min(1).max(32),
    /** The member confirms they are 13 or older (with a guardian's permission if under 18). */
    ageConfirmed: z.literal(true, { error: 'Confirm you are 13 or older to continue.' }),
  })
  .strict();
export type SignupRequest = z.infer<typeof SignupRequestSchema>;

/** Self-serve account deletion. Password is required when the account has one. */
export const DeleteAccountRequestSchema = z
  .object({
    confirmEmail: EmailSchema,
    password: PasswordInputSchema.optional(),
  })
  .strict();
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequestSchema>;

export const LoginRequestSchema = z
  .object({
    email: EmailSchema,
    password: PasswordInputSchema,
    /** Cloudflare Turnstile token, sent only after the API answered `challenge_required`. */
    humanCheckToken: z.string().min(1).max(2048).optional(),
  })
  .strict();
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserDtoSchema = z.object({
  id: IdSchema,
  email: z.string(),
  displayName: z.string(),
  username: z.string().nullable(),
  emailVerified: z.boolean(),
  createdAt: z.iso.datetime(),
  /** First-run answers; null until the member fills in "Let's get to know you". */
  jobRole: z.string().nullable(),
  startWith: z.string().nullable(),
  productNews: z.boolean(),
  onboarded: z.boolean(),
  /** Separate from ToS: member opted in to AI-improvement data use. Default false. */
  aiImprovementOptIn: z.boolean(),
});
export type UserDto = z.infer<typeof UserDtoSchema>;

export const AuthResponseSchema = z.object({
  user: UserDtoSchema,
  csrfToken: z.string(),
  /** On /auth/me only: the email is on the shipLua team list, so the admin link is shown. */
  platformAdmin: z.boolean().optional(),
  /** On /auth/me only: false when this server has no email provider, so links can't be sent. */
  emailDelivery: z.boolean().optional(),
  /** On /auth/me only: authenticator two-step is confirmed for this account. */
  mfaEnabled: z.boolean().optional(),
  /**
   * On /auth/me only: this person is OWNER or ADMIN of at least one studio, so two-step is
   * required before privileged workspace actions. Named apart from login's `mfaRequired`.
   */
  privilegedMfaRequired: z.boolean().optional(),
  /**
   * On /auth/me only: this server blocks studio data for owners and admins until two-step is on
   * (their requests fail with `mfa_required`), so the web app can skip those calls.
   */
  privilegedMfaEnforced: z.boolean().optional(),
  /**
   * On /auth/me only: true when Terms or Data Use Policy version changed since last acceptance.
   * The app should send the member to re-accept before normal use.
   */
  needsPolicyAcceptance: z.boolean().optional(),
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const ResendVerificationResponseSchema = z.object({
  status: z.enum(['sent', 'already_verified', 'recently_sent']),
  validForSeconds: z.number().int().optional(),
  retryAfterSeconds: z.number().int().optional(),
});
export type ResendVerificationResponse = z.infer<typeof ResendVerificationResponseSchema>;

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

/** "Sign out everywhere else": what was signed out. The current browser always stays signed in. */
export const RevokeOtherSessionsResultSchema = z.object({
  sessions: z.number().int().nonnegative(),
  cliTokens: z.number().int().nonnegative(),
});
export type RevokeOtherSessionsResult = z.infer<typeof RevokeOtherSessionsResultSchema>;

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

/** Changing the password while signed in: the current one is always required. */
export const ChangePasswordRequestSchema = z
  .object({ currentPassword: PasswordInputSchema, newPassword: PasswordInputSchema })
  .strict();
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

/** Accounts with a password must give it; Roblox-only accounts have none to give. */
export const ChangeEmailRequestSchema = z
  .object({ newEmail: EmailSchema, password: PasswordInputSchema.optional() })
  .strict();
export type ChangeEmailRequest = z.infer<typeof ChangeEmailRequestSchema>;

export const ChangeEmailResponseSchema = z.object({ validForSeconds: z.number().int() }).strict();
export type ChangeEmailResponse = z.infer<typeof ChangeEmailResponseSchema>;

export const ConfirmEmailChangeRequestSchema = z.object({ token: EmailTokenSchema }).strict();
export type ConfirmEmailChangeRequest = z.infer<typeof ConfirmEmailChangeRequestSchema>;

export const ConfirmEmailChangeResponseSchema = z.object({ email: z.string() }).strict();
export type ConfirmEmailChangeResponse = z.infer<typeof ConfirmEmailChangeResponseSchema>;

/** A pending two-step sign-in must be finished within this time, or it starts over. */
export const MFA_CHALLENGE_TTL_MS = 3 * 60_000;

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
  /**
   * True when setup was started (secret stored) but not confirmed with a code yet.
   * The UI must not call this "on" — only `enabled` means two-step is active.
   */
  pendingSetup: z.boolean(),
});
export type MfaStatus = z.infer<typeof MfaStatusSchema>;

export const MfaEnrollmentSchema = z.object({ secret: z.string(), uri: z.string() });
export type MfaEnrollment = z.infer<typeof MfaEnrollmentSchema>;

export const RecoveryCodesSchema = z.object({ recoveryCodes: z.array(z.string()) });
export type RecoveryCodes = z.infer<typeof RecoveryCodesSchema>;

// ───────────── Sign in with Roblox ─────────────

export const IdentityProviderSchema = z.enum(['roblox']);
export type IdentityProviderId = z.infer<typeof IdentityProviderSchema>;

export const IdentityProviderParamsSchema = z.object({ provider: IdentityProviderSchema }).strict();

/** Which sign-in buttons to show. A provider is listed only when its OAuth client is configured. */
export const AuthProvidersResponseSchema = z.object({
  providers: z.array(IdentityProviderSchema),
});
export type AuthProvidersResponse = z.infer<typeof AuthProvidersResponseSchema>;

/** Relative in-app path to land on after signing in. Anything else falls back to /app. */
export const NextPathSchema = z
  .string()
  .max(256)
  .regex(/^\/(?!\/)[\w\-./?=&%#]*$/)
  .catch('/app');

export const OAuthStartQuerySchema = z.object({ next: NextPathSchema.optional() });

export const SignInCallbackQuerySchema = z.object({
  code: z.string().min(1).max(2048).optional(),
  state: z.string().min(1).max(256).optional(),
  error: z.string().max(200).optional(),
});

export const OAuthLinkResponseSchema = z.object({ url: z.url() });
export type OAuthLinkResponse = z.infer<typeof OAuthLinkResponseSchema>;

/** Roblox does not share an email, so a first Roblox sign-in asks for one before creating the account. */
export const FinishSignupRequestSchema = z
  .object({
    email: EmailSchema,
    displayName: DisplayNameSchema,
    accessCode: AccessCodeSchema.optional(),
    termsVersion: z.string().trim().min(1).max(32),
    dataUseVersion: z.string().trim().min(1).max(32),
    /** The member confirms they are 13 or older (with a guardian's permission if under 18). */
    ageConfirmed: z.literal(true, { error: 'Confirm you are 13 or older to continue.' }),
  })
  .strict();
export type FinishSignupRequest = z.infer<typeof FinishSignupRequestSchema>;

export const PendingSignupSchema = z.object({
  provider: IdentityProviderSchema,
  /** Roblox username, to prefill the name field. */
  suggestedName: z.string().nullable(),
});
export type PendingSignup = z.infer<typeof PendingSignupSchema>;

export const LinkedIdentitySchema = z.object({
  provider: IdentityProviderSchema,
  label: z.string().nullable(),
  /** The provider's id for the person (the Roblox user id). The signed-in user's own data. */
  subject: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});
export type LinkedIdentity = z.infer<typeof LinkedIdentitySchema>;

export const SignInMethodsSchema = z.object({
  hasPassword: z.boolean(),
  identities: z.array(LinkedIdentitySchema),
  available: z.array(IdentityProviderSchema),
});
export type SignInMethods = z.infer<typeof SignInMethodsSchema>;

/** Error codes the OAuth callback puts on /login?error=… */
export const OAUTH_ERRORS = {
  oauth_failed: 'Signing in did not finish. Try again.',
  oauth_cancelled: 'Sign-in was cancelled.',
  account_exists:
    'An account with this email already exists. Log in with your password, then connect this sign-in method from Account settings.',
  identity_in_use: 'That account is already connected to a different shipLua user.',
  provider_already_linked:
    'Your shipLua account already has a Roblox account for sign-in. Disconnect it first if you want to switch to another one.',
  account_unavailable: 'This account cannot sign in right now.',
  signup_expired: 'That sign-up took too long. Start again.',
} as const;
export type OAuthErrorCode = keyof typeof OAUTH_ERRORS;

// ───────────── Passkeys (WebAuthn) ─────────────

/**
 * The browser's credential as `@simplewebauthn/browser` serializes it. The inner fields are
 * checked by the WebAuthn verifier, so only the outer shape and size are limited here.
 */
const PasskeyCredentialSchema = z.looseObject({
  id: z.string().min(1).max(1024),
  rawId: z.string().min(1).max(1024),
  type: z.literal('public-key'),
  response: z.record(z.string(), z.unknown()),
  clientExtensionResults: z.record(z.string(), z.unknown()),
});

export const PasskeyOptionsResponseSchema = z.object({
  challengeId: z.uuid(),
  /** PublicKeyCredentialCreationOptionsJSON or PublicKeyCredentialRequestOptionsJSON. */
  options: z.record(z.string(), z.unknown()),
});
export type PasskeyOptionsResponse = z.infer<typeof PasskeyOptionsResponseSchema>;

export const PasskeyRegisterRequestSchema = z
  .object({
    challengeId: z.uuid(),
    name: z.string().trim().min(1).max(100),
    credential: PasskeyCredentialSchema,
  })
  .strict();
export type PasskeyRegisterRequest = z.infer<typeof PasskeyRegisterRequestSchema>;

export const PasskeyLoginRequestSchema = z
  .object({ challengeId: z.uuid(), credential: PasskeyCredentialSchema })
  .strict();
export type PasskeyLoginRequest = z.infer<typeof PasskeyLoginRequestSchema>;

export const PasskeySummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});
export type PasskeySummary = z.infer<typeof PasskeySummarySchema>;

export const PasskeyIdParamsSchema = z.object({ id: z.uuid() }).strict();

/** Public: the Turnstile site key the login page renders when a sign-in needs a human check. */
export const LoginChallengeConfigSchema = z.object({ siteKey: z.string().nullable() });
export type LoginChallengeConfig = z.infer<typeof LoginChallengeConfigSchema>;
