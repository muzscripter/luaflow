import type { RequestMeta } from '@luaflow/audit-log';
import type { AppConfig } from '@luaflow/config';
import {
  AppError,
  FinishSignupRequestSchema,
  IdentityProviderParamsSchema,
  NextPathSchema,
  SignInCallbackQuerySchema,
  OAuthStartQuerySchema,
  type AuthProvidersResponse,
  type AuthResponse,
  type FinishSignupRequest,
  type IdentityProviderId,
  type OAuthLinkResponse,
  type PendingSignup,
  type SignInMethods,
} from '@luaflow/contracts';
import {
  SocialSignInError,
  toUserDto,
  type AccountEmailService,
  type SocialSignInService,
} from '@luaflow/identity';
import type { Logger } from '@luaflow/observability';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { setSessionCookie } from '../../common/session-cookie.js';
import { ACCOUNT_EMAIL, CONFIG, LOGGER, SOCIAL } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { authRateLimit, signupRateLimit } from './auth-rate-limit.js';

const COOKIE_PATH = '/v1/auth/oauth';

const withQuery = (path: string, key: string, value: string) =>
  `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`;

/**
 * Google sign-in was removed. Old bookmarks and in-flight callbacks land on /login with a plain
 * message instead of an error page; accounts that linked Google keep their data and can still
 * reset their password by email or sign in with Roblox.
 */
const RETIRED: ReadonlySet<IdentityProviderId> = new Set(['google']);
const RETIRED_LOGIN = '/login?error=google_removed';

/**
 * Sign in with Roblox. The flow's state, nonce and PKCE verifier live in an HttpOnly cookie
 * scoped to these routes; the callback must come back to the same browser.
 */
@Controller('auth')
export class OAuthController {
  private readonly flowCookie: string;
  private readonly signupCookie: string;

  constructor(
    @Inject(SOCIAL) private readonly social: SocialSignInService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(ACCOUNT_EMAIL) private readonly accountEmail: AccountEmailService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    const prefix = config.session.cookieSecure ? '__Secure-' : '';
    this.flowCookie = `${prefix}lf_oauth`;
    this.signupCookie = `${prefix}lf_signup`;
  }

  @Public()
  @Get('providers')
  providers(): AuthProvidersResponse {
    return { providers: this.social.available().filter((provider) => !RETIRED.has(provider)) };
  }

  @Public()
  @Get('oauth/:provider/start')
  @RouteConfig({ rateLimit: authRateLimit })
  start(
    @Param(new ZodValidationPipe(IdentityProviderParamsSchema))
    params: { provider: IdentityProviderId },
    @Query(new ZodValidationPipe(OAuthStartQuerySchema)) query: { next?: string | undefined },
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (RETIRED.has(params.provider)) {
      return reply.redirect(`${this.origin(request)}${RETIRED_LOGIN}`, 302);
    }
    const begun = this.social.begin(
      params.provider,
      { kind: 'login', next: query.next ?? '/app' },
      `${this.origin(request)}/v1/auth/oauth/${params.provider}/callback`,
    );
    void reply.setCookie(this.flowCookie, begun.cookie, this.cookieOptions(begun.maxAgeSeconds));
    return reply.redirect(begun.url, 302);
  }

