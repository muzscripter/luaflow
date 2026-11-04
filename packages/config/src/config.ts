import { z } from 'zod';

const LimitEntrySchema = z
  .object({
    games: z.number().int().min(0).max(100_000).nullable().optional(),
    studios: z.number().int().min(0).max(1_000).nullable().optional(),
  })
  .strict();
const PlanLimitsOverrideSchema = z
  .object({
    FREE: LimitEntrySchema.optional(),
    CREATOR: LimitEntrySchema.optional(),
    STUDIO: LimitEntrySchema.optional(),
    STUDIO_PRO: LimitEntrySchema.optional(),
  })
  .strict();

const AiTermsEntrySchema = z
  .object({
    monthlyCredits: z.number().int().min(0).max(1_000_000).optional(),
    cliChat: z.boolean().optional(),
    setupCredits: z.number().int().min(0).max(100_000).optional(),
    hardSpendCap: z.number().int().min(0).max(10_000_000).nullable().optional(),
    cliMessages: z.number().int().min(0).max(1_000_000).optional(),
    hostedTiers: z
      .array(z.enum(['lite', 'plus', 'max']))
      .max(3)
      .optional(),
  })
  .strict();
const AiPlanTermsSchema = z
  .object({
    FREE: AiTermsEntrySchema.optional(),
    CREATOR: AiTermsEntrySchema.optional(),
    STUDIO: AiTermsEntrySchema.optional(),
    STUDIO_PRO: AiTermsEntrySchema.optional(),
  })
  .strict();

const booleanString = z.enum(['true', 'false']).transform((value) => value === 'true');

