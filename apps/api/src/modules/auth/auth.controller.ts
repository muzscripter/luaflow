import type { RequestMeta } from '@luaflow/audit-log';
import type { AppConfig } from '@luaflow/config';
import {
  LoginRequestSchema,
  SessionParamsSchema,
  SignupRequestSchema,
  type AuthResponse,
  type LoginRequest,
  type SessionSummary,
  type SignupRequest,
} from '@luaflow/contracts';
import { toUserDto, type IdentityService } from '@luaflow/identity';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { clearSessionCookie, setSessionCookie } from '../../common/session-cookie.js';
import { CONFIG, IDENTITY } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { authRateLimit } from './auth-rate-limit.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(IDENTITY) private readonly identity: IdentityService,
    @Inject(CONFIG) private readonly config: AppConfig,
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
}
