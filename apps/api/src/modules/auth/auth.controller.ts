import type { RequestMeta } from '@luaflow/audit-log';
import type { AppConfig } from '@luaflow/config';
import {
  AcceptPoliciesRequestSchema,
  AccessRequestCreateSchema,
  type AccessRequestCreate,
  DeleteAccountRequestSchema,
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  MfaCodeRequestSchema,
  MfaDisableRequestSchema,
  MfaLoginRequestSchema,
  ResetPasswordRequestSchema,
  SessionParamsSchema,
  SignupRequestSchema,
  UpdateAiImprovementRequestSchema,
  VerifyEmailRequestSchema,
  type AcceptPoliciesRequest,
  type AiImprovementPrefsDto,
  type AuthResponse,
  type CurrentPoliciesDto,
  type DeleteAccountRequest,
  type ForgotPasswordRequest,
  type LoginChallengeConfig,
  type LoginRequest,
  type LoginResponse,
  type MfaCodeRequest,
  type MfaDisableRequest,
  type MfaEnrollment,
  type MfaLoginRequest,
  type MfaStatus,
  type PolicyAcceptanceStatusDto,
  type RecoveryCodes,
  type ResendVerificationResponse,
  type ResetPasswordRequest,
  type RevokeOtherSessionsResult,
  type SessionSummary,
  type MyReferralDto,
  type SignupMode,
  type SignupRequest,
  type UpdateAiImprovementRequest,
  type VerifyEmailRequest,
} from '@luaflow/contracts';
import {
  toUserDto,
  type AccountEmailService,
  type AccountErasureService,
  type IdentityService,
  type MfaService,
  type PolicyService,
} from '@luaflow/identity';
import type { AgentTokenService } from '@luaflow/mcp';
import type { Logger } from '@luaflow/observability';
import type { AccessService, PlatformOpsService, ReferralService } from '@luaflow/billing';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import {
  clearSessionCookie,
  setSessionCookie,
  setTrustedDeviceCookie,
  trustedDeviceCookieName,
} from '../../common/session-cookie.js';
import {
  ACCESS,
  ACCOUNT_EMAIL,
  AGENT_TOKENS,
  ACCOUNT_ERASURE,
  CONFIG,
  IDENTITY,
  LOGGER,
  MFA,
  PLATFORM_OPS,
  POLICIES,
  REFERRALS,
} from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { authRateLimit, signupRateLimit } from './auth-rate-limit.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(IDENTITY) private readonly identity: IdentityService,
    @Inject(POLICIES) private readonly policies: PolicyService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(ACCOUNT_EMAIL) private readonly accountEmail: AccountEmailService,
    @Inject(LOGGER) private readonly logger: Logger,
    @Inject(MFA) private readonly mfa: MfaService,
    @Inject(ACCESS) private readonly access: AccessService,
    @Inject(REFERRALS) private readonly referrals: ReferralService,
    @Inject(PLATFORM_OPS) private readonly ops: PlatformOpsService,
    @Inject(ACCOUNT_ERASURE) private readonly erasure: AccountErasureService,
    @Inject(AGENT_TOKENS) private readonly agentTokens: AgentTokenService,
  ) {}

  /**
   * Joins the beta waitlist. Always answers 202 with the same body, whether the email is new,
   * already waiting or already registered, so it can't be used to look up accounts.
   */
  @Public()
  @Post('access-request')
  @HttpCode(202)
  @RouteConfig({ rateLimit: authRateLimit })
  async requestAccess(
    @Body(new ZodValidationPipe(AccessRequestCreateSchema)) body: AccessRequestCreate,
  ): Promise<{ status: 'received' }> {
    await this.ops.requestAccess(body);
    return { status: 'received' };
  }

  /** Lets the sign-up page ask for an invite code only when one is needed. */
  @Public()
  @Get('signup-mode')
  async signupMode(): Promise<SignupMode> {
    return { inviteOnly: await this.access.inviteOnly() };
  }

  /** Current Terms of Service and Data Use Policy (with a banner only while one is a draft). */
  @Public()
  @Get('policies/current')
  currentPolicies(): Promise<CurrentPoliciesDto> {
    return this.policies.current();
  }

  @Get('policies/status')
  policyStatus(@Auth() auth: RequestAuth): Promise<PolicyAcceptanceStatusDto> {
    return this.policies.status(auth.user.id);
  }

  @Post('policies/accept')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  acceptPolicies(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(AcceptPoliciesRequestSchema)) body: AcceptPoliciesRequest,
    @Meta() meta: RequestMeta,
  ): Promise<PolicyAcceptanceStatusDto> {
    return this.policies.accept(auth.user.id, body, meta);
  }

  @Get('ai-improvement')
  aiImprovement(@Auth() auth: RequestAuth): Promise<AiImprovementPrefsDto> {
    return this.policies.aiImprovementPrefs(auth.user.id);
  }

  @Patch('ai-improvement')
  @HttpCode(200)
  updateAiImprovement(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(UpdateAiImprovementRequestSchema)) body: UpdateAiImprovementRequest,
    @Meta() meta: RequestMeta,
  ): Promise<AiImprovementPrefsDto> {
    return this.policies.setAiImprovementOptIn(auth.user.id, body.optedIn, meta);
  }

  @Get('referral')
  referral(@Auth() auth: RequestAuth): Promise<MyReferralDto> {
    return this.referrals.mine(auth.user.id);
  }

  @Post('referral')
  @RouteConfig({ rateLimit: authRateLimit })
  createReferral(@Auth() auth: RequestAuth): Promise<MyReferralDto> {
    return this.referrals.ensureCode(auth.user.id);
  }

  @Public()
  @Post('signup')
  @RouteConfig({ rateLimit: signupRateLimit })
  async signup(
    @Body(new ZodValidationPipe(SignupRequestSchema)) body: SignupRequest,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const issued = await this.identity.signup(body, meta);
    setSessionCookie(reply, this.config, issued.token, issued.expiresAt);
    // Not awaited: signup should not wait on email delivery.
    this.accountEmail
      .sendVerification(issued.user, meta)
      .catch((error: unknown) => this.logger.error({ err: error }, 'verification email failed'));
    void reply.status(201);
    return { user: toUserDto(issued.user), csrfToken: issued.csrfToken };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Meta() meta: RequestMeta,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponse> {
    const device = request.cookies[trustedDeviceCookieName(this.config)];
    const result = await this.identity.login(body, meta, device);
    if ('mfaRequired' in result) {
      // No cookie yet: the challenge token only buys a chance to enter a code.
      return {
        mfaRequired: true,
        challengeToken: result.challengeToken,
        expiresAt: result.expiresAt.toISOString(),
      };
    }
    setSessionCookie(reply, this.config, result.token, result.expiresAt);
    await this.rememberDevice(result.user.id, device, reply);
    return { user: toUserDto(result.user), csrfToken: result.csrfToken };
  }

  /** The Turnstile site key the login page shows when the API asks for a human check. */
  @Public()
  @Get('login/challenge')
  loginChallenge(): LoginChallengeConfig {
    return { siteKey: this.config.loginGate.turnstile?.siteKey ?? null };
  }

  private async rememberDevice(
    userId: string,
    current: string | undefined,
    reply: FastifyReply,
  ): Promise<void> {
    const issued = await this.identity.rememberDevice(userId, current);
    if (issued) setTrustedDeviceCookie(reply, this.config, issued.token, issued.expiresAt);
  }

  @Public()
  @Post('mfa/login')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  async mfaLogin(
    @Body(new ZodValidationPipe(MfaLoginRequestSchema)) body: MfaLoginRequest,
    @Meta() meta: RequestMeta,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const issued = await this.identity.completeMfaLogin(body.challengeToken, body.code, meta);
    setSessionCookie(reply, this.config, issued.token, issued.expiresAt);
    await this.rememberDevice(
      issued.user.id,
      request.cookies[trustedDeviceCookieName(this.config)],
      reply,
    );
    return { user: toUserDto(issued.user), csrfToken: issued.csrfToken };
  }

  @Get('mfa')
  async mfaStatus(@Auth() auth: RequestAuth): Promise<MfaStatus> {
    return this.mfa.status(auth.user.id);
  }

  @Post('mfa/setup')
  @HttpCode(201)
  @RouteConfig({ rateLimit: authRateLimit })
  async mfaSetup(@Auth() auth: RequestAuth): Promise<MfaEnrollment> {
    return this.mfa.beginEnrollment(auth.user.id, auth.user.email);
  }

  @Post('mfa/confirm')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  async mfaConfirm(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(MfaCodeRequestSchema)) body: MfaCodeRequest,
    @Meta() meta: RequestMeta,
  ): Promise<RecoveryCodes> {
    const recoveryCodes = await this.mfa.confirmEnrollment(
      auth.user.id,
      auth.sessionId,
      body.code,
      meta,
    );
    return { recoveryCodes };
  }

  @Post('mfa/disable')
  @HttpCode(204)
  @RouteConfig({ rateLimit: authRateLimit })
  async mfaDisable(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(MfaDisableRequestSchema)) body: MfaDisableRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    await this.mfa.disable(auth.user.id, body.password, body.code, meta);
  }

  @Post('mfa/recovery-codes')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  async mfaRecoveryCodes(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(MfaCodeRequestSchema)) body: MfaCodeRequest,
    @Meta() meta: RequestMeta,
  ): Promise<RecoveryCodes> {
    return { recoveryCodes: await this.mfa.regenerateRecoveryCodes(auth.user.id, body.code, meta) };
  }

  @Post('account/deletion')
  @HttpCode(204)
  @RouteConfig({ rateLimit: authRateLimit })
  async deleteAccount(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(DeleteAccountRequestSchema)) body: DeleteAccountRequest,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.erasure.erase({
      userId: auth.user.id,
      confirmEmail: body.confirmEmail,
      password: body.password,
      actorUserId: auth.user.id,
      mode: 'self',
      request: meta,
    });
    clearSessionCookie(reply, this.config);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Auth() auth: RequestAuth,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.identity.logout(auth.user.id, auth.sessionId, meta);
    clearSessionCookie(reply, this.config);
  }

  @Get('me')
  async me(@Auth() auth: RequestAuth): Promise<AuthResponse> {
    // Only decides whether the admin link shows; every admin route re-checks email and MFA.
    const platformAdmin =
      auth.user.emailVerifiedAt !== null &&
      this.config.platformAdmins.includes(auth.user.email.toLowerCase());
    const [mfaEnabled, privilegedMfaRequired, needsPolicyAcceptance] = await Promise.all([
      this.mfa.isEnabled(auth.user.id),
      this.mfa.holdsPrivilegedRole(auth.user.id),
      this.policies.needsAcceptance(auth.user.id),
    ]);
    return {
      user: toUserDto(auth.user),
      csrfToken: auth.csrfToken,
      platformAdmin,
      emailDelivery: this.config.mail.smtpUrl !== undefined || !this.config.isProduction,
      mfaEnabled,
      privilegedMfaRequired,
      privilegedMfaEnforced: this.config.mfaRequirePrivileged,
      needsPolicyAcceptance,
    };
  }

  @Get('sessions')
  async sessions(@Auth() auth: RequestAuth): Promise<{ items: SessionSummary[] }> {
    return { items: await this.identity.listSessions(auth.user.id, auth.sessionId) };
  }

  /**
   * "Sign out everywhere else": other browsers and every `shiplua` CLI sign-in of this person.
   * This browser stays signed in. Cookie sessions only, like every non-public route, so a CLI,
   * plugin or AI tool token can't call it.
   */
  @Post('sessions/revoke-others')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  async revokeOtherSessions(
    @Auth() auth: RequestAuth,
    @Meta() meta: RequestMeta,
  ): Promise<RevokeOtherSessionsResult> {
    const sessions = await this.identity.revokeOtherSessions(auth.user.id, auth.sessionId, meta);
    const cliTokens = await this.agentTokens.revokeCliTokens(auth.user.id, meta);
    return { sessions, cliTokens };
  }

  @Delete('sessions/:sessionId')
  @HttpCode(204)
  async revokeSession(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(SessionParamsSchema)) params: { sessionId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    await this.identity.revokeSession(auth.user.id, params.sessionId, meta);
  }

  @Post('email/resend')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  async resendVerification(
    @Auth() auth: RequestAuth,
    @Meta() meta: RequestMeta,
  ): Promise<ResendVerificationResponse> {
    return this.accountEmail.sendVerification(auth.user, meta);
  }

  @Public()
  @Post('email/verify')
  @HttpCode(204)
  @RouteConfig({ rateLimit: authRateLimit })
  async verifyEmail(
    @Body(new ZodValidationPipe(VerifyEmailRequestSchema)) body: VerifyEmailRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    await this.accountEmail.verifyEmail(body.token, meta);
  }

  @Public()
  @Post('password/forgot')
  @HttpCode(202)
  @RouteConfig({ rateLimit: authRateLimit })
  async forgotPassword(
    @Body(new ZodValidationPipe(ForgotPasswordRequestSchema)) body: ForgotPasswordRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    await this.accountEmail.requestPasswordReset(body.email, meta);
  }

  @Public()
  @Post('password/reset')
  @HttpCode(204)
  @RouteConfig({ rateLimit: authRateLimit })
  async resetPassword(
    @Body(new ZodValidationPipe(ResetPasswordRequestSchema)) body: ResetPasswordRequest,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.accountEmail.resetPassword(body.token, body.password, meta);
    // Every session was revoked, including any on this browser.
    clearSessionCookie(reply, this.config);
  }
}
