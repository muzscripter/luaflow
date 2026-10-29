import type { RequestMeta } from '@luaflow/audit-log';
import type { AppConfig } from '@luaflow/config';
import {
  PasskeyIdParamsSchema,
  PasskeyLoginRequestSchema,
  PasskeyRegisterRequestSchema,
  type AuthResponse,
  type PasskeyLoginRequest,
  type PasskeyOptionsResponse,
  type PasskeyRegisterRequest,
  type PasskeySummary,
} from '@luaflow/contracts';
import { toUserDto, type PasskeyService } from '@luaflow/identity';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyReply } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { setSessionCookie } from '../../common/session-cookie.js';
import { CONFIG, PASSKEYS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { authRateLimit } from './auth-rate-limit.js';

/** Passkey sign-in, and adding or removing passkeys from settings. */
@Controller('auth/passkeys')
export class PasskeyController {
  constructor(
    @Inject(PASSKEYS) private readonly passkeys: PasskeyService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('login/options')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  loginOptions(): Promise<PasskeyOptionsResponse> {
    return this.passkeys.loginOptions();
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  async login(
    @Body(new ZodValidationPipe(PasskeyLoginRequestSchema)) body: PasskeyLoginRequest,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const issued = await this.passkeys.login(body, meta);
    setSessionCookie(reply, this.config, issued.token, issued.expiresAt);
    return { user: toUserDto(issued.user), csrfToken: issued.csrfToken };
  }

  @Get()
  list(@Auth() auth: RequestAuth): Promise<PasskeySummary[]> {
    return this.passkeys.list(auth.user.id);
  }

  @Post('register/options')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  registerOptions(@Auth() auth: RequestAuth): Promise<PasskeyOptionsResponse> {
    return this.passkeys.registrationOptions(auth.user);
  }

  @Post('register')
  @HttpCode(201)
  @RouteConfig({ rateLimit: authRateLimit })
  register(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(PasskeyRegisterRequestSchema)) body: PasskeyRegisterRequest,
    @Meta() meta: RequestMeta,
  ): Promise<PasskeySummary> {
    return this.passkeys.register(auth.user.id, body, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(PasskeyIdParamsSchema)) params: { id: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    await this.passkeys.remove(auth.user.id, params.id, meta);
  }
}
