import { z } from 'zod';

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
  WEB_ORIGINS: commaList.pipe(z.array(z.url()).min(1)),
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
  LOGIN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(1000).default(10),
  GLOBAL_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(100_000).default(300),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Base URL of the web app, used in emailed links. Defaults to the first WEB_ORIGINS entry.
  APP_URL: z.url().optional(),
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
  // "Sign in with …". Roblox reuses the OAuth client above; each is on when its client is set.
  // Redirect URLs to register: <API_PUBLIC_URL>/v1/auth/oauth/<roblox|google>/callback
  ROBLOX_SIGN_IN: booleanString.default(true),
  GOOGLE_OAUTH_CLIENT_ID: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  GOOGLE_OAUTH_CLIENT_SECRET: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  // Studio assistant. "anthropic" calls Claude; "mock" returns labelled demo answers for
  // development; "off" hides it. Defaults to anthropic with a key, else mock outside production.
  ASSISTANT_PROVIDER: z.enum(['anthropic', 'mock', 'off']).optional(),
  ANTHROPIC_API_KEY: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  ASSISTANT_MODEL: z.string().min(1).max(64).default('claude-opus-5-5'),
  // Other models members may pick per conversation, comma separated. The default is always offered.
  ASSISTANT_MODELS: z
    .string()
    .optional()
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

  // Platform administrators (the ShipLua team), by verified email. Empty means no /admin access.
  PLATFORM_ADMIN_EMAILS: commaList.pipe(z.array(z.email())).default([]),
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
  rateLimits: { loginPerMinute: number; globalPerMinute: number };
  logLevel: Env['LOG_LEVEL'];
  appUrl: string;
  /** Public MCP endpoint that Claude Code, Codex and Cursor connect to. */
  mcpUrl: string;
  /** Base of the public webhook URLs members paste into Creator Hub. */
  webhookBaseUrl: string;
  mail: { smtpUrl: string | undefined; from: string | undefined; devOutboxDir: string };
  kms: { localDevKey: string | undefined };
  roblox: {
    adapter: 'http' | 'mock' | 'off';
    clientId: string | undefined;
    clientSecret: string | undefined;
    redirectUri: string;
    apiBaseUrl: string;
  };
  /** OAuth clients for "Sign in with …"; null when not configured. */
  signIn: {
    roblox: { clientId: string; clientSecret: string; redirectUri: string; baseUrl: string } | null;
    google: { clientId: string; clientSecret: string; redirectUri: string } | null;
  };
  assistant: {
    provider: 'anthropic' | 'mock' | 'off';
    apiKey: string | undefined;
    model: string;
    /** Models a member may pick per conversation, the default first. */
    models: string[];
  };
  site: { contactInbox: string | undefined; showcaseSource: 'roblox' | 'demo' | 'off' };
  /** Lower-cased emails allowed into the team's tools (each also needs a verified email). */
  platformAdmins: readonly string[];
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
  const appUrl = new URL(env.APP_URL ?? env.WEB_ORIGINS[0] ?? 'http://localhost:3000').origin;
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
  const apiPublicUrl = new URL(env.API_PUBLIC_URL ?? `http://localhost:${env.API_PORT}`).origin;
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
  if (Boolean(env.GOOGLE_OAUTH_CLIENT_ID) !== Boolean(env.GOOGLE_OAUTH_CLIENT_SECRET)) {
    problems.push('GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET: set both or neither');
  }
  const googleSignIn =
    env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET
      ? {
          clientId: env.GOOGLE_OAUTH_CLIENT_ID,
          clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET,
          redirectUri: signInRedirect('google'),
        }
      : null;
  if (isProduction && (robloxSignIn || googleSignIn) && !apiPublicUrl.startsWith('https://')) {
    problems.push('API_PUBLIC_URL: sign-in with Roblox or Google needs https in production');
  }
  if (isProduction && env.SHOWCASE_SOURCE === 'demo') {
    problems.push('SHOWCASE_SOURCE: the demo showcase is not allowed in production');
  }
  if (problems.length > 0) {
    throw new ConfigError(problems);
  }

  return {
    nodeEnv: env.NODE_ENV,
    isProduction,
    api: { host: env.API_HOST, port: env.API_PORT, trustProxyHops: env.TRUST_PROXY_HOPS },
    databaseUrl: env.DATABASE_URL,
    redisUrl: env.REDIS_URL,
    webOrigins: Object.freeze(env.WEB_ORIGINS.map((origin) => new URL(origin).origin)),
    session: {
      cookieSecure: env.SESSION_COOKIE_SECURE,
      ttlDays: env.SESSION_TTL_DAYS,
      idleTimeoutHours: env.SESSION_IDLE_TIMEOUT_HOURS,
    },
    rateLimits: {
      loginPerMinute: env.LOGIN_RATE_LIMIT_PER_MINUTE,
      globalPerMinute: env.GLOBAL_RATE_LIMIT_PER_MINUTE,
    },
    logLevel: env.LOG_LEVEL,
    appUrl,
    mcpUrl: `${apiPublicUrl}/v1/mcp`,
    webhookBaseUrl: `${apiPublicUrl}/v1/webhooks`,
    mail: { smtpUrl: env.SMTP_URL, from: env.MAIL_FROM, devOutboxDir: env.DEV_MAIL_DIR },
    kms: { localDevKey: env.LOCAL_DEV_KMS_KEY },
    roblox: {
      adapter: robloxAdapter,
      clientId: env.ROBLOX_OAUTH_CLIENT_ID,
      clientSecret: env.ROBLOX_OAUTH_CLIENT_SECRET,
      redirectUri,
      apiBaseUrl: env.ROBLOX_API_BASE_URL,
    },
    signIn: { roblox: robloxSignIn, google: googleSignIn },
    assistant: {
      provider: assistantProvider,
      apiKey: env.ANTHROPIC_API_KEY,
      model: env.ASSISTANT_MODEL,
      models: [...new Set([env.ASSISTANT_MODEL, ...env.ASSISTANT_MODELS])],
    },
    site: { contactInbox: env.CONTACT_INBOX, showcaseSource: env.SHOWCASE_SOURCE },
    platformAdmins: Object.freeze(env.PLATFORM_ADMIN_EMAILS.map((email) => email.toLowerCase())),
  };
}