const commaList = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0),
);

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).optional(),
  // Exact origins allowed to call the API with credentials (the web app).
  WEB_ORIGINS: z
    .string()
    .default('https://shiplua.com,https://luaflow-web.onrender.com')
    .pipe(commaList)
    .pipe(z.array(z.url()).min(1)),
  // Number of trusted reverse proxies in front of the API (for client IP resolution).
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  SESSION_COOKIE_SECURE: booleanString.default(true),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  SESSION_IDLE_TIMEOUT_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .default(24 * 7),
  // Optional pepper mixed into SHA-256 of client IPs on policy-acceptance proof rows.
  POLICY_IP_HASH_PEPPER: z.string().max(128).optional(),
  LOGIN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(1000).default(10),
  GLOBAL_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(100_000).default(300),
  // Login flood protection: Cloudflare Turnstile keys (both or neither) and when to ask for it.
  TURNSTILE_SITE_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  TURNSTILE_SECRET_KEY: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  /** Failed sign-ins across all accounts per window that turn the human check on for everyone. */
  LOGIN_CHALLENGE_GLOBAL_FAILURES: z.coerce.number().int().min(1).max(1_000_000).default(50),
  /** Failed sign-ins for one email per window before that email needs the human check. */
  LOGIN_CHALLENGE_EMAIL_FAILURES: z.coerce.number().int().min(1).max(100).default(3),
  LOGIN_CHALLENGE_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  TRUSTED_DEVICE_DAYS: z.coerce.number().int().min(1).max(400).default(90),
  /** Argon2 hashes at once per API process, and callers allowed to wait for one. */
  PASSWORD_HASH_CONCURRENCY: z.coerce.number().int().min(1).max(64).default(4),
  PASSWORD_HASH_QUEUE: z.coerce.number().int().min(0).max(1000).default(16),
  /** BullMQ jobs each worker process runs at once, across every queue. Keep low on Starter. */
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(2),
  // Error reporting (Sentry). Off when unset. Only errors are sent, stripped of request data.
  SENTRY_DSN: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined)
    .pipe(z.url().optional()),
  // Set by Render on every deploy; tags Sentry events with the commit.
  RENDER_GIT_COMMIT: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Base URL of the web app, used in emailed links. Defaults to the first WEB_ORIGINS entry.
  APP_URL: z.url().optional(),
  // Compatibility name for deployments that use WEB_URL for public links.
  WEB_URL: z.url().optional(),
  // Outbound email. Without SMTP_URL, production cannot send mail and development writes
  // messages to DEV_MAIL_DIR instead of delivering them.
  SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
  MAIL_FROM: z.string().min(3).max(200).optional(),
  DEV_MAIL_DIR: z.string().min(1).default('.dev-mail'),
  // DEVELOPMENT ONLY: 32 random bytes, base64, wrapping data keys for encrypted secrets
  // (authenticator apps, provider credentials). Production uses a managed KMS instead.
  LOCAL_DEV_KMS_KEY: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  // Production key service: comma-separated base64 32-byte master keys, newest first. The first
  // encrypts; the rest only decrypt (rotation). Generate with `openssl rand -base64 32`.
  SHIPLUA_KMS_KEYS: z
    .string()
    .optional()
    .transform((value) =>
      (value ?? '')
        .split(',')
        .map((key) => key.trim())
        .filter(Boolean),
    ),
  // Roblox. "http" talks to Roblox; "mock" is a labeled local fake for development; "off"
  // disables connections. Defaults to http with OAuth credentials, else mock outside production.
  ROBLOX_ADAPTER: z.enum(['http', 'mock', 'off']).optional(),
  ROBLOX_OAUTH_CLIENT_ID: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  ROBLOX_OAUTH_CLIENT_SECRET: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  // Must match a redirect URL registered on the Roblox OAuth app exactly.
  ROBLOX_OAUTH_REDIRECT_URI: z.url().optional(),
  ROBLOX_API_BASE_URL: z.url().default('https://apis.roblox.com'),
  // Owner sets true after Roblox publishes the OAuth app past the 10-user private beta.
  // Drives the /security marketing badge (Pending Roblox approval → Live). Does not change
  // encryption or connection behavior.
  ROBLOX_OAUTH_REVIEWED: booleanString.default(false),
  // "Sign in with Roblox" reuses the OAuth client above and is on when that client is set.
  // Redirect URL to register: <API_PUBLIC_URL>/v1/auth/oauth/roblox/callback
  ROBLOX_SIGN_IN: booleanString.default(true),
  // When true, workspace OWNER/ADMIN must have two-step on before org actions. Defaults on in
  // production; set explicitly in tests that cover the gate.
  MFA_REQUIRE_PRIVILEGED: booleanString.optional(),
  // Studio assistant. "anthropic" calls Claude; "mock" returns labelled demo answers for
  // development; "off" hides it. Defaults to anthropic with a key, else mock outside production.
  ASSISTANT_PROVIDER: z.enum(['anthropic', 'mock', 'off']).optional(),
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  // The cheapest capable model by default, to keep AI usage low. Members can still pick the larger
  // models below per conversation.
  ASSISTANT_MODEL: z.string().min(1).max(64).default('claude-haiku-5-5'),
  // Other models members may pick per conversation, comma separated. The default is always offered.
  ASSISTANT_MODELS: z
    .string()
    .optional()
    .default('claude-sonnet-5-5,claude-opus-5-5')
    .transform((value) =>
      (value ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    )
    .pipe(
      z
        .array(
          z
            .string()
            .max(64)
            .regex(/^[a-z0-9][a-z0-9.-]*$/, 'Use model ids like claude-sonnet-5-5'),
        )
        .max(8),
    ),
  // Public origin of this API, used to build the default OAuth redirect URL.
  API_PUBLIC_URL: z.url().optional(),

  // Public website: where contact-page messages are forwarded, and where showcase numbers come from.
  CONTACT_INBOX: z.email().optional(),
  SHOWCASE_SOURCE: z.enum(['roblox', 'demo', 'off']).default('roblox'),
  // Market: where public numbers for tracked Roblox games come from. Off until turned on, because
  // the worker then polls Roblox's public endpoints (docs/research/MARKET_DATA_SOURCES.md).
  MARKET_SOURCE: z.enum(['roblox', 'demo', 'off']).default('off'),
  // Trend insights leave out mega games: the top N by weekly average, or any at this average.
  MARKET_MEGA_TOP: z.coerce.number().int().min(1).max(10_000).default(100),
  MARKET_MEGA_AVG: z.coerce.number().min(1).default(20_000),
  // Daily AI trend cards: one model call a day on the server's ANTHROPIC_API_KEY. The daily
  // token cap is hard (0 turns the cards off); the output cap bounds the one answer.
  MARKET_BRIEF_DAILY_TOKENS: z.coerce.number().int().min(0).max(1_000_000).default(20_000),
  MARKET_BRIEF_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(200).max(8_000).default(1_500),
  MARKET_BRIEF_MODEL: z
    .string()
    .regex(/^[a-z0-9.-]{3,64}$/)
    .default('claude-haiku-5-5'),
  // Today's insights on Home: one call per studio per day on the server's ANTHROPIC_API_KEY,
  // charged to the studio's credits. The per-studio daily token cap is hard (0 = template words
  // only); the output cap bounds the one answer.
  HOME_INSIGHTS_DAILY_TOKENS: z.coerce.number().int().min(0).max(100_000).default(6_000),
  HOME_INSIGHTS_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(200).max(4_000).default(900),
  HOME_INSIGHTS_MODEL: z
    .string()
    .regex(/^[a-z0-9.-]{3,64}$/)
    .default('claude-haiku-5-5'),

  // Credits. With metering on, every hosted AI job holds studio credits before it starts and
  // is charged what the model measurably used. 1 credit = 1 cent of list cost × the markup.
  AI_METERING: booleanString.default(true),
  AI_CREDIT_MARKUP: z.coerce.number().min(1).max(10).default(1.5),
  AI_MAX_CONCURRENT_JOBS: z.coerce.number().int().min(1).max(50).default(3),
  // Free AI-review runs per eligible studio that skip the AI credit hold (1 credit = 1 review).
  FREE_AUDIT_ALLOWANCE: z.coerce.number().int().min(0).max(100).default(2),
  FREE_AUDIT_MAX_CONCURRENT: z.coerce.number().int().min(1).max(20).default(2),
  // Per-studio AI reviews started in a rolling 24h window (abuse cap; not fingerprinting).
  FREE_AUDIT_ORG_DAILY_CAP: z.coerce.number().int().min(1).max(10_000).default(20),
  // Platform-wide AI reviews in 24h; omit or 0 to disable the global cap.
  FREE_AUDIT_GLOBAL_DAILY_CAP: z.coerce.number().int().min(0).max(1_000_000).default(0),
  // Limited demo experience (separate from Early Access invite-only). Off until enabled.
  DEMO_ENABLED: booleanString.default(false),
  DEMO_AI_JOB_CAP: z.coerce.number().int().min(1).max(100).default(5),
  /**
   * Overrides the per-plan game and studio limits, as JSON, e.g.
   * {"FREE":{"games":1,"studios":1},"CREATOR":{"games":5,"studios":3}}; null means no limit.
   */
  PLAN_LIMITS_OVERRIDE: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value?.trim()) return {};
      try {
        return PlanLimitsOverrideSchema.parse(JSON.parse(value));
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'PLAN_LIMITS_OVERRIDE must be JSON like {"FREE":{"games":1,"studios":1}}',
        });
        return z.NEVER;
      }
    }),
  // Hosted-AI terms per plan, replacing the defaults in packages/billing/src/ai-access.ts:
  // {"FREE":{"setupCredits":50,"hardSpendCap":500,"cliMessages":30},"CREATOR":{"monthlyCredits":1000}}
  AI_PLAN_TERMS: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value?.trim()) return {};
      try {
        return AiPlanTermsSchema.parse(JSON.parse(value));
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'AI_PLAN_TERMS must be JSON like {"FREE":{"setupCredits":50,"cliChat":false}}',
        });
        return z.NEVER;
      }
    }),
  // Which shipLua tier (lite | plus | max) each hosted model id sits in, e.g.
  // {"claude-haiku-5-5":"lite"}. Unlisted models follow their family (Haiku Lite, Sonnet Plus,
  // Opus/Fable Max), so a new provider's model can join a tier without a code change.
  AI_MODEL_TIERS: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value?.trim()) return {};
      try {
        return z
          .record(z.string().min(1).max(100), z.enum(['lite', 'plus', 'max']))
          .parse(JSON.parse(value));
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'AI_MODEL_TIERS must be JSON like {"claude-haiku-5-5":"lite"}',
        });
        return z.NEVER;
      }
    }),
  // Count limits per plan on things that cost to run, e.g.
  // {"FREE":{"funnels":{"max":1,"per":"studio"}},"CREATOR":{"experiments":{"max":5,"per":"game"}}}.
  PLAN_FEATURE_LIMITS: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value?.trim()) return {};
      const cap = z
        .object({ max: z.number().int().min(0).max(10_000), per: z.enum(['studio', 'game']) })
        .strict();
      const entry = z.object({ funnels: cap.optional(), experiments: cap.optional() }).strict();
      try {
        return z
          .object({
            FREE: entry.optional(),
            CREATOR: entry.optional(),
            STUDIO: entry.optional(),
            STUDIO_PRO: entry.optional(),
          })
          .strict()
          .parse(JSON.parse(value));
      } catch {
        ctx.addIssue({
          code: 'custom',
          message:
            'PLAN_FEATURE_LIMITS must be JSON like {"FREE":{"funnels":{"max":1,"per":"studio"}}}',
        });
        return z.NEVER;
      }
    }),
  DEMO_DURATION_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  // Emails studio owners about failed payments, trial endings and paused AI. Off until the
  // owner approves sending real customer email.
  BILLING_EMAILS: booleanString.default(false),

  // Payments (Stripe). Without STRIPE_SECRET_KEY the billing page says payments are off.
  // Live keys (sk_live_) are refused unless STRIPE_ALLOW_LIVE=true, which only the owner sets.
  STRIPE_SECRET_KEY: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  STRIPE_ALLOW_LIVE: booleanString.default(false),
  STRIPE_PRICE_CREATOR: z.string().startsWith('price_').optional(),
  STRIPE_PRICE_STUDIO: z.string().startsWith('price_').optional(),
  STRIPE_PRICE_STUDIO_PRO: z.string().startsWith('price_').optional(),
  STRIPE_PRICE_CREDITS_1000: z.string().startsWith('price_').optional(),
  STRIPE_PRICE_CREDITS_3000: z.string().startsWith('price_').optional(),

  // Platform administrators (the shipLua team), by verified email. Empty means no /admin access.
  PLATFORM_ADMIN_EMAILS: commaList.pipe(z.array(z.email())).default([]),

  // Who may create an account when the admin "invite-only" switch has never been set:
  // "invite" (default) needs an invite code, "open" lets anyone sign up. The admin switch
  // overrides it once set. Platform admins can always create their own account.
  REGISTRATION: z.enum(['invite', 'open']).default('invite'),
});

