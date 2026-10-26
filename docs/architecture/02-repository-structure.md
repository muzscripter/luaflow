# 02 — Repository structure

pnpm workspaces + Turborepo. TypeScript everywhere except the companion's Rust core.
Items marked _(P1)_ exist after Phase 1; the rest are planned and created in their phase.

```
luaflow/
├── CLAUDE.md                         # architecture summary, conventions, security rules, verified limits (P1)
├── README.md                         # quick start (P1)
├── package.json                      # root scripts only; no runtime deps (P1)
├── pnpm-workspace.yaml               # apps/*, packages/*, packages/integrations/* (P1)
├── turbo.json                        # build / typecheck / lint / test pipelines (P1)
├── tsconfig.base.json                # strict compiler options shared by all packages (P1)
├── eslint.config.mjs                 # flat config, boundary + import rules (P1)
├── .prettierrc.json                  # (P1)
├── .env.example                      # every variable documented; no real values (P1)
├── docker-compose.yml                # postgres, redis, minio for local dev (P1: postgres, redis)
├── .github/
│   ├── workflows/ci.yml              # install, typecheck, lint, test, prisma validate, audit, gitleaks (P1)
│   ├── dependabot.yml                # (P1)
│   └── pull_request_template.md      # (P1)
│
├── docs/
│   ├── architecture/                 # the seven design documents (P1)
│   ├── adr/                          # architecture decision records (P1)
│   └── runbooks/                     # key rotation, incident response, restore (P2+)
│
├── apps/
│   ├── api/                          # NestJS 12 on Fastify 5 (P1)
│   │   ├── src/
│   │   │   ├── main.ts               # bootstrap only
│   │   │   ├── app.module.ts
│   │   │   ├── bootstrap/            # fastify plugins: helmet, cors, cookie, rate limit (P1)
│   │   │   ├── common/               # guards, pipes, filters, decorators, tenant context (P1)
│   │   │   └── modules/
│   │   │       ├── health/           # liveness + readiness (P1)
│   │   │       ├── auth/             # signup, login, logout, sessions, me (P1)
│   │   │       ├── orgs/             # orgs, memberships, invitations (P1)
│   │   │       ├── audit-log/        # read API for org audit log (P1)
│   │   │       ├── projects/         # (P2)
│   │   │       ├── connections/      # Roblox OAuth + API key connections (P2)
│   │   │       ├── findings/         # (P4)
│   │   │       ├── analytics/        # (P3)
│   │   │       ├── economy/          # (P5)
│   │   │       ├── billing/          # Stripe checkout + webhooks (P6)
│   │   │       └── webhooks/         # Roblox webhook intake (P3+)
│   │   └── test/                     # e2e tests against a real Postgres (P1)
│   ├── worker/                       # BullMQ processors (P2)
│   │   └── src/processors/{ingestion,audits,schedules,agent-steps,maintenance}/
│   ├── web/                          # Next.js 16 App Router, Tailwind 4, shadcn/ui (P1 shell, P2+ pages)
│   │   ├── app/(marketing)/          # landing
│   │   ├── app/(auth)/               # login, signup
│   │   ├── app/(app)/[orgSlug]/      # workspace-scoped pages
│   │   ├── components/ui/            # shadcn primitives
│   │   ├── components/states/        # Loading, Empty, Error, PermissionDenied, DemoDataBadge
│   │   └── e2e/                      # Playwright
│   └── companion/                    # Tauri 2 + Rust (P7+)
│       ├── src-tauri/                # Rust: MCP stdio client, local policy, working copies
│       └── src/                      # minimal UI
│
└── packages/
    ├── contracts/                    # zod schemas + inferred types for every API and job payload (P1)
    ├── config/                       # typed env loading, fails fast on invalid config (P1)
    ├── security/                     # tokens, hashing, password hashing, envelope encryption, redaction (P1)
    ├── observability/                # logger factory, redaction paths, OTel + Sentry setup (P1 logger)
    ├── db/                           # Prisma schema, migrations, client, tenant helpers, seed (P1)
    │   └── prisma/{schema.prisma, migrations/}
    ├── policy/                       # pure authorization engine: roles, actions, rules (P1)
    ├── identity/                     # users, credentials, sessions (P1)
    ├── orgs/                         # organizations, memberships, invitations (P1)
    ├── audit-log/                    # append-only security audit log writer (P1)
    ├── jobs/                         # queue names, job contracts, JobRun bookkeeping (P2)
    ├── projects/                     # Roblox projects (experiences) and places (P2)
    ├── connections/                  # credential connections, capability discovery (P2)
    ├── ingestion/                    # analytics + configuration import, normalization (P3)
    ├── guardian/                     # audit engine, rules, findings lifecycle (P4)
    ├── economy/                      # product catalog analysis, pricing recommendations (P5)
    ├── intelligence/                 # trends, anomalies, recommendation tracking (P5)
    ├── game-dna/                     # facts with provenance, versioning, re-indexing (P4/P5)
    ├── agent/                        # run state machine, step runner, budgets, approvals (P7)
    ├── billing/                      # plans, entitlements, usage metering (P6)
    ├── ui/                           # shared design tokens (P2)
    └── integrations/
        ├── roblox/                   # Open Cloud + OAuth adapters, and a labeled mock adapter (P2)
        ├── anthropic/                # Messages API adapter (P7; summaries possibly P5)
        ├── storage/                  # S3-compatible adapter (P3)
        ├── kms/                      # AWS KMS adapter + labeled local dev adapter (P1 local, P2 AWS)
        └── stripe/                   # (P6)
```

