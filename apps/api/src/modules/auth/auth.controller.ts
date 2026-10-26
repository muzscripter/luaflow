import type { RequestMeta } from '@luaflow/audit-log';
import type { AppConfig } from '@luaflow/config';
import {
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  ResetPasswordRequestSchema,
  SessionParamsSchema,
  SignupRequestSchema,
  VerifyEmailRequestSchema,
  type AuthResponse,
  type ForgotPasswordRequest,
  type LoginRequest,
  type ResetPasswordRequest,
  type SessionSummary,
  type SignupRequest,
  type VerifyEmailRequest,
} from '@luaflow/contracts';
import { toUserDto, type AccountEmailService, type IdentityService } from '@luaflow/identity';
import type { Logger } from '@luaflow/observability';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { clearSessionCookie, setSessionCookie } from '../../common/session-cookie.js';
import { ACCOUNT_EMAIL, CONFIG, IDENTITY, LOGGER } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { authRateLimit } from './auth-rate-limit.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(IDENTITY) private readonly identity: IdentityService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(ACCOUNT_EMAIL) private readonly accountEmail: AccountEmailService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  @Public()
  @Post('signup')
  @RouteConfig({ rateLimit: authRateLimit })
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
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const issued = await this.identity.login(body, meta);
    setSessionCookie(reply, this.config, issued.token, issued.expiresAt);
    return { user: toUserDto(issued.user), csrfToken: issued.csrfToken };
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
  me(@Auth() auth: RequestAuth): AuthResponse {
    return { user: toUserDto(auth.user), csrfToken: auth.csrfToken };
  }

  @Get('sessions')
  async sessions(@Auth() auth: RequestAuth): Promise<{ items: SessionSummary[] }> {
    return { items: await this.identity.listSessions(auth.user.id, auth.sessionId) };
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
  @HttpCode(202)
  @RouteConfig({ rateLimit: authRateLimit })
  async resendVerification(@Auth() auth: RequestAuth, @Meta() meta: RequestMeta): Promise<void> {
    await this.accountEmail.sendVerification(auth.user, meta);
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