type Env = z.infer<typeof EnvSchema>;

export interface AppConfig {
  nodeEnv: Env['NODE_ENV'];
  isProduction: boolean;
  api: { host: string; port: number; trustProxyHops: number };
  databaseUrl: string;
  redisUrl: string | undefined;
  webOrigins: readonly string[];
  session: { cookieSecure: boolean; ttlDays: number; idleTimeoutHours: number };
  /** Pepper for hashing client IPs on policy-acceptance rows (never log this). */
  policyIpHashPepper: string | undefined;
  rateLimits: { loginPerMinute: number; globalPerMinute: number };
  /** Human check and Argon2 limits for sign-in. No Turnstile keys = rate limits only. */
  loginGate: {
    turnstile: { siteKey: string; secretKey: string } | null;
    globalFailures: number;
    emailFailures: number;
    windowMinutes: number;
    trustedDeviceDays: number;
    hashConcurrency: number;
    hashQueue: number;
  };
  /** Max concurrent BullMQ jobs per worker process (each queue shares this cap). */
  workerConcurrency: number;
  logLevel: Env['LOG_LEVEL'];
  /** Sentry error reporting; dsn undefined means off. */
  sentry: { dsn: string | undefined; release: string | undefined };
  appUrl: string;
  /** Public MCP endpoint that Claude Code, Codex and Cursor connect to. */
  mcpUrl: string;
  /** Base of the public webhook URLs members paste into Creator Hub. */
  webhookBaseUrl: string;
  mail: { smtpUrl: string | undefined; from: string | undefined; devOutboxDir: string };
  kms: { localDevKey: string | undefined; secretKeys: string[] };
  roblox: {
    adapter: 'http' | 'mock' | 'off';
    clientId: string | undefined;
    clientSecret: string | undefined;
    redirectUri: string;
    allowedRedirectUris: readonly string[];
    apiBaseUrl: string;
    /** True once the owner confirms Roblox finished OAuth app review. */
    oauthReviewed: boolean;
  };
  /** OWNER/ADMIN must enroll two-step before privileged org actions. */
  mfaRequirePrivileged: boolean;
  /** OAuth clients for "Sign in with …"; null when not configured. */
  signIn: {
    roblox: { clientId: string; clientSecret: string; redirectUri: string; baseUrl: string } | null;
  };
  assistant: {
    provider: 'anthropic' | 'mock' | 'off';
    apiKey: string | undefined;
    model: string;
    /** Models a member may pick per conversation, the default first. */
    models: string[];
    /** shipLua tier per model id (AI_MODEL_TIERS); unlisted models follow their family. */
    modelTiers: Record<string, 'lite' | 'plus' | 'max'>;
  };
  site: {
    contactInbox: string | undefined;
    showcaseSource: 'roblox' | 'demo' | 'off';
    marketSource: 'roblox' | 'demo' | 'off';
    marketMegaTop: number;
    marketMegaAvg: number;
    marketBrief: { dailyTokens: number; maxOutputTokens: number; model: string };
  };
  /** Today's insights on Home: per-studio daily cap for the one AI call (0 = template only). */
  homeInsights: { dailyTokens: number; maxOutputTokens: number; model: string };
  billing: {
    /** Per-plan game and studio limits that replace the plan catalog's. */
    planLimitsOverride: Partial<
      Record<
        'FREE' | 'CREATOR' | 'STUDIO' | 'STUDIO_PRO',
        { games?: number | null; studios?: number | null }
      >
    >;
    /** Per-plan hosted-AI terms: allowance, CLI chat, setup credit, hard spend cap. */
    aiTerms: z.infer<typeof AiPlanTermsSchema>;
    /** Per-plan count limits (PLAN_FEATURE_LIMITS); unset plans use the defaults in billing. */
    featureLimits: Partial<
      Record<
        'FREE' | 'CREATOR' | 'STUDIO' | 'STUDIO_PRO',
        Partial<Record<'funnels' | 'experiments', { max: number; per: 'studio' | 'game' }>>
      >
    >;
    metering: boolean;
    emails: boolean;
    creditMarkup: number;
    maxConcurrentJobs: number;
    /** Free AI-review runs granted to new studios (skip AI credit hold). */
    freeAuditAllowance: number;
    freeAuditMaxConcurrent: number;
    freeAuditOrgDailyCap: number;
    /** Null when the platform-wide 24h cap is disabled. */
    freeAuditGlobalDailyCap: number | null;
    /** Limited demo experience; separate from Early Access invite-only. */
    demoEnabled: boolean;
    demoAiJobCap: number;
    demoDurationDays: number;
    /** Null when payments are not set up. */
    stripe: {
      secretKey: string;
      webhookSecret: string | undefined;
      mode: 'test' | 'live';
      prices: {
        CREATOR?: string;
        STUDIO?: string;
        STUDIO_PRO?: string;
        credits_1000?: string;
        credits_3000?: string;
      };
    } | null;
  };
  /** Lower-cased emails allowed into /admin (with a verified email and MFA). */
  platformAdmins: readonly string[];
  /** Sign-up default until an admin sets the invite-only switch. */
  registration: 'invite' | 'open';
}

