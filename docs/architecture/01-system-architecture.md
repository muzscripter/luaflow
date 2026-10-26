# 01 — System architecture

## 1. Context

LuaFlow is a multi-tenant SaaS for Roblox studios. Customers (organizations) connect Roblox experiences through scoped, read-only credentials. LuaFlow ingests configuration and analytics, runs audits, produces findings and recommendations, and later runs supervised Claude agents that propose code changes.

The MVP is **read-only toward Roblox**. Nothing in the MVP writes to a customer's experience.

```
                ┌─────────────────────────── Customer ───────────────────────────┐
                │  Browser (dashboard)          Roblox Studio + LuaFlow Companion │
                └──────┬───────────────────────────────────────────┬─────────────┘
                       │ HTTPS (cookie session, CSRF)               │ outbound WSS (device token)
                       ▼                                            ▼   (post-MVP)
   ┌───────────────────────────────┐   ┌──────────────────────────────────────────┐
   │ apps/web  (Next.js)           │   │ apps/api  (NestJS + Fastify)             │
   │ UI only. Calls the API with   │──▶│ HTTP edge: auth, validation, rate limit, │
   │ the user's session cookie.    │   │ policy checks, thin controllers          │
   └───────────────────────────────┘   │ Domain modules (packages/*)              │
                                       └──────┬───────────────┬───────────────────┘
                                              │ enqueue        │ SQL (Prisma)
                                              ▼                ▼
                                   ┌────────────────┐  ┌──────────────────────────┐
                                   │ Redis (BullMQ) │  │ PostgreSQL               │
                                   └───────┬────────┘  │ system of record         │
                                           │           └──────────────────────────┘
                                           ▼                ▲
                     ┌─────────────────────────────────────┴──────────────────┐
                     │ apps/worker  (Node, BullMQ processors)                  │
                     │ ingestion · audits · scheduled jobs · agent step runner │
                     │ egress only to allow-listed hosts                       │
                     └───────┬──────────────────────┬─────────────────┬────────┘
                             ▼                      ▼                 ▼
                   apis.roblox.com          api.anthropic.com    S3-compatible store
                   (Open Cloud, OAuth)      (Messages API)       (artifacts, uploads)
```

Supporting services: a KMS (AWS KMS in production, a labeled local key in development) for envelope encryption of third-party secrets; Stripe for billing (Phase 6); OpenTelemetry collector and Sentry for observability.

## 2. Deployable units

| Unit                               | Responsibility                                                                                                               | Never does                                                                   |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `apps/web`                         | Renders the dashboard and marketing pages. Server components may call the API server-side with the forwarded session cookie. | Hold secrets other than its own config; talk to Postgres or Roblox directly. |
| `apps/api`                         | Authentication, authorization, request validation, CRUD, enqueuing work, OAuth callback handling, webhook intake.            | Run long jobs, call Claude, or call Roblox analytics inline in a request.    |
| `apps/worker`                      | Executes BullMQ jobs: Roblox ingestion, audits, scheduled audit fan-out, agent steps, retention sweeps.                      | Accept inbound connections.                                                  |
| `apps/companion` (Tauri, post-MVP) | Local bridge to Roblox Studio MCP; isolated working copies; local enforcement of approved tool requests.                     | Act on anything without a backend-signed, policy-approved request.           |

API and worker are built from the same domain packages, so business rules exist once. They scale independently.

## 3. Module boundaries

The twelve boundaries from the spec map to packages. Arrows are allowed dependencies; nothing points upward.

```
                 contracts  (zod schemas, DTOs, error codes; no runtime deps)
                     ▲
   config ── observability ── security (crypto, redaction, tokens)
                     ▲
                    db  (Prisma client, tenant-scoped repository helpers)
                     ▲
   ┌─────────┬───────────┬────────────┬────────────┬─────────────┬───────────┐
 identity  orgs      policy        audit-log     jobs        billing (P6)
   ▲         ▲         ▲              ▲            ▲
   └─────────┴────┬────┴──────────────┴────────────┘
                  ▲
   projects ─ connections ─ ingestion ─ guardian ─ economy ─ intelligence ─ agent
                  │
        integrations/roblox, integrations/anthropic, integrations/storage (adapters)
```

Rules:

- Domain packages depend on **ports** (TypeScript interfaces) for external systems. Adapters live in `packages/integrations/*` and are wired in the apps. Tests swap in fakes.
- `policy` is pure and deterministic: given (actor, membership, resource, action, context) it returns allow/deny with a reason. No I/O. Every service that mutates state or touches a provider calls it.
- `audit-log` is append-only and written in the same transaction as the security-sensitive change it records.
- No package imports from `apps/*`. Lint enforces boundaries (`eslint-plugin-boundaries` style rules via `import/no-restricted-paths`) and `madge` checks for cycles in CI.

## 4. Request lifecycle (API)

1. Fastify receives the request. `@fastify/helmet` sets security headers; CORS allows only the configured web origin with credentials.
2. Request id assigned (or accepted from a trusted proxy) and bound to the logger and the OpenTelemetry span.
3. Rate limiter (Redis-backed in production) keyed by IP and, when authenticated, by user.
4. Session guard resolves the `lf_session` cookie: the token is hashed (SHA-256) and looked up; expired, revoked or idle-timed-out sessions are rejected.
5. CSRF guard on unsafe methods: requires `Origin` to match the allow-list **and** an `x-csrf-token` header equal to the session's CSRF secret (synchronizer token).
6. Zod validation of params, query and body against `packages/contracts`. Unknown keys are rejected.
7. Tenant resolution: the org id comes from the route (`/orgs/:orgId/...`). The membership is loaded; a missing membership returns **404**, not 403, so org existence does not leak.
8. Policy check for the action.
9. Service call. Services take an explicit `TenantContext` (`{ actorUserId, orgId, role }`) and every repository query filters by `orgId`.
10. Errors map to a typed problem response (`{ error: { code, message, requestId } }`); internals never leak.

