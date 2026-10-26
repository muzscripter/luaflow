# ADR-0002: NestJS on Fastify for the API

Status: Accepted (2026-10-26)

## Decision

NestJS 12 with `@nestjs/platform-fastify`. Nest modules are thin HTTP adapters; business logic lives in framework-free domain packages that receive dependencies through constructors.

## Consequences

Domain packages are testable without Nest. Fastify plugins (`@fastify/helmet`, `@fastify/cors`, `@fastify/cookie`, `@fastify/rate-limit`) provide the security edge. Validation uses zod (shared contracts) via a custom pipe instead of class-validator.
