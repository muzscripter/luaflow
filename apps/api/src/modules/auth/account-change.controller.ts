import type { RequestMeta } from '@luaflow/audit-log';
import {
  ChangeEmailRequestSchema,
  ChangePasswordRequestSchema,
  ConfirmEmailChangeRequestSchema,
  type ChangeEmailRequest,
  type ChangeEmailResponse,
  type ChangePasswordRequest,
  type ConfirmEmailChangeRequest,
  type ConfirmEmailChangeResponse,
} from '@luaflow/contracts';
import type { AccountChangeService } from '@luaflow/identity';
import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { ACCOUNT_CHANGE } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { authRateLimit } from './auth-rate-limit.js';

/** Changing the password or email of the signed-in account (Settings › Account). */
@Controller('auth')
export class AccountChangeController {
  constructor(@Inject(ACCOUNT_CHANGE) private readonly changes: AccountChangeService) {}

  /** Keeps this session and signs out every other one. */
  @Post('password/change')
  @HttpCode(204)
  @RouteConfig({ rateLimit: authRateLimit })
  async changePassword(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(ChangePasswordRequestSchema)) body: ChangePasswordRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    await this.changes.changePassword(
      {
        userId: auth.user.id,
        sessionId: auth.sessionId,
        currentPassword: body.currentPassword,
        newPassword: body.newPassword,
      },
      meta,
    );
  }

  /** Sends a confirmation link to the new address; the email changes only when it is opened. */
  @Post('email/change')
  @HttpCode(202)
  @RouteConfig({ rateLimit: authRateLimit })
  requestEmailChange(
    @Auth() auth: RequestAuth,
    @Body(new ZodValidationPipe(ChangeEmailRequestSchema)) body: ChangeEmailRequest,
    @Meta() meta: RequestMeta,
  ): Promise<ChangeEmailResponse> {
    return this.changes.requestEmailChange(
      {
        userId: auth.user.id,
        sessionId: auth.sessionId,
        newEmail: body.newEmail,
        password: body.password,
      },
      meta,
    );
  }

  /** Public: the link may be opened in a browser that is not signed in. The token is the proof. */
  @Public()
  @Post('email/change/confirm')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  confirmEmailChange(
    @Body(new ZodValidationPipe(ConfirmEmailChangeRequestSchema)) body: ConfirmEmailChangeRequest,
    @Meta() meta: RequestMeta,
  ): Promise<ConfirmEmailChangeResponse> {
    return this.changes.confirmEmailChange(body.token, meta);
  }
}