  @Post('oauth/:provider/link')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  link(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(IdentityProviderParamsSchema))
    params: { provider: IdentityProviderId },
    @Body(new ZodValidationPipe(OAuthStartQuerySchema)) body: { next?: string | undefined },
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): OAuthLinkResponse {
    if (RETIRED.has(params.provider)) {
      throw new AppError('not_found', 'This sign-in method is not available.');
    }
    const begun = this.social.begin(
      params.provider,
      {
        kind: 'link',
        userId: auth.user.id,
        next: body.next ?? '/app',
      },
      `${this.origin(request)}/v1/auth/oauth/${params.provider}/callback`,
    );
    void reply.setCookie(this.flowCookie, begun.cookie, this.cookieOptions(begun.maxAgeSeconds));
    return { url: begun.url };
  }

  @Public()
  @Get('oauth/:provider/callback')
  @RouteConfig({ rateLimit: authRateLimit })
  async callback(
    @Param(new ZodValidationPipe(IdentityProviderParamsSchema))
    params: { provider: IdentityProviderId },
    @Query(new ZodValidationPipe(SignInCallbackQuerySchema))
    query: { code?: string | undefined; state?: string | undefined; error?: string | undefined },
    @Req() request: FastifyRequest,
    @Meta() meta: RequestMeta,
    @Res() reply: FastifyReply,
  ) {
    const web = (path: string) => `${this.origin(request)}${path}`;
    const cookie = request.cookies[this.flowCookie];
    void reply.clearCookie(this.flowCookie, this.cookieOptions());
    if (RETIRED.has(params.provider)) {
      return reply.redirect(web(RETIRED_LOGIN), 302);
    }
    try {
      const result = await this.social.complete({
        provider: params.provider,
        code: query.code,
        state: query.state,
        error: query.error,
        cookie,
        currentUserId: request.auth?.user.id ?? null,
        request: meta,
      });
      const next = NextPathSchema.parse(result.next);
      switch (result.kind) {
        case 'signed_in':
          setSessionCookie(reply, this.config, result.issued.token, result.issued.expiresAt);
          return reply.redirect(web(next), 302);
        case 'mfa':
          // The fragment never reaches a server or a log; the login page reads it.
          return reply.redirect(
            `${web(`/login?next=${encodeURIComponent(next)}`)}#mfa=${result.pending.challengeToken}`,
            302,
          );
        case 'needs_email':
          void reply.setCookie(this.signupCookie, result.ticket, this.cookieOptions(15 * 60));
          return reply.redirect(web(`/signup/finish?next=${encodeURIComponent(next)}`), 302);
        case 'linked':
          return reply.redirect(web(withQuery(next, 'connected', params.provider)), 302);
      }
    } catch (error) {
      if (error instanceof SocialSignInError) {
        const target = error.intent === 'link' ? error.next : '/login';
        return reply.redirect(web(withQuery(target, 'error', error.code)), 302);
      }
      this.logger.error({ err: error, provider: params.provider }, 'sign-in callback failed');
      return reply.redirect(web('/login?error=oauth_failed'), 302);
    }
  }

  @Public()
  @Get('oauth/pending')
  async pending(@Req() request: FastifyRequest): Promise<PendingSignup> {
    const pending = await this.social.pendingSignup(request.cookies[this.signupCookie]);
    if (!pending) {
      throw new AppError('not_found', 'That sign-up took too long. Start again.');
    }
    return pending;
  }

  @Public()
  @Post('oauth/finish')
  @HttpCode(201)
  @RouteConfig({ rateLimit: signupRateLimit })
  async finish(
    @Body(new ZodValidationPipe(FinishSignupRequestSchema)) body: FinishSignupRequest,
    @Req() request: FastifyRequest,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthResponse> {
    const issued = await this.social.finishSignup(request.cookies[this.signupCookie], body, meta);
    void reply.clearCookie(this.signupCookie, this.cookieOptions());
    setSessionCookie(reply, this.config, issued.token, issued.expiresAt);
    this.accountEmail
      .sendVerification(issued.user, meta)
      .catch((error: unknown) => this.logger.error({ err: error }, 'verification email failed'));
    return { user: toUserDto(issued.user), csrfToken: issued.csrfToken };
  }

  @Get('methods')
  async methods(@Auth() auth: RequestAuth): Promise<SignInMethods> {
    const methods = await this.social.methods(auth.user.id);
    return { ...methods, available: methods.available.filter((p) => !RETIRED.has(p)) };
  }

  @Delete('methods/:provider')
  @HttpCode(204)
  async unlink(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(IdentityProviderParamsSchema))
    params: { provider: IdentityProviderId },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    await this.social.unlink(auth.user.id, params.provider, meta);
  }

  private origin(request: FastifyRequest): string {
    // Set by our same-origin web proxy; allowlist still applies if the API is reached directly.
    const origin = request.headers['x-shiplua-origin'];
    return typeof origin === 'string' && this.config.webOrigins.includes(origin)
      ? origin
      : new URL(
          this.config.signIn.roblox?.redirectUri ??
            this.config.signIn.google?.redirectUri ??
            this.config.appUrl,
        ).origin;
  }

  private cookieOptions(maxAgeSeconds?: number): CookieSerializeOptions {
    return {
      httpOnly: true,
      secure: this.config.session.cookieSecure,
      sameSite: 'lax',
      path: COOKIE_PATH,
      ...(maxAgeSeconds ? { maxAge: maxAgeSeconds } : {}),
    };
  }
}
