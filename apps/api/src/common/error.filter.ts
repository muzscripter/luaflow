import {
  AppError,
  HTTP_STATUS_BY_CODE,
  type ErrorCode,
  type ErrorResponse,
} from '@luaflow/contracts';
import { reportError, type Logger } from '@luaflow/observability';
import { PasswordHashBusyError } from '@luaflow/security';
import {
  Catch,
  HttpException,
  Inject,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { LOGGER } from './tokens.js';

const CODE_BY_STATUS: Readonly<Record<number, ErrorCode>> = {
  400: 'validation_failed',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  415: 'validation_failed',
  429: 'rate_limited',
};

/** Maps every error to the public error shape. Internals are logged, never returned. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  constructor(@Inject(LOGGER) private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const { status, body } = this.toResponse(exception, request.id);
    if (status >= 500) {
      this.logger.error({ err: exception, requestId: request.id }, 'request failed');
      // The route pattern, not the URL: ids and query strings stay out of the report.
      reportError(exception, { requestId: request.id, route: request.routeOptions.url });
    }
    void reply.status(status).header('cache-control', 'no-store').send(body);
  }

  private toResponse(
    exception: unknown,
    requestId: string,
  ): { status: number; body: ErrorResponse } {
    if (exception instanceof PasswordHashBusyError) {
      // Every Argon2 slot is busy: answer at once instead of queueing more CPU work.
      return {
        status: 429,
        body: {
          error: {
            code: 'rate_limited',
            message: 'Sign-in is busy right now. Please try again in a few seconds.',
            requestId,
          },
        },
      };
    }
    if (exception instanceof AppError) {
      return {
        status: HTTP_STATUS_BY_CODE[exception.code],
        body: {
          error: {
            code: exception.code,
            message: exception.message,
            requestId,
            ...(exception.details ? { details: exception.details } : {}),
          },
        },
      };
    }
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : typeof (exception as { statusCode?: unknown })?.statusCode === 'number'
          ? (exception as { statusCode: number }).statusCode
          : 500;
    const code = CODE_BY_STATUS[status] ?? 'internal';
    const message =
      code === 'internal'
        ? 'Something went wrong. Please try again.'
        : code === 'not_found'
          ? 'Not found.'
          : code === 'rate_limited'
            ? 'Too many requests. Please wait and try again.'
            : 'The request could not be processed.';
    return {
      status: code === 'internal' ? 500 : status,
      body: { error: { code, message, requestId } },
    };
  }
}
