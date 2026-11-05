import {
  AgentBoardStore,
  AgentsService,
  CliChatService,
  createAgentModel,
  createModelRoster,
  type AgentModel,
  type AgentScheduler,
} from '@luaflow/agents';
import {
  AssistantService,
  createAssistantModel,
  type AssistantModel,
  type AssistantScheduler,
} from '@luaflow/assistant';
import {
  AnalyticsQueryService,
  analyticsAgentTools,
  segmentQueryFilter,
  AnomaliesService,
  GameAlertsService,
  DashboardsService,
  ExperimentsService,
  SavedAnalysesService,
} from '@luaflow/analytics';
import { AuditLogService, SystemLogService } from '@luaflow/audit-log';
import {
  AccessService,
  AccountLimits,
  FeatureLimits,
  BillingService,
  CliAiService,
  CreditsService,
  FreeAuditService,
  StaffAccess,
  PlatformAdminService,
  PlatformOpsService,
  ReferralService,
  StripeHttp,
  planById,
  type BillingNotice,
  type PurchaseConfirmation,
  type StripePort,
} from '@luaflow/billing';
import type { AppConfig } from '@luaflow/config';
import {
  ConnectionsService,
  createRobloxPort,
  type DiscoveryScheduler,
  type RobloxPort,
} from '@luaflow/connections';
import { withPlatformAdmin, withTenant, type DatabaseClient } from '@luaflow/db';
import { AppError } from '@luaflow/contracts';
import {
  AccountChangeService,
  AccountEmailService,
  AccountErasureService,
  IdentityService,
  LoginGate,
  type HumanCheck,
  MfaService,
  PolicyService,
  RobloxSignIn,
  SocialSignInService,
  PasskeyService,
  type IdentityProviderPort,
} from '@luaflow/identity';
import { JOBS, JobRunsService, type JobTransport } from '@luaflow/jobs';
import type { Logger } from '@luaflow/observability';
import {
  aiPausedEmail,
  paymentFailedEmail,
  purchaseConfirmationEmail,
  subscriptionEndedEmail,
  trialEndingEmail,
  type Mailer,
} from '@luaflow/mailer';
import {
  DemoMarketSource,
  MarketCollector,
  MarketDiscoveryService,
  MarketLookupService,
  MarketService,
  MarketWatchService,
  RobloxMarketSource,
  type MarketSource,
} from '@luaflow/market';
import { GameTeamsService, OrgsService, StudioModulesService } from '@luaflow/orgs';
import {
  ContactService,
  WaitlistService,
  DemoGames,
  RobloxGameLookup,
  RobloxPublicGames,
  LiveStatsService,
  ShowcaseService,
  type GamesPort,
} from '@luaflow/site';
import {
  AuditsService,
  ExperienceCandidatesService,
  ProjectsService,
  type GameLookup,
} from '@luaflow/projects';
import { AgentTokenService, CliLoginService, McpServer, buildTools } from '@luaflow/mcp';
import { StudioLinkService } from '@luaflow/studio';
import { DocsService, LibraryService, MemberLayoutService, ProfileService } from '@luaflow/library';
import { InboxService, TrustService, postInboxNotice } from '@luaflow/trust';
import { WorkService, WorkSessionsService } from '@luaflow/work';
import { FundingService } from '@luaflow/funding';
import {
  AnalyticsWebhooksService,
  CampaignsService,
  HealthService,
  InsightsService,
  PlaybookService,
  StoreService,
  GameMemoryService,
  GameGoalsService,
  HomeInsightsService,
  type HealthScheduler,
  type InsightsScheduler,
} from '@luaflow/health';
import {
  FixService,
  ReviewService,
  createReviewModel,
  type FixScheduler,
  type ReviewModel,
  type ReviewScheduler,
} from '@luaflow/review';
import { EnvelopeEncryptor, uuidv7, type KmsPort } from '@luaflow/security';
import { Global, Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import {
  MailAccountChangeNotifier,
  MailAccountNotifier,
  MailInvitationNotifier,
  MailLoginAlertNotifier,
} from './adapters/mail-notifiers.js';
import { TurnstileCheck, turnstileHostnames } from './adapters/turnstile.js';
import { ErrorFilter } from './common/error.filter.js';
import { GameAccessGuard } from './common/game-access.guard.js';
import { PolicyGuard } from './common/policy.guard.js';
import { LiveEvents } from './common/live-events.js';
import { SessionGuard } from './common/session.guard.js';
import {
  ACCOUNT_CHANGE,
  ACCOUNT_EMAIL,
  ACCOUNT_ERASURE,
  ANALYTICS_ANOMALIES,
  ANALYTICS_DASHBOARDS,
  ANALYTICS_QUERY,
  ANALYTICS_SAVED,
  AUDIT_LOG,
  SYSTEM_LOG,
  AUDITS,
  CONFIG,
  ASSISTANT,
  STUDIO,
  EXPERIENCE_CANDIDATES,
  SHOWCASE,
  MARKET,
  MARKET_DISCOVERY,
  MARKET_LOOKUP,
  MARKET_WATCH,
  LIVE_STATS,
  AGENT_TOKENS,
  CLI_LOGIN,
  CLI_CHAT,
  FEATURE_LIMITS,
  AGENTS,
  CREDITS,
  BILLING,
  PLATFORM_ADMIN,
  PLATFORM_OPS,
  MAILER,
  STRIPE,
  ACCESS,
  REFERRALS,
  LIBRARY,
  MEMBER_LAYOUT,
  PROFILE,
  DOCS,
  MCP,
  CONTACT,
  WAITLIST,
  TRUST,
  INBOX,
  HEALTH,
  INSIGHTS,
  HOME_INSIGHTS,
  GAME_STORE,
  PLAYBOOK,
  GAME_MEMORY,
  GAME_GOALS,
  CAMPAIGNS,
  FUNDING,
  ANALYTICS_WEBHOOKS,
  ANALYTICS_INGEST,
  ANALYTICS_SDK,
  GAME_FEEDBACK,
  REVIEWS,
  FIXES,
  CONNECTIONS,
  DATABASE,
  IDENTITY,
  POLICIES,
  SOCIAL,
  PASSKEYS,
  LOGGER,
  MFA,
  GAME_TEAMS,
  STUDIO_MODULES_SERVICE,
  ORGS,
  PROJECTS,
  WORK,
  WORK_SESSIONS,
  LIVE_EVENTS,
} from './common/tokens.js';
import { AgentsModule } from './modules/agents/agents.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { BillingModule } from './modules/billing/billing.module.js';
import { LibraryModule } from './modules/library/library.module.js';
import { AssistantModule } from './modules/assistant/assistant.module.js';
import { CliModule } from './modules/cli/cli.module.js';
import { McpModule } from './modules/mcp/mcp.module.js';
import { StudioModule } from './modules/studio/studio.module.js';
import { LiveModule } from './modules/live/live.module.js';
import { buildSetupGuide, projectForUniverse } from './modules/studio/setup-guide.js';
import { GameHealthModule } from './modules/game-health/game-health.module.js';
import { ExperimentationModule } from './modules/analytics/experimentation.module.js';
import { InsightsModule } from './modules/insights/insights.module.js';
import { FundingModule } from './modules/funding/funding.module.js';
import { AnalyticsIngestModule } from './modules/analytics/ingest.module.js';
import { GameFeedbackService, IngestService, SdkService } from '@luaflow/analytics';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { AuditLogModule } from './modules/audit-log/audit-log.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { ConnectionsModule } from './modules/connections/connections.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { OrgsModule } from './modules/orgs/orgs.module.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { MarketModule } from './modules/market/market.module.js';
import { PublicModule } from './modules/public/public.module.js';
import { TrustModule } from './modules/trust/trust.module.js';
import { WorkModule } from './modules/work/work.module.js';

export interface AppDependencies {
  config: AppConfig;
  db: DatabaseClient;
  logger: Logger;
  /** Outbound email: SMTP in production, a labeled local outbox in development. */
  mailer: Mailer;
  /** Wraps data keys for encrypted secrets. Null when none is configured (features say so). */
  kms: KmsPort | null;
  /** Job delivery (BullMQ). Null runs discovery in-process instead, for single-process dev. */
  jobs: JobTransport | null;
  /** Overrides the Roblox adapter chosen from config (tests). */
  roblox?: RobloxPort | null;
  /** Overrides the assistant model chosen from config (tests). */
  assistantModel?: AssistantModel | null;
  /** Overrides the AI review model chosen from config (tests). */
  reviewModel?: ReviewModel | null;
  /** Overrides the agent model chosen from config (tests). */
  agentModel?: AgentModel | null;
  /** Overrides the Stripe client (tests); null turns payments off. */
  stripe?: StripePort | null;
  /** Overrides where showcase numbers come from (tests). */
  showcaseGames?: GamesPort;
  /** Market's public Roblox data; tests pass a fake. */
  marketSource?: MarketSource;
  /** Overrides how experience auto-setup reads a game's name and icon (tests). */
  gameLookup?: GameLookup;
  /** Overrides the "Sign in with …" providers chosen from config (tests). */
  signInProviders?: IdentityProviderPort[];
  /** Overrides the login human check (tests); null turns it off. */
  humanCheck?: HumanCheck | null;
  /** Injected in tests to control time. */
  clock?: () => Date;
}

function signInProviders(deps: AppDependencies): IdentityProviderPort[] {
  if (deps.signInProviders) {
    return deps.signInProviders;
  }
  const { roblox } = deps.config.signIn;
  return [
    ...(roblox
      ? [
          new RobloxSignIn({
            ...roblox,
            allowedRedirectUris: deps.config.webOrigins.map(
              (origin) => `${origin}/v1/auth/oauth/roblox/callback`,
            ),
          }),
        ]
      : []),
  ];
}

/** Tests never reach Roblox; everything else reads its public game endpoints. */
const NO_GAMES: GameLookup = {
  universeOfPlace: () => Promise.resolve(null),
  game: () => Promise.resolve(null),
};

function gameLookup(deps: AppDependencies): GameLookup {
  return deps.gameLookup ?? (deps.config.nodeEnv === 'test' ? NO_GAMES : new RobloxGameLookup());
}

function marketSource(deps: AppDependencies): MarketSource | null {
  if (deps.marketSource) return deps.marketSource;
  switch (deps.config.site.marketSource) {
    case 'roblox':
      // The API turns pasted links and searches into tracked games and samples those once;
      // the worker does the regular polling.
      return new RobloxMarketSource({ sessionId: uuidv7(), logger: deps.logger });
    case 'demo':
      return new DemoMarketSource(deps.config.nodeEnv);
    default:
      return null;
  }
}

function showcaseGames(deps: AppDependencies): GamesPort | null {
  if (deps.showcaseGames) {
    return deps.showcaseGames;
  }
  switch (deps.config.site.showcaseSource) {
    case 'roblox':
      return new RobloxPublicGames();
    case 'demo':
      return new DemoGames(deps.config.nodeEnv);
    default:
      return null;
  }
}

@Global()
@Module({})
class CoreModule {
  static register(deps: AppDependencies): DynamicModule {
    // Audits start audit agents, and agents read audits: the hook breaks the cycle.
    const agentsRef: { current: AgentsService | null } = { current: null };
    // Billing reads orgs, and orgs check plan limits when a studio is created.
    const limitsRef: { current: AccountLimits | null } = { current: null };
    // Per-plan funnel and A/B test limits, shared by every place that creates them.
    const featureLimits = new FeatureLimits({
      overrides: deps.config.billing.featureLimits,
      pricingUrl: `${deps.config.appUrl}/pricing`,
      ...(deps.clock ? { clock: deps.clock } : {}),
    });
    return {
      module: CoreModule,
      providers: [
        { provide: CONFIG, useValue: deps.config },
        { provide: DATABASE, useValue: deps.db },
        { provide: LOGGER, useValue: deps.logger },
        { provide: LIVE_EVENTS, useValue: new LiveEvents() },
        { provide: AUDIT_LOG, useFactory: () => new AuditLogService(deps.db) },
        { provide: SYSTEM_LOG, useFactory: () => new SystemLogService(deps.db) },
        {
          provide: CREDITS,
          useFactory: () =>
            new CreditsService(deps.db, {
              markup: deps.config.billing.creditMarkup,
              maxConcurrentJobs: deps.config.billing.maxConcurrentJobs,
              freeAuditAllowance: deps.config.billing.freeAuditAllowance,
              aiTerms: deps.config.billing.aiTerms,
              setupCredits: true,
              staff: new StaffAccess(deps.db, deps.config.platformAdmins),
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: STRIPE,
          useFactory: (): StripePort | null => {
            const stripeConfig = deps.config.billing.stripe;
            if (deps.stripe !== undefined) return deps.stripe;
            return stripeConfig ? new StripeHttp(stripeConfig.secretKey, fetch, deps.logger) : null;
          },
        },
        {
          provide: ACCESS,
          useFactory: () =>
            new AccessService(deps.db, {
              ...(deps.clock ? { clock: deps.clock } : {}),
              defaultInviteOnly: deps.config.registration === 'invite',
              admins: deps.config.platformAdmins,
            }),
        },
        {
          provide: REFERRALS,
          inject: [AUDIT_LOG, CREDITS],
          useFactory: (audit: AuditLogService, credits: CreditsService) =>
            new ReferralService(deps.db, audit, credits, {
              appUrl: deps.config.appUrl,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: PLATFORM_ADMIN,
          inject: [AUDIT_LOG, CREDITS, STRIPE],
          useFactory: (
            audit: AuditLogService,
            credits: CreditsService,
            stripe: StripePort | null,
          ) =>
            new PlatformAdminService(deps.db, audit, credits, {
              admins: deps.config.platformAdmins,
              stripe,
              prices: deps.config.billing.stripe?.prices ?? {},
              appUrl: deps.config.appUrl,
              notices: postInboxNotice,
              defaultInviteOnly: deps.config.registration === 'invite',
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        { provide: MAILER, useValue: deps.mailer },
        {
          provide: PLATFORM_OPS,
          inject: [AUDIT_LOG],
          useFactory: (audit: AuditLogService) =>
            new PlatformOpsService(deps.db, audit, {
              admins: deps.config.platformAdmins,
              appUrl: deps.config.appUrl,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: BILLING,
          inject: [AUDIT_LOG, ORGS, CREDITS, STRIPE, REFERRALS],
          useFactory: (
            audit: AuditLogService,
            orgs: OrgsService,
            credits: CreditsService,
            stripe: StripePort | null,
            referrals: ReferralService,
          ) => {
            const stripeConfig = deps.config.billing.stripe;
            const appUrl = deps.config.appUrl;
            const notify = deps.config.billing.emails
              ? async (notice: BillingNotice) => {
                  const org = await deps.db.organization.findUnique({
                    where: { id: notice.orgId },
                    include: {
                      memberships: { where: { role: 'OWNER' }, include: { user: true } },
                    },
                  });
                  if (!org) return;
                  const url = `${appUrl}/app/${org.slug}/billing`;
                  for (const { user } of org.memberships) {
                    if (!user.emailVerifiedAt || user.deletedAt) continue;
                    const base = { to: user.email, orgName: org.name, url };
                    const mail =
                      notice.kind === 'payment_failed'
                        ? paymentFailedEmail({ ...base, graceEndsAt: notice.graceEndsAt })
                        : notice.kind === 'trial_ending'
                          ? trialEndingEmail({
                              ...base,
                              planName: planById(notice.plan).name,
                              priceUsd: planById(notice.plan).priceUsdMonthly,
                              endsAt: notice.endsAt,
                            })
                          : notice.kind === 'subscription_ended'
                            ? subscriptionEndedEmail(base)
                            : aiPausedEmail(base);
                    await deps.mailer.send(mail).catch((error: unknown) => {
                      deps.logger.warn({ err: error, kind: notice.kind }, 'billing email failed');
                    });
                  }
                }
              : null;
            // Always on (not behind BILLING_EMAILS): the buyer's record of the start-now request.
            const confirmPurchase = async (confirmation: PurchaseConfirmation) => {
              const org = await deps.db.organization.findUnique({
                where: { id: confirmation.orgId },
                include: {
                  memberships: {
                    where: confirmation.buyerUserId
                      ? { userId: confirmation.buyerUserId }
                      : { role: 'OWNER' },
                    include: { user: true },
                  },
                },
              });
              if (!org) return;
              for (const { user } of org.memberships) {
                if (user.deletedAt) continue;
                const mail = purchaseConfirmationEmail({
                  to: user.email,
                  orgName: org.name,
                  what: confirmation.label,
                  amountUsd: confirmation.amountUsd,
                  trial: confirmation.trial,
                  purchasedAt: confirmation.purchasedAt,
                  consentVersion: confirmation.consentVersion,
                  url: `${appUrl}/app/${org.slug}/billing`,
                });
                await deps.mailer.send(mail).catch((error: unknown) => {
                  deps.logger.warn({ err: error }, 'purchase confirmation email failed');
                });
              }
            };
            const billing = new BillingService(deps.db, audit, orgs, credits, {
              notify,
              confirmPurchase,
              stripe,
              webhookSecret: stripeConfig?.webhookSecret ?? null,
              prices: stripeConfig?.prices ?? {},
              appUrl: deps.config.appUrl,
              metering: deps.config.billing.metering,
              freeAuditAllowance: deps.config.billing.freeAuditAllowance,
              demoEnabled: deps.config.billing.demoEnabled,
              demoDurationDays: deps.config.billing.demoDurationDays,
              aiTerms: deps.config.billing.aiTerms,
              staff: new StaffAccess(deps.db, deps.config.platformAdmins),
              onPaid: (tx, orgId, at) => referrals.qualify(tx, orgId, at),
              notices: postInboxNotice,
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
            limitsRef.current = new AccountLimits(
              deps.db,
              billing,
              deps.config.billing.planLimitsOverride,
            );
            return billing;
          },
        },
        {
          provide: CLI_CHAT,
          inject: [ORGS, CREDITS, MFA],
          useFactory: (orgs: OrgsService, credits: CreditsService, mfa: MfaService) => {
            const model =
              deps.agentModel !== undefined
                ? deps.agentModel
                : createAgentModel(
                    { ...deps.config.assistant, apiKey: deps.config.assistant.apiKey ?? null },
                    deps.config.nodeEnv,
                  );
            const access = new CliAiService(deps.db, credits, orgs, {
              aiTerms: deps.config.billing.aiTerms,
              hostedModel: model?.model ?? null,
              pricingUrl: `${deps.config.appUrl}/pricing`,
              ...(deps.clock ? { clock: deps.clock } : {}),
              features: {
                twoStepEnabled: (userId) => mfa.isEnabled(userId),
                twoStepRequired: deps.config.mfaRequirePrivileged,
                games: (orgId) => accountLimits(limitsRef).games(orgId),
              },
            });
            const chat = new CliChatService(deps.db, {
              authorizer: orgs,
              access,
              meter: credits,
              model,
              roster: createModelRoster(
                { ...deps.config.assistant, apiKey: deps.config.assistant.apiKey ?? null },
                deps.config.nodeEnv,
                model,
              ),
              modelAccessForOrg: (orgId) =>
                withTenant(deps.db, orgId, (tx) => credits.hostedModelAccess(tx, orgId)),
            });
            return { access, chat };
          },
        },
        {
          provide: MFA,
          inject: [AUDIT_LOG],
          useFactory: (audit: AuditLogService) =>
            new MfaService(
              deps.db,
              audit,
              deps.kms ? new EnvelopeEncryptor(deps.kms) : null,
              deps.clock ? { clock: deps.clock } : {},
            ),
        },
        {
          provide: POLICIES,
          inject: [AUDIT_LOG],
          useFactory: (audit: AuditLogService) =>
            new PolicyService(deps.db, audit, {
              ...(deps.clock ? { clock: deps.clock } : {}),
              ...(deps.config.policyIpHashPepper
                ? { ipHashPepper: deps.config.policyIpHashPepper }
                : {}),
            }),
        },
        {
          provide: IDENTITY,
          inject: [AUDIT_LOG, MFA, ACCESS, POLICIES],
          useFactory: (
            audit: AuditLogService,
            mfa: MfaService,
            access: AccessService,
            policies: PolicyService,
          ) =>
            new IdentityService(deps.db, audit, {
              sessionTtlDays: deps.config.session.ttlDays,
              sessionIdleTimeoutHours: deps.config.session.idleTimeoutHours,
              secondFactor: mfa,
              signupGate: access,
              policies,
              loginAlerts: new MailLoginAlertNotifier(deps.mailer, deps.config.appUrl),
              loginGate: new LoginGate(deps.db, {
                humanCheck:
                  deps.humanCheck !== undefined
                    ? deps.humanCheck
                    : deps.config.loginGate.turnstile
                      ? new TurnstileCheck(
                          deps.config.loginGate.turnstile.secretKey,
                          turnstileHostnames(deps.config.webOrigins, deps.config.appUrl),
                        )
                      : null,
                globalFailures: deps.config.loginGate.globalFailures,
                emailFailures: deps.config.loginGate.emailFailures,
                windowMinutes: deps.config.loginGate.windowMinutes,
                trustedDeviceDays: deps.config.loginGate.trustedDeviceDays,
                ...(deps.clock ? { clock: deps.clock } : {}),
              }),
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: PASSKEYS,
          inject: [AUDIT_LOG, IDENTITY],
          useFactory: (audit: AuditLogService, identity: IdentityService) =>
            new PasskeyService(deps.db, audit, identity, {
              origin: deps.config.appUrl,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: SOCIAL,
          inject: [AUDIT_LOG, IDENTITY],
          useFactory: (audit: AuditLogService, identity: IdentityService) =>
            new SocialSignInService(deps.db, audit, identity, {
              providers: signInProviders(deps),
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: ACCOUNT_EMAIL,
          inject: [AUDIT_LOG],
          useFactory: (audit: AuditLogService) =>
            new AccountEmailService(
              deps.db,
              audit,
              new MailAccountNotifier(deps.mailer, deps.config.appUrl),
              {
                ...(deps.clock ? { clock: deps.clock } : {}),
                onDeliveryError: (error, purpose) =>
                  deps.logger.error({ err: error, purpose }, 'account email delivery failed'),
              },
            ),
        },
        {
          provide: ACCOUNT_CHANGE,
          inject: [AUDIT_LOG],
          useFactory: (audit: AuditLogService) =>
            new AccountChangeService(
              deps.db,
              audit,
              new MailAccountChangeNotifier(deps.mailer, deps.config.appUrl),
              {
                ...(deps.clock ? { clock: deps.clock } : {}),
                onDeliveryError: (error, what) =>
                  deps.logger.error({ err: error, what }, 'account change email failed'),
              },
            ),
        },
        {
          provide: ORGS,
          inject: [AUDIT_LOG, MFA],
          useFactory: (audit: AuditLogService, mfa: MfaService) =>
            new OrgsService(
              deps.db,
              audit,
              new MailInvitationNotifier(deps.mailer, deps.config.appUrl),
              {
                appUrl: deps.config.appUrl,
                requirePrivilegedMfa: deps.config.mfaRequirePrivileged,
                isMfaEnabled: (userId) => mfa.isEnabled(userId),
                studioAllowance: (userId) => accountLimits(limitsRef).studios(userId),
                ...(deps.clock ? { clock: deps.clock } : {}),
              },
            ),
        },
        {
          provide: GAME_TEAMS,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new GameTeamsService(deps.db, audit, orgs),
        },
        {
          provide: STUDIO_MODULES_SERVICE,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new StudioModulesService(deps.db, audit, orgs),
        },
        {
          provide: CONNECTIONS,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) => {
            const roblox =
              deps.roblox !== undefined
                ? deps.roblox
                : createRobloxPort(deps.config.roblox, deps.config.nodeEnv);
            const jobRuns = deps.jobs ? new JobRunsService(deps.db, deps.jobs, JOBS) : null;
            let service: ConnectionsService | null = null;
            const scheduler: DiscoveryScheduler = {
              scheduleDiscovery: async (orgId, connectionId, requestedById) => {
                if (jobRuns) {
                  // One discovery per connection per minute; repeats inside it are deduped.
                  const minute = Math.floor(Date.now() / 60_000);
                  await jobRuns.enqueue(
                    orgId,
                    'connections.discover',
                    { connectionId },
                    { idempotencyKey: `${connectionId}:${minute}`, requestedById },
                  );
                  return;
                }
                setImmediate(() => {
                  service?.discover(orgId, connectionId).catch((error: unknown) => {
                    deps.logger.warn({ err: error, connectionId }, 'inline discovery failed');
                  });
                });
              },
            };
            service = new ConnectionsService(deps.db, audit, orgs, {
              roblox,
              encryptor: deps.kms ? new EnvelopeEncryptor(deps.kms) : null,
              scheduler,
              logger: deps.logger,
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
            return service;
          },
        },
        {
          provide: ACCOUNT_ERASURE,
          inject: [AUDIT_LOG, CONNECTIONS],
          useFactory: (audit: AuditLogService, connections: ConnectionsService) =>
            new AccountErasureService(deps.db, audit, {
              protectedEmails: deps.config.platformAdmins,
              revokeConnections: (input) => connections.revokeGrantedBy(input),
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: ASSISTANT,
          inject: [AUDIT_LOG, ORGS, CREDITS],
          useFactory: (audit: AuditLogService, orgs: OrgsService, credits: CreditsService) => {
            const model =
              deps.assistantModel !== undefined
                ? deps.assistantModel
                : createAssistantModel(
                    { ...deps.config.assistant, apiKey: deps.config.assistant.apiKey ?? null },
                    deps.config.nodeEnv,
                  );
            const jobRuns = deps.jobs ? new JobRunsService(deps.db, deps.jobs, JOBS) : null;
            let service: AssistantService | null = null;
            const scheduler: AssistantScheduler = {
              scheduleRun: async (orgId, projectId, runId, requestedById) => {
                if (jobRuns) {
                  await jobRuns.enqueue(
                    orgId,
                    'assistant.run',
                    { runId },
                    { idempotencyKey: runId, projectId, requestedById },
                  );
                  return;
                }
                setImmediate(() => {
                  service
                    ?.executeRun(orgId, runId, { lastAttempt: true })
                    .catch((error: unknown) => {
                      deps.logger.warn({ err: error, runId }, 'inline assistant run failed');
                    });
                });
              },
            };
            service = new AssistantService(deps.db, audit, orgs, {
              model,
              scheduler,
              meter: deps.config.billing.metering ? credits : null,
              hostedAi: (orgId) =>
                withTenant(deps.db, orgId, (tx) => credits.hostedModelAccess(tx, orgId)),
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
            return service;
          },
        },
        {
          provide: HEALTH,
          inject: [ORGS, CONNECTIONS],
          useFactory: (orgs: OrgsService, connections: ConnectionsService) => {
            const roblox =
              deps.roblox !== undefined
                ? deps.roblox
                : createRobloxPort(deps.config.roblox, deps.config.nodeEnv);
            const jobRuns = deps.jobs ? new JobRunsService(deps.db, deps.jobs, JOBS) : null;
            let service: HealthService | null = null;
            const scheduler: HealthScheduler = {
              scheduleRefresh: async (orgId, projectId, reportId, requestedById) => {
                if (jobRuns) {
                  await jobRuns.enqueue(
                    orgId,
                    'health.refresh',
                    { reportId },
                    { idempotencyKey: reportId, projectId, requestedById },
                  );
                  return;
                }
                setImmediate(() => {
                  service
                    ?.execute(orgId, reportId, { lastAttempt: true })
                    .catch((error: unknown) => {
                      deps.logger.warn({ err: error, reportId }, 'inline health refresh failed');
                    });
                });
              },
            };
            service = new HealthService(deps.db, orgs, {
              roblox,
              credentials: connections,
              scheduler,
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
            return service;
          },
        },
        {
          provide: INSIGHTS,
          inject: [ORGS, CONNECTIONS],
          useFactory: (orgs: OrgsService, connections: ConnectionsService) => {
            const roblox =
              deps.roblox !== undefined
                ? deps.roblox
                : createRobloxPort(deps.config.roblox, deps.config.nodeEnv);
            const jobRuns = deps.jobs ? new JobRunsService(deps.db, deps.jobs, JOBS) : null;
            let service: InsightsService | null = null;
            const inline = new Set<string>();
            const scheduler: InsightsScheduler = {
              scheduleRefresh: async (orgId, projectId, requestedById) => {
                if (jobRuns) {
                  // One read per experience per ten minutes, however often members ask.
                  const bucket = Math.floor(Date.now() / 600_000);
                  await jobRuns.enqueue(
                    orgId,
                    'insights.refresh',
                    { projectId },
                    { idempotencyKey: `insights:${projectId}:${bucket}`, projectId, requestedById },
                  );
                  return;
                }
                inline.add(projectId);
                setImmediate(() => {
                  service
                    ?.refresh(orgId, projectId, { lastAttempt: true })
                    .catch((error: unknown) => {
                      deps.logger.warn({ err: error, projectId }, 'inline insights refresh failed');
                    })
                    .finally(() => inline.delete(projectId));
                });
              },
              isRefreshing: async (orgId, projectId) => {
                if (!jobRuns) return inline.has(projectId);
                return withTenant(deps.db, orgId, async (tx) => {
                  const open = await tx.jobRun.count({
                    where: {
                      orgId,
                      projectId,
                      type: 'insights.refresh',
                      status: { in: ['QUEUED', 'RUNNING'] },
                    },
                  });
                  return open > 0;
                });
              },
            };
            service = new InsightsService(deps.db, orgs, {
              roblox,
              credentials: connections,
              scheduler,
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
            return service;
          },
        },
        {
          provide: GAME_STORE,
          inject: [ORGS, CONNECTIONS],
          useFactory: (orgs: OrgsService, connections: ConnectionsService) =>
            new StoreService(deps.db, orgs, {
              roblox:
                deps.roblox !== undefined
                  ? deps.roblox
                  : createRobloxPort(deps.config.roblox, deps.config.nodeEnv),
              credentials: connections,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: CAMPAIGNS,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new CampaignsService(deps.db, orgs, audit),
        },
        {
          provide: FUNDING,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new FundingService(deps.db, orgs, audit),
        },
        {
          provide: GAME_MEMORY,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) => new GameMemoryService(deps.db, orgs),
        },
        {
          // Members only read here; the worker writes the day's cards.
          provide: HOME_INSIGHTS,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) =>
            new HomeInsightsService(deps.db, orgs, {
              writer: null,
              dailyTokens: 0,
              maxOutputTokens: 0,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: GAME_GOALS,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) => new GameGoalsService(deps.db, orgs),
        },
        {
          provide: PLAYBOOK,
          inject: [ORGS, INSIGHTS],
          useFactory: (orgs: OrgsService, insights: InsightsService) =>
            new PlaybookService(deps.db, orgs, insights),
        },
        {
          provide: ANALYTICS_WEBHOOKS,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new AnalyticsWebhooksService(deps.db, orgs, audit, {
              encryptor: deps.kms ? new EnvelopeEncryptor(deps.kms) : null,
              baseUrl: deps.config.webhookBaseUrl,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: ANALYTICS_INGEST,
          useFactory: () => new IngestService(deps.db, deps.clock ? { clock: deps.clock } : {}),
        },
        {
          provide: ANALYTICS_SDK,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new SdkService(deps.db, orgs, audit, deps.clock ? { clock: deps.clock } : {}),
        },
        {
          provide: GAME_FEEDBACK,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new GameFeedbackService(deps.db, orgs, audit, deps.clock ? { clock: deps.clock } : {}),
        },
        {
          provide: LIVE_STATS,
          useFactory: () => {
            const games = showcaseGames(deps);
            return games ? new LiveStatsService(games) : null;
          },
        },
        {
          provide: MARKET,
          useFactory: () =>
            new MarketService(deps.db, marketSource(deps), {
              megaTop: deps.config.site.marketMegaTop,
              megaAvg: deps.config.site.marketMegaAvg,
            }),
        },
        {
          provide: MARKET_DISCOVERY,
          useFactory: () => new MarketDiscoveryService(deps.db, marketSource(deps)),
        },
        {
          provide: MARKET_LOOKUP,
          useFactory: () => {
            const source = marketSource(deps);
            return new MarketLookupService(
              deps.db,
              source,
              new MarketService(deps.db, source),
              source ? new MarketCollector(deps.db, source) : null,
            );
          },
        },
        {
          provide: MARKET_WATCH,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) => new MarketWatchService(deps.db, orgs),
        },
        {
          provide: SHOWCASE,
          useFactory: () => {
            const games = showcaseGames(deps);
            return games ? new ShowcaseService(games) : null;
          },
        },
        {
          provide: CONTACT,
          useFactory: () =>
            new ContactService(deps.db, {
              mailer: deps.mailer,
              inbox: deps.config.site.contactInbox ?? null,
              logger: deps.logger,
            }),
        },
        {
          provide: WAITLIST,
          useFactory: () =>
            new WaitlistService(deps.db, {
              mailer: deps.mailer,
              inbox: deps.config.site.contactInbox ?? null,
              logger: deps.logger,
            }),
        },
        {
          provide: TRUST,
          useFactory: () =>
            new TrustService(deps.db, {
              admins: deps.config.platformAdmins,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: INBOX,
          useFactory: () => {
            const clock = deps.clock ? { clock: deps.clock } : {};
            return new InboxService(deps.db, {
              ...clock,
              alerts: new GameAlertsService(deps.db, clock),
              briefs: new AgentBoardStore(deps.db, deps.clock ?? (() => new Date())),
            });
          },
        },
        {
          provide: STUDIO,
          inject: [AUDIT_LOG, ORGS, PROJECTS],
          useFactory: (audit: AuditLogService, orgs: OrgsService, projects: ProjectsService) => {
            const games = gameLookup(deps);
            return new StudioLinkService(deps.db, audit, orgs, {
              webBaseUrl: deps.config.appUrl,
              matchPrivateAddresses: !deps.config.isProduction,
              experiences: {
                projectForUniverse: (orgId, universeId) =>
                  projects.findByUniverse(orgId, universeId),
                game: (universeId) => games.game(universeId),
                create: (ctx, input, request) =>
                  projects.create(
                    ctx,
                    { name: input.name, robloxUniverseId: input.universeId },
                    request,
                    { via: 'STUDIO', label: null },
                  ),
              },
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
          },
        },
        {
          provide: EXPERIENCE_CANDIDATES,
          inject: [AUDIT_LOG, ORGS, PROJECTS],
          useFactory: (audit: AuditLogService, orgs: OrgsService, projects: ProjectsService) =>
            new ExperienceCandidatesService(deps.db, audit, orgs, projects, gameLookup(deps), {
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: AGENT_TOKENS,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new AgentTokenService(deps.db, audit, orgs, {
              mcpUrl: deps.config.mcpUrl,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: CLI_LOGIN,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new CliLoginService(deps.db, audit, orgs, {
              webBaseUrl: deps.config.appUrl,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: MCP,
          inject: [
            WORK,
            PROJECTS,
            AUDITS,
            INSIGHTS,
            EXPERIENCE_CANDIDATES,
            WORK_SESSIONS,
            ANALYTICS_QUERY,
            ANALYTICS_ANOMALIES,
            AUDIT_LOG,
            ORGS,
            ANALYTICS_SAVED,
            AGENTS,
          ],
          useFactory: (
            work: WorkService,
            projects: ProjectsService,
            audits: AuditsService,
            insights: InsightsService,
            experiences: ExperienceCandidatesService,
            workLog: WorkSessionsService,
            query: AnalyticsQueryService,
            anomalies: AnomaliesService,
            audit: AuditLogService,
            orgs: OrgsService,
            saved: SavedAnalysesService,
            agents: AgentsService,
          ) =>
            new McpServer(work, projects, audits, {
              team: {
                createStarter: (ctx, input, source) =>
                  agents.createStarterForTool(ctx, input, source),
                reportPlaytest: (ctx, input, source) => agents.reportPlaytest(ctx, input, source),
              },
              setupGuide: async (ctx, input) => {
                const guideDeps = {
                  projects,
                  sdk: new SdkService(deps.db, orgs, audit),
                  saved,
                  experiments: new ExperimentsService(deps.db, orgs, audit, featureLimits),
                };
                const project = input.projectId
                  ? await projects.get(ctx, input.projectId)
                  : await projectForUniverse(projects, ctx, input.universeId ?? '');
                return buildSetupGuide(guideDeps, ctx, project);
              },
              saveSetupFunnel: async (ctx, projectId, name, definition) => {
                const result = await saved.upsertStudioFunnel(ctx, projectId, name, definition);
                return { id: result.analysis.id, created: result.created };
              },
              version: '0.1.0',
              appUrl: deps.config.appUrl,
              insights,
              playbook: new PlaybookService(deps.db, orgs, insights),
              memory: new GameMemoryService(deps.db, orgs),
              market: new MarketService(deps.db, marketSource(deps)),
              analytics: analyticsAgentTools({
                query,
                anomalies,
                experiments: new ExperimentsService(deps.db, orgs, audit, featureLimits),
                sdk: new SdkService(deps.db, orgs, audit),
                feedback: new GameFeedbackService(
                  deps.db,
                  orgs,
                  audit,
                  deps.clock ? { clock: deps.clock } : {},
                ),
              }),
              experiences,
              workLog,
            }),
        },
        {
          provide: PROJECTS,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new ProjectsService(deps.db, audit, orgs, {
              gameAllowance: (orgId) => accountLimits(limitsRef).games(orgId),
            }),
        },
        {
          provide: WORK,
          inject: [AUDIT_LOG, ORGS],
          useFactory: (audit: AuditLogService, orgs: OrgsService) =>
            new WorkService(deps.db, audit, orgs, deps.clock ? { clock: deps.clock } : {}),
        },
        {
          provide: WORK_SESSIONS,
          inject: [AUDIT_LOG, ORGS, WORK],
          useFactory: (audit: AuditLogService, orgs: OrgsService, work: WorkService) =>
            new WorkSessionsService(
              deps.db,
              audit,
              orgs,
              work,
              deps.clock ? { clock: deps.clock } : {},
            ),
        },
        {
          provide: REVIEWS,
          inject: [AUDIT_LOG, ORGS, CREDITS],
          useFactory: (audit: AuditLogService, orgs: OrgsService, credits: CreditsService) => {
            const model =
              deps.reviewModel !== undefined
                ? deps.reviewModel
                : createReviewModel(
                    { ...deps.config.assistant, apiKey: deps.config.assistant.apiKey ?? null },
                    deps.config.nodeEnv,
                  );
            const jobRuns = deps.jobs ? new JobRunsService(deps.db, deps.jobs, JOBS) : null;
            let service: ReviewService | null = null;
            const scheduler: ReviewScheduler = {
              scheduleReview: async (orgId, projectId, reviewId, requestedById) => {
                if (jobRuns) {
                  await jobRuns.enqueue(
                    orgId,
                    'review.run',
                    { reviewId },
                    { idempotencyKey: reviewId, projectId, requestedById },
                  );
                  return;
                }
                setImmediate(() => {
                  service
                    ?.execute(orgId, reviewId, { lastAttempt: true })
                    .catch((error: unknown) => {
                      deps.logger.warn({ err: error, reviewId }, 'inline AI review failed');
                    });
                });
              },
            };
            const freeAudit = new FreeAuditService({
              allowance: deps.config.billing.freeAuditAllowance,
              maxConcurrent: deps.config.billing.freeAuditMaxConcurrent,
              globalDailyCap: deps.config.billing.freeAuditOrgDailyCap,
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
            const globalCap = deps.config.billing.freeAuditGlobalDailyCap;
            service = new ReviewService(deps.db, audit, orgs, {
              model,
              encryptor: deps.kms ? new EnvelopeEncryptor(deps.kms) : null,
              scheduler,
              meter: deps.config.billing.metering ? credits : null,
              hostedAi: (orgId) =>
                withTenant(deps.db, orgId, (tx) => credits.hostedModelAccess(tx, orgId)),
              freeAudit: {
                tryConsume: (tx, orgId) => freeAudit.tryConsume(tx, orgId),
                refund: (tx, orgId) => freeAudit.refund(tx, orgId),
                balance: (tx, orgId) => freeAudit.balance(tx, orgId),
                assertGlobalCap:
                  globalCap === null
                    ? undefined
                    : async () => {
                        const since = new Date(
                          (deps.clock?.() ?? new Date()).getTime() - 86_400_000,
                        );
                        const count = await withPlatformAdmin(deps.db, (tx) =>
                          tx.aiReview.count({ where: { createdAt: { gte: since } } }),
                        );
                        if (count >= globalCap) {
                          throw new AppError(
                            'rate_limited',
                            'AI review is temporarily at capacity. Try again later.',
                          );
                        }
                      },
              },
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
            return service;
          },
        },
        {
          provide: FIXES,
          inject: [AUDIT_LOG, ORGS, CREDITS],
          useFactory: (audit: AuditLogService, orgs: OrgsService, credits: CreditsService) => {
            const model =
              deps.reviewModel !== undefined
                ? deps.reviewModel
                : createReviewModel(
                    { ...deps.config.assistant, apiKey: deps.config.assistant.apiKey ?? null },
                    deps.config.nodeEnv,
                  );
            const jobRuns = deps.jobs ? new JobRunsService(deps.db, deps.jobs, JOBS) : null;
            let service: FixService | null = null;
            const scheduler: FixScheduler = {
              scheduleFix: async (orgId, projectId, fixId, requestedById) => {
                if (jobRuns) {
                  await jobRuns.enqueue(
                    orgId,
                    'fix.run',
                    { fixId },
                    { idempotencyKey: fixId, projectId, requestedById },
                  );
                  return;
                }
                setImmediate(() => {
                  service?.execute(orgId, fixId, { lastAttempt: true }).catch((error: unknown) => {
                    deps.logger.warn({ err: error, fixId }, 'inline AI fix suggestions failed');
                  });
                });
              },
            };
            service = new FixService(deps.db, audit, orgs, {
              model,
              encryptor: deps.kms ? new EnvelopeEncryptor(deps.kms) : null,
              scheduler,
              meter: deps.config.billing.metering ? credits : null,
              hostedAi: (orgId) =>
                withTenant(deps.db, orgId, (tx) => credits.hostedModelAccess(tx, orgId)),
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
            return service;
          },
        },
        {
          provide: AUDITS,
          inject: [AUDIT_LOG, ORGS, PROJECTS, REVIEWS],
          useFactory: (
            audit: AuditLogService,
            orgs: OrgsService,
            projects: ProjectsService,
            reviews: ReviewService,
          ) =>
            new AuditsService(deps.db, audit, orgs, projects, {
              reviewer: reviews,
              onFinished: async (orgId, projectId) => {
                try {
                  await agentsRef.current?.onAuditFinished(orgId, projectId);
                } catch (error) {
                  deps.logger.warn({ err: error, projectId }, 'audit agents could not start');
                }
              },
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
        {
          provide: AGENTS,
          inject: [
            AUDIT_LOG,
            ORGS,
            WORK,
            PROJECTS,
            AUDITS,
            INSIGHTS,
            CREDITS,
            ANALYTICS_QUERY,
            ANALYTICS_ANOMALIES,
          ],
          useFactory: (
            audit: AuditLogService,
            orgs: OrgsService,
            work: WorkService,
            projects: ProjectsService,
            audits: AuditsService,
            insights: InsightsService,
            credits: CreditsService,
            query: AnalyticsQueryService,
            anomalies: AnomaliesService,
          ) => {
            const gameMemory = new GameMemoryService(deps.db, orgs);
            const model =
              deps.agentModel !== undefined
                ? deps.agentModel
                : createAgentModel(
                    { ...deps.config.assistant, apiKey: deps.config.assistant.apiKey ?? null },
                    deps.config.nodeEnv,
                  );
            const jobRuns = deps.jobs ? new JobRunsService(deps.db, deps.jobs, JOBS) : null;
            let service: AgentsService | null = null;
            const scheduler: AgentScheduler = {
              scheduleRun: async (orgId, runId, actorId, projectId) => {
                if (jobRuns) {
                  await jobRuns.enqueue(
                    orgId,
                    'agent.run',
                    { runId },
                    { idempotencyKey: runId, projectId, requestedById: actorId },
                  );
                  return;
                }
                setImmediate(() => {
                  service
                    ?.executeRun(orgId, runId, { lastAttempt: true })
                    .catch((error: unknown) => {
                      deps.logger.warn({ err: error, runId }, 'inline agent run failed');
                    });
                });
              },
            };
            const settings = {
              ...deps.config.assistant,
              apiKey: deps.config.assistant.apiKey ?? null,
            };
            service = new AgentsService(deps.db, audit, orgs, {
              model,
              roster: createModelRoster(settings, deps.config.nodeEnv, model),
              modelAccessForOrg: (orgId) =>
                withTenant(deps.db, orgId, (tx) => credits.hostedModelAccess(tx, orgId)),
              tools: buildTools(
                {
                  work,
                  projects,
                  findings: audits,
                  insights,
                  playbook: new PlaybookService(deps.db, orgs, insights),
                  memory: gameMemory,
                  docs: new DocsService(deps.db, orgs),
                  market: new MarketService(deps.db, marketSource(deps)),
                  analytics: analyticsAgentTools({
                    query,
                    anomalies,
                    experiments: new ExperimentsService(deps.db, orgs, audit, featureLimits),
                    sdk: new SdkService(deps.db, orgs, audit),
                    feedback: new GameFeedbackService(
                      deps.db,
                      orgs,
                      audit,
                      deps.clock ? { clock: deps.clock } : {},
                    ),
                  }),
                },
                { appUrl: deps.config.appUrl },
              ),
              scheduler,
              drafts: work,
              meter: deps.config.billing.metering ? credits : null,
              memory: gameMemory,
              ...(deps.clock ? { clock: deps.clock } : {}),
            });
            agentsRef.current = service;
            return service;
          },
        },
        {
          provide: PROFILE,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) => new ProfileService(deps.db, orgs),
        },
        {
          provide: DOCS,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) => new DocsService(deps.db, orgs),
        },
        {
          provide: ANALYTICS_QUERY,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) =>
            new AnalyticsQueryService(deps.db, orgs, {
              ...(deps.clock ? { clock: deps.clock } : {}),
              segments: segmentQueryFilter(deps.clock),
            }),
        },
        { provide: FEATURE_LIMITS, useValue: featureLimits },
        {
          provide: ANALYTICS_SAVED,
          inject: [ORGS, FEATURE_LIMITS],
          useFactory: (orgs: OrgsService, limits: FeatureLimits) =>
            new SavedAnalysesService(deps.db, orgs, limits),
        },
        {
          provide: ANALYTICS_DASHBOARDS,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) =>
            new DashboardsService(deps.db, orgs, deps.clock ? { clock: deps.clock } : {}),
        },
        {
          provide: ANALYTICS_ANOMALIES,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) =>
            new AnomaliesService(deps.db, orgs, deps.clock ? { clock: deps.clock } : {}),
        },
        {
          provide: MEMBER_LAYOUT,
          inject: [ORGS],
          useFactory: (orgs: OrgsService) => new MemberLayoutService(deps.db, orgs),
        },
        {
          provide: LIBRARY,
          inject: [ORGS, AGENTS],
          useFactory: (orgs: OrgsService, agents: AgentsService) =>
            new LibraryService(deps.db, orgs, agents, {
              // Nothing sends these emails yet. Switch to `deps.config.mail.smtpUrl ? 'on' : 'off'`
              // once the digest and alert senders read member preferences.
              emailDelivery: 'off',
              scheduleCheckMinutes: 5,
              ...(deps.clock ? { clock: deps.clock } : {}),
            }),
        },
      ],
      exports: [
        CONFIG,
        LIVE_EVENTS,
        DATABASE,
        LOGGER,
        AUDIT_LOG,
        SYSTEM_LOG,
        IDENTITY,
        POLICIES,
        MFA,
        SOCIAL,
        PASSKEYS,
        ACCOUNT_EMAIL,
        ACCOUNT_CHANGE,
        ORGS,
        GAME_TEAMS,
        STUDIO_MODULES_SERVICE,
        CONNECTIONS,
        ASSISTANT,
        STUDIO,
        EXPERIENCE_CANDIDATES,
        HEALTH,
        INSIGHTS,
        HOME_INSIGHTS,
        GAME_STORE,
        PLAYBOOK,
        GAME_MEMORY,
        GAME_GOALS,
        CAMPAIGNS,
        FUNDING,
        ANALYTICS_WEBHOOKS,
        ANALYTICS_INGEST,
        ANALYTICS_SDK,
        GAME_FEEDBACK,
        REVIEWS,
        FIXES,
        PROJECTS,
        AUDITS,
        WORK,
        WORK_SESSIONS,
        SHOWCASE,
        MARKET,
        MARKET_DISCOVERY,
        MARKET_WATCH,
        MARKET_LOOKUP,
        LIVE_STATS,
        AGENT_TOKENS,
        CLI_LOGIN,
        AGENTS,
        CREDITS,
        BILLING,
        CLI_CHAT,
        FEATURE_LIMITS,
        PLATFORM_ADMIN,
        PLATFORM_OPS,
        MAILER,
        ACCOUNT_ERASURE,
        ACCESS,
        REFERRALS,
        LIBRARY,
        MEMBER_LAYOUT,
        PROFILE,
        DOCS,
        MCP,
        CONTACT,
        WAITLIST,
        TRUST,
        INBOX,
        ANALYTICS_QUERY,
        ANALYTICS_SAVED,
        ANALYTICS_DASHBOARDS,
        ANALYTICS_ANOMALIES,
      ],
    };
  }
}

@Module({})
export class AppModule {
  static forRoot(deps: AppDependencies): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CoreModule.register(deps),
        HealthModule,
        AuthModule,
        OrgsModule,
        AuditLogModule,
        ProjectsModule,
        ConnectionsModule,
        AssistantModule,
        StudioModule,
        LiveModule,
        McpModule,
        CliModule,
        AgentsModule,
        BillingModule,
        AdminModule,
        LibraryModule,
        GameHealthModule,
        InsightsModule,
        FundingModule,
        AnalyticsIngestModule,
        ExperimentationModule,
        AnalyticsModule,
        PublicModule,
        MarketModule,
        TrustModule,
        WorkModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_GUARD, useClass: PolicyGuard },
        { provide: APP_GUARD, useClass: GameAccessGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
      ],
    };
  }
}

/** Plan limits on games and studios, once billing exists (see limitsRef in CoreModule). */
function accountLimits(ref: { current: AccountLimits | null }): AccountLimits {
  if (!ref.current) throw new Error('Plan limits are not ready yet.');
  return ref.current;
}
