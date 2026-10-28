import { REDACTED, REDACT_HEADER_NAMES } from '@luaflow/security';
import pino, { type DestinationStream, type Logger } from 'pino';

export type { Logger };

const SENSITIVE_FIELDS = [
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

export function createLogger(options: LoggerOptions): Logger {
  return pino(
    {
      name: options.name,
      level: options.level,
      redact: { paths: [...LOG_REDACT_PATHS], censor: REDACTED },
      base: { service: options.name },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
    },
    options.destination,
  );
}