## Conventions

- Each package has `src/index.ts` as its only public entry. Deep imports across packages are lint errors.
- Packages compile to `dist/` with `tsc`; apps consume compiled output in production and source via TS project references in development. Tests run against source with Vitest.
- Files stay small: one service, controller or rule per file; around 300 lines is the point to split.
- Naming: `*.service.ts`, `*.controller.ts`, `*.repository.ts`, `*.port.ts`, `*.adapter.ts`, `*.test.ts` (unit), `*.int.test.ts` (needs Postgres), `*.e2e.test.ts`.
- Versions pinned exactly in `package.json`; Dependabot proposes upgrades.

## Version choices (checked on npm 2026-10-26)

| Tool                | Version               | Note                                                                                                                                                                            |
| ------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js             | 22 LTS                | `engines` ≥ 22                                                                                                                                                                  |
| pnpm                | 10.28                 | via `packageManager`                                                                                                                                                            |
| Turborepo           | 2.11                  |                                                                                                                                                                                 |
| TypeScript          | **6.0.3**             | 7.0 is out, but `typescript-eslint` 8.72 supports `<6.1`. Move to 7 when lint tooling supports it.                                                                              |
| NestJS              | 12.2                  | with `@nestjs/platform-fastify` 12.2, Fastify 5.12                                                                                                                              |
| Prisma              | **7.10.1**            | npm `latest` currently points at `8.0.0-rc.27`, a release candidate; stay on the 7.x stable line. Prisma 7 uses `prisma.config.ts` and the `@prisma/adapter-pg` driver adapter. |
| Next.js             | 16.4                  | React 19.3                                                                                                                                                                      |
| Tailwind CSS        | 4.3                   |                                                                                                                                                                                 |
| zod                 | 4.6                   |                                                                                                                                                                                 |
| Vitest              | 5.0                   |                                                                                                                                                                                 |
| Playwright          | 1.64                  |                                                                                                                                                                                 |
| BullMQ              | 6.4                   | ioredis 6                                                                                                                                                                       |
| `@anthropic-ai/sdk` | 1.3                   |                                                                                                                                                                                 |
| Password hashing    | `@node-rs/argon2` 2.2 | Argon2id, prebuilt binaries, no node-gyp                                                                                                                                        |
