# ADR-0009: Toolchain version choices

Status: Accepted (2026-10-26)

## Decision

- TypeScript 6.0.x, not 7.0: `typescript-eslint` 8.72 supports TypeScript `<6.1`. Revisit when it supports 7.
- Prisma 7.10.x stable, not the `8.0.0-rc` that npm currently tags `latest`. Prisma 7 requires `prisma.config.ts` and a driver adapter (`@prisma/adapter-pg`).
- Exact pins in package.json; Dependabot proposes upgrades weekly.
