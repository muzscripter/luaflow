import { REDACTED, REDACT_HEADER_NAMES } from '@luaflow/security';
import pino, { type DestinationStream, type Logger } from 'pino';

export type { Logger };

const SENSITIVE_FIELDS = [
  'email',
  'ipAddress',
  'userAgent',
  'deviceId',
  'deviceKey',
  'password',
  'newPassword',
  'currentPassword',
  'token',
  'csrfToken',
  'apiKey',
  'accessToken',
  'refreshToken',
  'idToken',
  'clientSecret',
  'codeVerifier',
  'secret',
  'challengeToken',
  'recoveryCodes',
  'recoveryCode',
  'deviceCode',
];

/**
 * Paths redacted by pino. Request/response headers plus sensitive fields at the top level,
 * one level down, and inside `body`/`input`. Domain code must still never pass secrets to the logger.
 */
export const LOG_REDACT_PATHS: readonly string[] = [
  ...REDACT_HEADER_NAMES.flatMap((name) => [
    `req.headers["${name}"]`,
    `res.headers["${name}"]`,
    `headers["${name}"]`,
  ]),
  ...SENSITIVE_FIELDS.flatMap((field) => [field, `*.${field}`, `body.${field}`, `input.${field}`]),
];

export interface LoggerOptions {
  level: string;
  name: string;
  destination?: DestinationStream;
}

/** Error messages, stacks, causes and provider metadata can contain credentials or personal data. */
function errorSummary(error: unknown): { type: string; code?: string } {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return {
    type: error instanceof Error ? 'Error' : 'UnknownError',
    // Prisma codes are fixed identifiers, useful without logging SQL, parameters or connection URLs.
    ...(typeof code === 'string' && /^P[0-9]{4}$/.test(code) ? { code } : {}),
  };
}

export function createLogger(options: LoggerOptions): Logger {
  return pino(
    {
      name: options.name,
      level: options.level,
      redact: { paths: [...LOG_REDACT_PATHS], censor: REDACTED },
      base: { service: options.name },
      serializers: {
        err: errorSummary,
        // OAuth codes and other bearer credentials can be in the query string. Do not serialize
        // headers, bodies or the peer address; the request id supplies correlation.
        req: (request: { method?: string; url?: string }) => ({
          method: request.method,
          url: request.url?.split('?')[0],
        }),
      },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
    },
    options.destination,
  );
}