export class ConfigError extends Error {
  constructor(readonly issues: readonly string[]) {
    // Issue messages name variables, never their values.
    super(`Invalid configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

export function loadConfig(source: Record<string, string | undefined> = process.env): AppConfig {
  // `KEY=` in a .env file means "not set", as .env.example tells people to leave optional keys blank.
  const present = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ''),
  );
  const parsed = EnvSchema.safeParse(present);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
  }
  const env = parsed.data;
  const isProduction = env.NODE_ENV === 'production';

  const problems: string[] = [];
  if (isProduction && !env.SESSION_COOKIE_SECURE) {
    problems.push('SESSION_COOKIE_SECURE: must be true in production');
  }
  if (isProduction && env.WEB_ORIGINS.some((origin) => !origin.startsWith('https://'))) {
    problems.push('WEB_ORIGINS: production origins must use https');
  }
  if (isProduction && !env.REDIS_URL) {
    problems.push('REDIS_URL: required in production for shared rate limiting');
  }
  if (env.SMTP_URL && !env.MAIL_FROM) {
    problems.push('MAIL_FROM: required when SMTP_URL is set');
  }
  const configuredAppUrl = new URL(
    env.APP_URL ??
      env.WEB_URL ??
      (isProduction ? 'https://shiplua.com' : env.WEB_ORIGINS[0]) ??
      'http://localhost:3000',
  ).origin;
  const appUrl =
    isProduction && configuredAppUrl === 'https://luaflow-web.onrender.com'
      ? 'https://shiplua.com'
      : configuredAppUrl;
  if (isProduction && !appUrl.startsWith('https://')) {
    problems.push('APP_URL: must use https in production');
  }
  if (isProduction && env.LOCAL_DEV_KMS_KEY) {
    problems.push('LOCAL_DEV_KMS_KEY: must not be set in production');
  }
  if (
    env.LOCAL_DEV_KMS_KEY !== undefined &&
    Buffer.from(env.LOCAL_DEV_KMS_KEY, 'base64').length !== 32
  ) {
    problems.push('LOCAL_DEV_KMS_KEY: must be 32 bytes, base64 encoded');
  }
  if (env.SHIPLUA_KMS_KEYS.some((key) => Buffer.from(key, 'base64').length !== 32)) {
    problems.push('SHIPLUA_KMS_KEYS: every key must be 32 bytes, base64 encoded');
  }
  if (env.LOCAL_DEV_KMS_KEY && env.SHIPLUA_KMS_KEYS.length > 0) {
    problems.push('SHIPLUA_KMS_KEYS: set it or LOCAL_DEV_KMS_KEY, not both');
  }
  // Production must have a real key service: without it MFA and stored Roblox secrets silently
  // look "off" in the UI. Fail boot instead of running half-configured.
  if (isProduction && env.SHIPLUA_KMS_KEYS.length === 0) {
    problems.push(
      'SHIPLUA_KMS_KEYS: required in production (two-step sign-in and encrypted secrets)',
    );
  }
  const hasOAuthClient = Boolean(env.ROBLOX_OAUTH_CLIENT_ID && env.ROBLOX_OAUTH_CLIENT_SECRET);
  const robloxAdapter =
    env.ROBLOX_ADAPTER ?? (hasOAuthClient ? 'http' : isProduction ? 'off' : 'mock');
  if (robloxAdapter === 'mock' && isProduction) {
    problems.push('ROBLOX_ADAPTER: the mock adapter is not allowed in production');
  }
  if (robloxAdapter === 'http' && !hasOAuthClient) {
    problems.push(
      'ROBLOX_OAUTH_CLIENT_ID / ROBLOX_OAUTH_CLIENT_SECRET: required for ROBLOX_ADAPTER=http',
    );
  }
  const configuredApiPublicUrl = new URL(
    env.API_PUBLIC_URL ??
      (isProduction ? 'https://shiplua.com' : `http://localhost:${env.API_PORT}`),
  ).origin;
  const apiPublicUrl =
    isProduction && configuredApiPublicUrl === 'https://luaflow-web.onrender.com'
      ? 'https://shiplua.com'
      : configuredApiPublicUrl;
  const assistantProvider =
    env.ASSISTANT_PROVIDER ?? (env.ANTHROPIC_API_KEY ? 'anthropic' : isProduction ? 'off' : 'mock');
  if (assistantProvider === 'mock' && isProduction) {
    problems.push('ASSISTANT_PROVIDER: the demo assistant is not allowed in production');
  }
  if (assistantProvider === 'anthropic' && !env.ANTHROPIC_API_KEY) {
    problems.push('ANTHROPIC_API_KEY: required for ASSISTANT_PROVIDER=anthropic');
  }
  const redirectUri =
    env.ROBLOX_OAUTH_REDIRECT_URI ?? `${apiPublicUrl}/v1/connections/roblox/oauth/callback`;
  if (isProduction && robloxAdapter === 'http' && !redirectUri.startsWith('https://')) {
    problems.push('ROBLOX_OAUTH_REDIRECT_URI: must use https in production');
  }
  const signInRedirect = (provider: string) => `${apiPublicUrl}/v1/auth/oauth/${provider}/callback`;
  const robloxSignIn =
    env.ROBLOX_SIGN_IN && env.ROBLOX_OAUTH_CLIENT_ID && env.ROBLOX_OAUTH_CLIENT_SECRET
      ? {
          clientId: env.ROBLOX_OAUTH_CLIENT_ID,
          clientSecret: env.ROBLOX_OAUTH_CLIENT_SECRET,
          redirectUri: signInRedirect('roblox'),
          baseUrl: env.ROBLOX_API_BASE_URL,
        }
      : null;
  if (isProduction && robloxSignIn && !apiPublicUrl.startsWith('https://')) {
    problems.push('API_PUBLIC_URL: sign-in with Roblox needs https in production');
  }
  if (isProduction && env.SHOWCASE_SOURCE === 'demo') {
    problems.push('SHOWCASE_SOURCE: the demo showcase is not allowed in production');
  }
  if (isProduction && env.MARKET_SOURCE === 'demo') {
    problems.push('MARKET_SOURCE: the demo market is not allowed in production');
  }
  const stripeKey = env.STRIPE_SECRET_KEY;
  const stripeMode =
    stripeKey?.startsWith('sk_live_') || stripeKey?.startsWith('rk_live_') ? 'live' : 'test';
  if (stripeKey && !/^(sk|rk)_(test|live)_/.test(stripeKey)) {
    problems.push('STRIPE_SECRET_KEY: must be a Stripe secret or restricted key');
  }
  if (stripeKey && stripeMode === 'live' && !env.STRIPE_ALLOW_LIVE) {
    problems.push(
      'STRIPE_SECRET_KEY: live keys charge real cards; set STRIPE_ALLOW_LIVE=true only once the owner has approved production billing',
    );
  }
  if (stripeKey && !env.STRIPE_WEBHOOK_SECRET && isProduction) {
    problems.push('STRIPE_WEBHOOK_SECRET: required with STRIPE_SECRET_KEY in production');
  }
  if (env.STRIPE_WEBHOOK_SECRET && !env.STRIPE_WEBHOOK_SECRET.startsWith('whsec_')) {
    problems.push('STRIPE_WEBHOOK_SECRET: must start with whsec_');
  }
  if (problems.length > 0) {
    throw new ConfigError(problems);
  }
  const prices = Object.fromEntries(
    (
      [
        ['CREATOR', env.STRIPE_PRICE_CREATOR],
        ['STUDIO', env.STRIPE_PRICE_STUDIO],
        ['STUDIO_PRO', env.STRIPE_PRICE_STUDIO_PRO],
        ['credits_1000', env.STRIPE_PRICE_CREDITS_1000],
        ['credits_3000', env.STRIPE_PRICE_CREDITS_3000],
      ] as const
    ).filter(([, value]) => value !== undefined),
  );

  return {
    nodeEnv: env.NODE_ENV,
    isProduction,
    api: { host: env.API_HOST, port: env.API_PORT, trustProxyHops: env.TRUST_PROXY_HOPS },
    databaseUrl: env.DATABASE_URL,
    redisUrl: env.REDIS_URL,
    webOrigins: Object.freeze([
      ...new Set([
        ...env.WEB_ORIGINS.map((origin) => new URL(origin).origin),
        ...(isProduction ? ['https://shiplua.com', 'https://luaflow-web.onrender.com'] : []),
      ]),
    ]),
    session: {
      cookieSecure: env.SESSION_COOKIE_SECURE,
      ttlDays: env.SESSION_TTL_DAYS,
      idleTimeoutHours: env.SESSION_IDLE_TIMEOUT_HOURS,
    },
    policyIpHashPepper: env.POLICY_IP_HASH_PEPPER,
    rateLimits: {
      loginPerMinute: env.LOGIN_RATE_LIMIT_PER_MINUTE,
      globalPerMinute: env.GLOBAL_RATE_LIMIT_PER_MINUTE,
    },
    loginGate: {
      turnstile:
        env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY
          ? { siteKey: env.TURNSTILE_SITE_KEY, secretKey: env.TURNSTILE_SECRET_KEY }
          : null,
      globalFailures: env.LOGIN_CHALLENGE_GLOBAL_FAILURES,
      emailFailures: env.LOGIN_CHALLENGE_EMAIL_FAILURES,
      windowMinutes: env.LOGIN_CHALLENGE_WINDOW_MINUTES,
      trustedDeviceDays: env.TRUSTED_DEVICE_DAYS,
      hashConcurrency: env.PASSWORD_HASH_CONCURRENCY,
      hashQueue: env.PASSWORD_HASH_QUEUE,
    },
    workerConcurrency: env.WORKER_CONCURRENCY,
    logLevel: env.LOG_LEVEL,
    sentry: { dsn: env.SENTRY_DSN, release: env.RENDER_GIT_COMMIT },
    appUrl,
    mcpUrl: `${apiPublicUrl}/v1/mcp`,
    webhookBaseUrl: `${apiPublicUrl}/v1/webhooks`,
    mail: { smtpUrl: env.SMTP_URL, from: env.MAIL_FROM, devOutboxDir: env.DEV_MAIL_DIR },
    kms: { localDevKey: env.LOCAL_DEV_KMS_KEY, secretKeys: env.SHIPLUA_KMS_KEYS },
    roblox: {
      adapter: robloxAdapter,
      clientId: env.ROBLOX_OAUTH_CLIENT_ID,
      clientSecret: env.ROBLOX_OAUTH_CLIENT_SECRET,
      redirectUri,
      allowedRedirectUris: [
        ...new Set([
          ...env.WEB_ORIGINS.map((origin) => new URL(origin).origin),
          ...(isProduction ? ['https://shiplua.com', 'https://luaflow-web.onrender.com'] : []),
        ]),
      ].map((origin) => `${origin}/v1/connections/roblox/oauth/callback`),
      apiBaseUrl: env.ROBLOX_API_BASE_URL,
      oauthReviewed: env.ROBLOX_OAUTH_REVIEWED,
    },
    mfaRequirePrivileged: env.MFA_REQUIRE_PRIVILEGED ?? isProduction,
    signIn: { roblox: robloxSignIn },
    assistant: {
      provider: assistantProvider,
      apiKey: env.ANTHROPIC_API_KEY,
      model: env.ASSISTANT_MODEL,
      models: [...new Set([env.ASSISTANT_MODEL, ...env.ASSISTANT_MODELS])],
      modelTiers: env.AI_MODEL_TIERS,
    },
    site: {
      contactInbox: env.CONTACT_INBOX,
      showcaseSource: env.SHOWCASE_SOURCE,
      marketSource: env.MARKET_SOURCE,
      marketMegaTop: env.MARKET_MEGA_TOP,
      marketMegaAvg: env.MARKET_MEGA_AVG,
      marketBrief: {
        dailyTokens: env.MARKET_BRIEF_DAILY_TOKENS,
        maxOutputTokens: env.MARKET_BRIEF_MAX_OUTPUT_TOKENS,
        model: env.MARKET_BRIEF_MODEL,
      },
    },
    homeInsights: {
      dailyTokens: env.HOME_INSIGHTS_DAILY_TOKENS,
      maxOutputTokens: env.HOME_INSIGHTS_MAX_OUTPUT_TOKENS,
      model: env.HOME_INSIGHTS_MODEL,
    },
    billing: {
      planLimitsOverride: env.PLAN_LIMITS_OVERRIDE,
      aiTerms: env.AI_PLAN_TERMS,
      featureLimits: env.PLAN_FEATURE_LIMITS,
      metering: env.AI_METERING,
      emails: env.BILLING_EMAILS,
      creditMarkup: env.AI_CREDIT_MARKUP,
      maxConcurrentJobs: env.AI_MAX_CONCURRENT_JOBS,
      freeAuditAllowance: env.FREE_AUDIT_ALLOWANCE,
      freeAuditMaxConcurrent: env.FREE_AUDIT_MAX_CONCURRENT,
      freeAuditOrgDailyCap: env.FREE_AUDIT_ORG_DAILY_CAP,
      freeAuditGlobalDailyCap:
        env.FREE_AUDIT_GLOBAL_DAILY_CAP > 0 ? env.FREE_AUDIT_GLOBAL_DAILY_CAP : null,
      demoEnabled: env.DEMO_ENABLED,
      demoAiJobCap: env.DEMO_AI_JOB_CAP,
      demoDurationDays: env.DEMO_DURATION_DAYS,
      stripe: stripeKey
        ? {
            secretKey: stripeKey,
            webhookSecret: env.STRIPE_WEBHOOK_SECRET,
            mode: stripeMode,
            prices,
          }
        : null,
    },
    platformAdmins: Object.freeze(env.PLATFORM_ADMIN_EMAILS.map((email) => email.toLowerCase())),
    registration: env.REGISTRATION,
  };
}
