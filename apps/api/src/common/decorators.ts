import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { requestMeta, requireAuth } from './request-context.js';

export const PUBLIC_ROUTE = 'luaflow:public';

/** Marks a route as reachable without a session. Everything else requires one. */
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);

export const Auth = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  requireAuth(context.switchToHttp().getRequest<FastifyRequest>()),
);

export const Meta = createParamDecorator((_data: unknown, context: ExecutionContext) =>
  requestMeta(context.switchToHttp().getRequest<FastifyRequest>()),
);