## 5. Background execution

- BullMQ queues: `ingestion`, `audits`, `schedules`, `agent-steps`, `maintenance`. Each job payload is a zod-validated contract carrying `orgId`, `projectId` and an idempotency key.
- Job records also live in Postgres (`JobRun`), so history and status survive Redis loss. BullMQ is the transport; Postgres is the truth.
- Idempotency: the job id is derived from the idempotency key; processors check `JobRun` status before doing work and write results in a transaction that also marks the run complete.
- Retries: exponential backoff with a per-job-type retry budget. Non-retryable errors (validation, 401 from Roblox, missing scope) fail fast and mark the connection's capability as degraded.
- Scheduling: a single repeatable "scheduler tick" job reads due `AuditSchedule` rows (`next_run_at <= now()`, `FOR UPDATE SKIP LOCKED`) and enqueues audits. This keeps schedules in Postgres where they are tenant-scoped and auditable.
- Concurrency: per-org concurrency caps through BullMQ group keys or a Redis semaphore; per-connection Roblox rate limiting with a token bucket honoring 429 `Retry-After`.

## 6. Agent execution (post-MVP, interfaces prepared in MVP)

A durable state machine, not a chat loop. Each `AgentRun` has ordered `AgentStep`s; each step is one model call or one tool execution, persisted before and after it runs.

```
queued → planning → waiting_for_approval → running ⇄ testing → completed
            │               │                  │  ↘ retrying ↗
            │               │                  └→ waiting_for_device → running
            └──────── any non-terminal state ──→ failed | cancelled
```

- The worker executes **one step per job**, then re-enqueues the next step. Cancellation, budgets and approvals are checked between steps. A crash resumes from the last persisted step (checkpoint).
- The model proposes tool calls; it never executes them. Each proposal becomes a `ToolInvocation` evaluated by the policy engine against the run's granted capabilities, the environment (development copy vs production) and the resource. Production-affecting capabilities always require a human `Approval` from a member with the right role who is **not** the run itself; the model has no tool that creates approvals or changes permissions.
- Budgets: max steps, max model tokens, max wall-clock, max retries per step, max cost; all enforced in code. Per-project resource locks prevent two runs from editing the same working copy.
- Agent workers run in a separate pool with egress limited to Anthropic and the configured artifact store.

Full contracts are in [04 — domain boundaries and API contracts](./04-domain-boundaries-and-api-contracts.md).

## 7. Data and secrets

- PostgreSQL is the system of record. Every tenant-owned table has `org_id`; composite foreign keys (`(org_id, project_id)`) make cross-tenant references impossible at the database level. See [03 — database schema](./03-database-schema.md).
- Third-party secrets (Roblox refresh tokens, API keys) use envelope encryption: a per-secret data key (AES-256-GCM) encrypted by a KMS key; ciphertext stored in `EncryptedSecret`, never returned by any API, never logged. The org id and secret id are bound as AES-GCM additional authenticated data, so a ciphertext copied into another org's row will not decrypt.
- Artifacts (uploaded `.rbxlx`, generated reports) go to S3-compatible storage under `org/{orgId}/...` with server-side encryption; access via short-lived presigned URLs issued after a policy check.

## 8. Observability

- Structured JSON logs (pino) with a redaction list (cookies, authorization, `x-api-key`, tokens, secrets, passwords) plus a value-pattern scrubber for token-shaped strings.
- OpenTelemetry traces across API → queue → worker (trace context in job data). Metrics: request latency, queue depth, job failures by type, Roblox 429 rate, Claude token spend.
- Sentry for exceptions in api, worker and web, with the same scrubbing applied in `beforeSend`.
- Security-relevant events go to `AuditLog` (database), not just logs.

## 9. Environments

| Environment | Roblox                                                                                      | Claude                      | Data                                    |
| ----------- | ------------------------------------------------------------------------------------------- | --------------------------- | --------------------------------------- |
| local       | Labeled mock adapter by default (`ROBLOX_ADAPTER=mock`), real with your own test experience | mock or real with a dev key | docker-compose Postgres + Redis + MinIO |
| staging     | real, LuaFlow-owned test experiences only                                                   | real, low budget            | seeded, labeled demo data               |
| production  | real                                                                                        | real                        | customer data; demo data never mixed in |

Mock adapters return data flagged `source: "mock"`; the UI shows a "Demo data" badge wherever it appears and the production build refuses to start with a mock adapter enabled.

## 10. Key quality attributes

| Attribute                | Approach                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenant isolation         | org-scoped routes, membership check, repository-level `orgId` filters, composite FKs, isolation tests that try cross-tenant access on every endpoint |
| Correctness of analytics | store raw provider values and data-point status; never fill gaps; label projections; show "insufficient data"                                        |
| Reliability              | idempotent jobs, Postgres-backed job state, backoff, circuit breaker per provider                                                                    |
| Evolvability             | ports and adapters, versioned contracts, Prisma migrations, ADRs                                                                                     |
| Cost control             | per-plan usage limits enforced before enqueuing, token budgets on agent runs                                                                         |
