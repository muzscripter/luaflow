import 'reflect-metadata';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { MAX_UPLOAD_BYTES, type ErrorCode, type ErrorResponse } from '@luaflow/contracts';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Redis } from 'ioredis';
import { AppModule, type AppDependencies } from './app.module.js';
import { configurePasswordHashing, uuidv7 } from '@luaflow/security';
import {
  configureAuthRateLimit,
  configureSignupRateLimit,
} from './modules/auth/auth-rate-limit.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const BODY_LIMIT_BYTES = 1_048_576;
// Raw uploads are accepted on exactly one route, checked before the body is read.
const UPLOAD_ROUTE = /^\/v1\/orgs\/[^/]+\/projects\/[^/]+\/audit-runs\/upload(?:\?|$)/;
/**
 * Studio plugin routes authenticate with a bearer token, never the session cookie, so a forged
 * cross-site request has nothing to ride on; Studio sends no Origin header.
 */
const STUDIO_ROUTE = /^\/v1\/studio\//;
/** Bearer-only like the plugin (MCP and `shiplua` CLI); a browser Origin must still be ours. */
const MCP_ROUTE = /^\/v1\/(mcp(\?|$)|cli\/)/;
/** Roblox signs the exact body bytes, so this route keeps them; it sends no Origin header. */
const ROBLOX_WEBHOOK_ROUTE = /^\/v1\/webhooks\/roblox\//;
/** Stripe also signs the exact bytes; it sends no Origin header either. */
const STRIPE_WEBHOOK_ROUTE = /^\/v1\/billing\/stripe\/webhook(\?|$)/;
/** Game servers running the shipLua SDK: bearer ingest key only, and Roblox sends no Origin. */
const INGEST_ROUTE = /^\/v1\/ingest\//;
const STUDIO_UPLOAD_ROUTE = /^\/v1\/studio\/(audits|fixes|funnel-setup\/plan)(\?|$)/;
const ICON_ROUTE = /^\/v1\/orgs\/[^/]+\/icon(?:\?|$)/;
/** Every dashboard page reads these two; they get their own, larger per-IP bucket. */
const SESSION_READ_ROUTE = /^\/v1\/(auth\/me|orgs)(\?|$)/;
/** How many times the global per-IP budget the session reads get. */
const SESSION_READ_MULTIPLIER = 4;
const ICON_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export async function createApp(deps: AppDependencies): Promise<NestFastifyApplication> {
  const { config, logger } = deps;
  configureAuthRateLimit(config.rateLimits.loginPerMinute);
  configurePasswordHashing({
    maxConcurrent: config.loginGate.hashConcurrency,
    maxQueued: config.loginGate.hashQueue,
    maxWaitMs: 5_000,
  });
  if (!config.loginGate.turnstile && config.isProduction) {
    logger.warn(
      'TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY not set: login flood protection uses rate limits only',
    );
  }
  // Production keeps the tight signup cap (5/min/IP). E2E suites share one IP and create many
  // accounts in parallel, so under NODE_ENV=test reuse the (already raised) login budget.
  if (config.nodeEnv === 'test') {
    configureSignupRateLimit(config.rateLimits.loginPerMinute);
  }

  const adapter = new FastifyAdapter({
    loggerInstance: logger,
    // Trust exactly N proxy hops for X-Forwarded-For; 0 means use the socket address.
    trustProxy: (_address: string, hop: number) => hop < config.api.trustProxyHops,
    bodyLimit: BODY_LIMIT_BYTES,
    requestIdHeader: false, // never trust client-supplied request ids
    genReqId: () => uuidv7(),
    return503OnClosing: true,
    connectionTimeout: 30_000,
    requestTimeout: 30_000,
  });

  const app = await NestFactory.create<NestFastifyApplication>(AppModule.forRoot(deps), adapter, {
    bodyParser: false, // keep Fastify's strict JSON parser only; no urlencoded bodies
    logger: false,
    abortOnError: false,
  });
  app.setGlobalPrefix('v1');
  app.enableShutdownHooks();

  const fastify = app.getHttpAdapter().getInstance();
  // Only JSON request bodies. Form and text/plain bodies are the content types a cross-site
  // page can send without a CORS preflight, so refusing them is part of CSRF defense.
  fastify.removeContentTypeParser('text/plain');
  // Same strict JSON parsing as Fastify's default, but read as text first so the webhook
  // routes can check Roblox's and Stripe's signatures over the bytes they were actually sent.
  const parseJson = fastify.getDefaultJsonParser('error', 'error');
  fastify.removeContentTypeParser('application/json');
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (ROBLOX_WEBHOOK_ROUTE.test(request.url) || STRIPE_WEBHOOK_ROUTE.test(request.url)) {
      (request as FastifyRequest & { rawBody?: string }).rawBody = text;
    }
    void parseJson(request, text, done);
  });
  // Leave the raw stream on the request. Handlers call readUploadStream after auth so we do
  // not buffer up to MAX_UPLOAD_BYTES before knowing the caller is allowed.
  fastify.addContentTypeParser(
    'application/octet-stream',
    { bodyLimit: MAX_UPLOAD_BYTES },
    (_request, payload, done) => {
      done(null, payload);
    },
  );
  // Studio icons are the only image bodies; they are refused on every other route below.
  fastify.addContentTypeParser(
    ICON_TYPES,
    { parseAs: 'buffer', bodyLimit: 512 * 1024 },
    (_request, body, done) => done(null, body),
  );

  await fastify.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
    hsts: config.isProduction
      ? { maxAge: 63_072_000, includeSubDomains: true, preload: true }
      : false,
  });

  await fastify.register(cors, {
    origin: (origin, callback) => {
      // Non-browser clients send no Origin; unsafe methods are blocked below without one.
      callback(null, origin === undefined || config.webOrigins.includes(origin));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['content-type', 'x-csrf-token', 'idempotency-key', 'x-device-id'],
    exposedHeaders: ['x-request-id', 'retry-after'],
    maxAge: 600,
  });

  await fastify.register(cookie, { hook: 'onRequest' });

  await fastify.register(rateLimit, {
    // Route limits are additional budgets. Enforce the IP ceiling independently below.
    global: false,
    max: config.rateLimits.globalPerMinute,
    timeWindow: '1 minute',
    ...(config.redisUrl
      ? {
          redis: new Redis(config.redisUrl, { maxRetriesPerRequest: 1, enableOfflineQueue: false }),
        }
      : {}),
    // In development a stopped Redis should not take every route down; production fails closed.
    skipOnError: !config.isProduction,
    keyGenerator: (request: FastifyRequest) => request.ip,
    errorResponseBuilder: (request, context) => {
      const body: ErrorResponse = {
        error: {
          code: 'rate_limited',
          message: 'Too many requests. Please wait and try again.',
          requestId: request.id,
        },
      };
      return Object.assign(body, { statusCode: context.statusCode });
    },
  });

  // @fastify/rate-limit replaces its global config on routes with their own config. A separate
  // IP limiter is needed so rotating unauthenticated bearer strings cannot evade every budget.
  const limitIp = fastify.createRateLimit({
    keyGenerator: (request: FastifyRequest) => `edge-ip:${request.ip}`,
  });
  // GET /auth/me and /orgs are cheap and read on every dashboard load. Counting them in the main
  // budget turned busy reloads into 429s that the app showed as errors. Still keyed by IP, so
  // rotating cookies or bearer strings cannot evade it.
  const limitSessionRead = fastify.createRateLimit({
    max: config.rateLimits.globalPerMinute * SESSION_READ_MULTIPLIER,
    keyGenerator: (request: FastifyRequest) => `edge-session-read:${request.ip}`,
  });

  fastify.addHook('onRequest', async (request, reply) => {
    void reply.header('x-request-id', request.id);
    void reply.header('cache-control', 'no-store');
    const sessionRead = request.method === 'GET' && SESSION_READ_ROUTE.test(request.url);
    const ipBudget = await (sessionRead ? limitSessionRead : limitIp)(request);
    if (!ipBudget.isAllowed && ipBudget.isExceeded) {
      void reply.header('retry-after', ipBudget.ttlInSeconds);
      return sendError(
        reply,
        request,
        429,
        'rate_limited',
        'Too many requests. Please wait and try again.',
      );
    }
    if (
      UNSAFE_METHODS.has(request.method) &&
      !STUDIO_ROUTE.test(request.url) &&
      !(MCP_ROUTE.test(request.url) && request.headers.origin === undefined) &&
      !(ROBLOX_WEBHOOK_ROUTE.test(request.url) && request.headers.origin === undefined) &&
      // Server-to-server from Stripe; authenticated by its signature, not a browser origin.
      !(STRIPE_WEBHOOK_ROUTE.test(request.url) && request.headers.origin === undefined) &&
      !(INGEST_ROUTE.test(request.url) && request.headers.origin === undefined) &&
      !isAllowedOrigin(request, config.webOrigins)
    ) {
      return sendError(reply, request, 403, 'csrf_failed', 'Request origin is not allowed.');
    }
    const contentType = (request.headers['content-type'] ?? '').toLowerCase();
    if (contentType.startsWith('application/octet-stream') && !isUploadRoute(request.url)) {
      return sendError(reply, request, 415, 'validation_failed', 'Request bodies must be JSON.');
    }
    if (isImage(contentType) && !ICON_ROUTE.test(request.url)) {
      return sendError(reply, request, 415, 'validation_failed', 'Request bodies must be JSON.');
    }
  });

  fastify.addHook('preValidation', async (request, reply) => {
    if (!UNSAFE_METHODS.has(request.method)) {
      return;
    }
    const length = request.headers['content-length'];
    const hasBody = length !== undefined && length !== '0';
    const contentType = request.headers['content-type'] ?? '';
    const isUpload =
      (isUploadRoute(request.url) &&
        contentType.toLowerCase().startsWith('application/octet-stream')) ||
      (ICON_ROUTE.test(request.url) && isImage(contentType.toLowerCase()));
    if (hasBody && !isUpload && !contentType.toLowerCase().startsWith('application/json')) {
      return sendError(reply, request, 415, 'validation_failed', 'Request bodies must be JSON.');
    }
  });

  await app.init();
  return app;
}

function isImage(contentType: string): boolean {
  return ICON_TYPES.some((type) => contentType.startsWith(type));
}

function isUploadRoute(url: string): boolean {
  return UPLOAD_ROUTE.test(url) || STUDIO_UPLOAD_ROUTE.test(url);
}

/** Unsafe requests must come from an allow-listed web origin (Origin, else Referer). */
function isAllowedOrigin(request: FastifyRequest, allowed: readonly string[]): boolean {
  const origin = request.headers.origin;
  if (typeof origin === 'string') {
    return allowed.includes(origin);
  }
  const referer = request.headers.referer;
  if (typeof referer === 'string') {
    try {
      return allowed.includes(new URL(referer).origin);
    } catch {
      return false;
    }
  }
  return false;
}

function sendError(
  reply: FastifyReply,
  request: FastifyRequest,
  status: number,
  code: ErrorCode,
  message: string,
) {
  const body: ErrorResponse = { error: { code, message, requestId: request.id } };
  return reply.status(status).send(body);
}
