import type { Logger } from '@luaflow/observability';
import type { RequestMeta } from '@luaflow/audit-log';
import type { AppConfig } from '@luaflow/config';
import type { ConnectionsService } from '@luaflow/connections';
import {
  type IntegrationStatusDto,
  AddApiKeyRequestSchema,
  CheckApiKeyRequestSchema,
  ConnectionParamsSchema,
  ConnectionProjectParamsSchema,
  OAuthCallbackQuerySchema,
  OrgParamsSchema,
  ProjectParamsSchema,
  StartOAuthRequestSchema,
  type AddApiKeyRequest,
  type CheckApiKeyRequest,
  type CheckApiKeyResponse,
  type CapabilityStatusDto,
  type ConnectionDto,
  type ConnectionOptionsDto,
  type OAuthCallbackQuery,
  type StartOAuthRequest,
  type StartOAuthResponse,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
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
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import type { RequestAuth } from '../../common/request-context.js';
import { CONFIG, CONNECTIONS, LOGGER, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { authRateLimit } from '../auth/auth-rate-limit.js';
import { serviceStatus } from './service-status.js';

const connectionParams = new ZodValidationPipe(ConnectionParamsSchema);

@Controller()
export class ConnectionsController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(CONNECTIONS) private readonly connections: ConnectionsService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {}

  @Get('orgs/:orgId/connections')
  async list(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
  ): Promise<{ items: ConnectionDto[]; options: ConnectionOptionsDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.connections.list(ctx), options: this.connections.options() };
  }

  /** Which server-side services are set up (states only, never secrets). */
  @Get('orgs/:orgId/integrations/status')
  async serviceStatus(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Meta() meta: RequestMeta,
  ): Promise<IntegrationStatusDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.orgs.assertAllowed(ctx, 'connection.read', {}, meta);
    return serviceStatus(this.config, this.connections.options().secretsAvailable);
  }

  @Post('orgs/:orgId/connections/roblox/oauth/start')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  async startOAuth(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Body(new ZodValidationPipe(StartOAuthRequestSchema)) body: StartOAuthRequest,
    @Req() request: FastifyRequest,
    @Meta() meta: RequestMeta,
  ): Promise<StartOAuthResponse> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.connections.startOAuth(
      ctx,
      auth.sessionId,
      body,
      meta,
      `${this.callbackOrigin(request)}/v1/connections/roblox/oauth/callback`,
    );
  }

  private callbackOrigin(request: FastifyRequest): string {
    return this.allowedOrigin(request) ?? new URL(this.config.roblox.redirectUri).origin;
  }

  /** The allow-listed site host the request came through, if the web proxy named one. */
  private allowedOrigin(request: FastifyRequest): string | null {
    const origin = request.headers['x-shiplua-origin'];
    return typeof origin === 'string' && this.config.webOrigins.includes(origin) ? origin : null;
  }

  /**
   * Roblox redirects the browser here. The session cookie (SameSite=Lax) arrives on this
   * top-level GET; the flow must belong to that same session. Always answers with a redirect.
   */
  @Public()
  @Get('connections/roblox/oauth/callback')
  @RouteConfig({ rateLimit: authRateLimit })
  async callback(
    @Query(new ZodValidationPipe(OAuthCallbackQuerySchema)) query: OAuthCallbackQuery,
    @Req() request: FastifyRequest,
    @Meta() meta: RequestMeta,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const auth = request.auth;
    let target = '/login?next=%2Fapp';
    if (auth) {
      try {
        const result = await this.connections.completeOAuth(
          auth.user.id,
          auth.sessionId,
          query,
          meta,
        );
        target = result.redirectTo;
        // Code and flow id only: never the query string, which carries the code and state.
        if (result.error) {
          this.logger.warn(
            { code: result.error.code, flowId: result.error.flowId },
            'Roblox connection did not complete',
          );
        }
      } catch (error) {
        this.logger.warn(
          { code: 'exchange_failed', err: error instanceof Error ? error.name : 'unknown' },
          'Roblox connection failed',
        );
        target = '/app?connection_error=exchange_failed';
      }
    }
    // Back to the host the flow started on; otherwise the app, never the API host.
    await reply.redirect(
      new URL(target, this.allowedOrigin(request) ?? this.config.appUrl).toString(),
      303,
    );
  }

  @Post('orgs/:orgId/connections/api-keys')
  @HttpCode(201)
  @RouteConfig({ rateLimit: authRateLimit })
  async addApiKey(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Body(new ZodValidationPipe(AddApiKeyRequestSchema)) body: AddApiKeyRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ connection: ConnectionDto }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { connection: await this.connections.addApiKey(ctx, body, meta) };
  }

  @Post('orgs/:orgId/connections/api-keys/check')
  @HttpCode(200)
  @RouteConfig({ rateLimit: authRateLimit })
  async checkApiKey(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(OrgParamsSchema)) params: { orgId: string },
    @Body(new ZodValidationPipe(CheckApiKeyRequestSchema)) body: CheckApiKeyRequest,
    @Meta() meta: RequestMeta,
  ): Promise<CheckApiKeyResponse> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.connections.checkApiKey(ctx, body.apiKey, meta);
  }

  @Post('orgs/:orgId/connections/:connectionId/discover')
  @HttpCode(202)
  async discover(
    @Auth() auth: RequestAuth,
    @Param(connectionParams) params: { orgId: string; connectionId: string },
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.connections.requestDiscovery(ctx, params.connectionId);
  }

  @Post('orgs/:orgId/connections/:connectionId/projects/:projectId')
  @HttpCode(204)
  async link(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(ConnectionProjectParamsSchema))
    params: { orgId: string; connectionId: string; projectId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.connections.linkProject(ctx, params.connectionId, params.projectId, meta);
  }

  @Delete('orgs/:orgId/connections/:connectionId/projects/:projectId')
  @HttpCode(204)
  async unlink(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(ConnectionProjectParamsSchema))
    params: { orgId: string; connectionId: string; projectId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.connections.unlinkProject(ctx, params.connectionId, params.projectId, meta);
  }

  @Delete('orgs/:orgId/connections/:connectionId')
  @HttpCode(204)
  async revoke(
    @Auth() auth: RequestAuth,
    @Param(connectionParams) params: { orgId: string; connectionId: string },
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.connections.revoke(ctx, params.connectionId, meta);
  }

  @Get('orgs/:orgId/projects/:projectId/capabilities')
  async capabilities(
    @Auth() auth: RequestAuth,
    @Param(new ZodValidationPipe(ProjectParamsSchema)) params: { orgId: string; projectId: string },
  ): Promise<{ items: CapabilityStatusDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.connections.capabilitiesForProject(ctx, params.projectId) };
  }
}
