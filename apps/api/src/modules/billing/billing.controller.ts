import { z } from 'zod';
import type { RequestMeta } from '@luaflow/audit-log';
import type { BillingService } from '@luaflow/billing';
import {
  AppError,
  CheckoutRequestSchema,
  GiftCheckoutRequestSchema,
  OrgParamsSchema,
  RedeemCodeRequestSchema,
  SpendLimitRequestSchema,
  type BillingCatalogDto,
  type BillingOverviewDto,
  type CheckoutRequest,
  type GiftCheckoutRequest,
  type GiftCodeDto,
  type LedgerEntryDto,
  type PaymentMethodsDto,
  type RedeemCodeRequest,
  type RedeemResultDto,
  type SpendLimitRequest,
  type UsageSummaryDto,
} from '@luaflow/contracts';
import type { OrgsService } from '@luaflow/orgs';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Req } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { Auth, Meta, Public } from '../../common/decorators.js';
import { billingRateLimit } from '../../common/rate-limits.js';
import type { RequestAuth } from '../../common/request-context.js';
import { BILLING, ORGS } from '../../common/tokens.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';

const orgParams = new ZodValidationPipe(OrgParamsSchema);

@Controller()
export class BillingController {
  constructor(
    @Inject(ORGS) private readonly orgs: OrgsService,
    @Inject(BILLING) private readonly billing: BillingService,
  ) {}

  /** Public plan catalog for pricing / unlock screens. No studio data. */
  @Public()
  @Get('billing/catalog')
  catalog(): BillingCatalogDto {
    return this.billing.catalog();
  }

  @Get('orgs/:orgId/billing')
  async overview(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<BillingOverviewDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.billing.overview(ctx);
  }

  @Get('orgs/:orgId/plan-policy')
  async planPolicy(@Auth() auth: RequestAuth, @Param(orgParams) params: { orgId: string }) {
    return this.billing.policyStatus(
      await this.orgs.getMembershipContext(params.orgId, auth.user.id),
    );
  }

  @Put('orgs/:orgId/automation')
  async automation(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(z.object({ brain: z.boolean(), monitoring: z.boolean() }).strict()))
    body: { brain: boolean; monitoring: boolean },
  ) {
    return this.billing.setAutomation(
      await this.orgs.getMembershipContext(params.orgId, auth.user.id),
      body,
    );
  }

  @Get('orgs/:orgId/billing/usage')
  async usage(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<UsageSummaryDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.billing.usage(ctx);
  }

  /** Starts the limited demo overlay (when DEMO_ENABLED). Does not replace Early Access. */
  @Post('orgs/:orgId/billing/demo')
  @RouteConfig({ rateLimit: billingRateLimit })
  async startDemo(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ demoUntil: string }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.billing.startDemo(ctx, meta);
  }

  @Get('orgs/:orgId/billing/ledger')
  async ledger(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ items: LedgerEntryDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.billing.ledger(ctx) };
  }

  @Put('orgs/:orgId/billing/spend-limit')
  @HttpCode(204)
  async spendLimit(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(SpendLimitRequestSchema)) body: SpendLimitRequest,
    @Meta() meta: RequestMeta,
  ): Promise<void> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    await this.billing.setSpendLimit(ctx, body.limit, meta);
  }

  @Post('orgs/:orgId/billing/checkout')
  @RouteConfig({ rateLimit: billingRateLimit })
  async checkout(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(CheckoutRequestSchema)) body: CheckoutRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ url: string }> {
    if (!auth.user.emailVerifiedAt) {
      throw new AppError('forbidden', 'Verify your email address before paying.');
    }
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.billing.checkout(ctx, body, auth.user.email, meta);
  }

  @Post('orgs/:orgId/billing/portal')
  @RouteConfig({ rateLimit: billingRateLimit })
  async portal(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Meta() meta: RequestMeta,
  ): Promise<{ url: string }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.billing.portal(ctx, meta);
  }

  @Post('orgs/:orgId/billing/redeem')
  @RouteConfig({ rateLimit: { ...billingRateLimit, max: 5 } })
  async redeem(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(RedeemCodeRequestSchema)) body: RedeemCodeRequest,
    @Meta() meta: RequestMeta,
  ): Promise<RedeemResultDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.billing.redeemCode(ctx, body.code, meta);
  }

  @Get('orgs/:orgId/billing/payment-methods')
  @RouteConfig({ rateLimit: billingRateLimit })
  async paymentMethods(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<PaymentMethodsDto> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.billing.paymentMethods(ctx);
  }

  @Get('orgs/:orgId/billing/gifts')
  async gifts(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
  ): Promise<{ items: GiftCodeDto[] }> {
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return { items: await this.billing.gifts(ctx) };
  }

  @Post('orgs/:orgId/billing/gifts/checkout')
  @RouteConfig({ rateLimit: billingRateLimit })
  async giftCheckout(
    @Auth() auth: RequestAuth,
    @Param(orgParams) params: { orgId: string },
    @Body(new ZodValidationPipe(GiftCheckoutRequestSchema)) body: GiftCheckoutRequest,
    @Meta() meta: RequestMeta,
  ): Promise<{ url: string }> {
    if (!auth.user.emailVerifiedAt) {
      throw new AppError('forbidden', 'Verify your email address before paying.');
    }
    const ctx = await this.orgs.getMembershipContext(params.orgId, auth.user.id);
    return this.billing.giftCheckout(ctx, body, auth.user.email, meta);
  }

  /** Stripe calls this. The signature over the raw body is the only authentication. */
  @Public()
  @Post('billing/stripe/webhook')
  @HttpCode(200)
  @RouteConfig({ rateLimit: { max: 300, timeWindow: '1 minute' } })
  async webhook(@Req() request: FastifyRequest): Promise<{ received: true; status: string }> {
    const raw = (request as FastifyRequest & { rawBody?: string }).rawBody;
    if (typeof raw !== 'string') {
      throw new AppError('validation_failed', 'Expected a JSON body.');
    }
    const signature = request.headers['stripe-signature'];
    const result = await this.billing.handleWebhook(
      raw,
      typeof signature === 'string' ? signature : undefined,
    );
    return { received: true, status: result.status };
  }
}
