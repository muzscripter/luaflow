# 07 — Phased implementation plan and acceptance tests

Each phase ends with: tests written and passing, `pnpm typecheck && pnpm lint && pnpm test` green in CI, docs and CLAUDE.md updated, and a short written summary of what shipped and what remains. No phase starts until the previous one is merged.

MVP = Phases 1–6. Phases 7–8 are the agent and Studio companion.

## Phase 1 — Foundation

Scope: monorepo, tooling, CI, database, authentication, organizations, security foundations.

Deliverables:

- pnpm + Turborepo workspace; strict TypeScript; ESLint (with boundary rules) + Prettier; Vitest; GitHub Actions CI (typecheck, lint, test with Postgres service, `prisma validate` for live and target schemas, `pnpm audit`, gitleaks); Dependabot.
- `packages/config`, `contracts`, `security`, `observability`, `db`, `policy`, `identity`, `orgs`, `audit-log`.
- `apps/api`: NestJS on Fastify with helmet, strict CORS, cookies, rate limiting, request ids, redacted logging, error filter, health checks, auth and org endpoints from doc 04.
- Prisma schema + first migration for identity, organizations, memberships, invitations, audit log; append-only trigger on `audit_logs`.
- `apps/web`: Next.js shell with dark theme tokens (minimal; full pages from Phase 2).
- docker-compose for Postgres and Redis.

Acceptance tests:

1. `signup` creates a user with an Argon2id hash, sets an `HttpOnly; Secure; SameSite=Lax` session cookie, writes `auth.signup` to the audit log.
2. `login` with a wrong password and with an unknown email return the same 401 body; 5 failures lock the account for 15 minutes; lockout is audit-logged.
3. A session token is stored only as a SHA-256 hash; logout revokes it; a revoked or expired token returns 401.
4. Unsafe requests without an allowed `Origin` return 403 `csrf_failed`; authenticated unsafe requests without a matching `x-csrf-token` return 403.
5. Creating an org makes the caller OWNER; slug uniqueness enforced (409).
6. A member of org A requesting any org B resource gets 404; tested on every org route.
7. VIEWER cannot invite (403); ADMIN cannot promote anyone to OWNER or change their own role; the last OWNER cannot be demoted or removed.
8. Invitation acceptance requires a matching email, an unexpired, unrevoked token, and can be used once.
9. `UPDATE`/`DELETE` on `audit_logs` fails at the database level.
10. Logs for a login request contain no password, cookie, or CSRF token (asserted by capturing log output).
11. Security headers present (`content-security-policy`, `x-content-type-options`, `strict-transport-security` in production, `referrer-policy`); CORS rejects non-allow-listed origins.
12. Rate limit returns 429 after the configured number of login attempts per IP.

## Phase 2 — Projects, Roblox connections, capability discovery

- Mailer port (dev: labeled console adapter) → email verification, password reset, invitation emails. MFA (TOTP) for OWNER/ADMIN.
- RLS policies on tenant tables with a transaction helper; `apps/worker` with BullMQ and `JobRun` bookkeeping.
- KMS port with AWS adapter; envelope encryption service.
- Roblox OAuth (PKCE S256, state, nonce, ID token validation via JWKS), token refresh with per-connection lock, revoke.
- Roblox API-key connection with introspection.
- Projects and places; capability discovery against declared scopes; labeled mock Roblox adapter for local dev.
- Web: login/signup, workspace selection, game connection onboarding, integration permissions page.

Acceptance: OAuth flow rejects a reused, expired, or cross-session state; ID token with wrong `aud`/`nonce` rejected; refresh tokens rotate and a concurrent refresh does not lose the connection (test with two workers); API key never appears in any response or log; capability page shows `MISSING_SCOPE` for an absent scope; disconnect crypto-shreds the secret; RLS blocks a query without `app.org_id`.

## Phase 3 — Import and analytics ingestion

- Catalog import (developer products, game passes) with price observations; analytics ingestion via Analytics Query API with operation polling, data point status, rate-limit/budget handling (429/3000).
- Object storage adapter; scheduled ingestion; usage counting.
- Roblox webhook intake (signature + replay protection), right-to-erasure handler.
- Web: overview dashboard with real data only, demo badge for mock data.

Acceptance: re-running an import is idempotent; `Projected` points are labeled as projections in API and UI; missing days are gaps, not zeros; a 429 backs off and resumes; webhook with bad signature or stale timestamp is rejected; replayed event processed once.

## Phase 4 — Guardian audits

- Rule engine with versioned rules; findings with fingerprint dedupe, evidence, confidence, status history.
- Configuration rules: product for sale with no price data, duplicate product names, game pass not for sale but referenced in code, products never sold in the last N days (only when analytics capability is available).
- Source rules (from the Studio plugin's snapshot of the open place; the `.rbxlx`/Rojo upload was removed 2026-11-01): no `MarketplaceService.ProcessReceipt` assignment, multiple assignments, receipt handler that does not return `Enum.ProductPurchaseDecision.PurchaseGranted` on all success paths, hard-coded product ids not present in the catalog, `UserOwnsGamePassAsync` checks for unknown pass ids.
- Scheduled audits via `AuditSchedule` + scheduler tick; plan-bounded intervals.
- Game DNA v1: product mappings and folder hierarchy facts with provenance.
- Spike: Open Cloud instance API for script source.
- Web: audit findings page, game health report.

Acceptance: fixture places with known defects produce exactly the expected findings; a fixed defect resolves the finding on the next run; findings are never created from mock data in production; schedules fire once per interval under concurrent workers (`SKIP LOCKED`).

## Phase 5 — Economy and Intelligence

- Catalog analysis, price point distribution, experiment recommendations (never applied automatically), recommendation lifecycle and before/after evaluation labeled observational.
- Trend and anomaly detection on ingested metrics with minimum-data thresholds.
- Optional Claude-written summaries over stored evidence (structured output, evidence ids required).
- Web: monetization intelligence page.

Acceptance: a recommendation without evidence rows cannot be persisted; insufficient data produces "insufficient data", not a recommendation; managed-pricing-enabled products are flagged as such and not given conflicting price advice; no endpoint can write prices.

## Phase 6 — Billing, usage limits, launch hardening

- Stripe Checkout + customer portal; webhook processing; plan entitlements; usage metering; limit enforcement before enqueue.
- Subscription and usage settings page; marketing landing page.
- OpenTelemetry + Sentry wired end to end; runbooks; restore drill; penetration test; Roblox OAuth app review submitted.

Acceptance: exceeding plan limits returns 402 and enqueues nothing; Stripe webhook replay is idempotent; downgrade does not delete data; Playwright e2e covers signup → org → connect (mock) → audit → findings.

## Phase 7 — Agent orchestration (supervised, dev copies only)

State machine, step runner, budgets, approvals, policy-checked tool invocations, Messages API adapter, task history page. Acceptance: illegal transitions throw; budgets stop runs; an agent cannot create or decide approvals; prompt-injection fixtures in source files do not cause unapproved tool execution.

## Phase 8 — Studio plugin (changed 2026-10-26)

muz chose a Studio plugin plus the web dashboard over a desktop app. Built: `apps/studio-plugin` (check the open place, ask the assistant, optional AI review), device-code sign-in (`/v1/studio/pairings`, approve on `/app/studio`, scoped `lfs_` token, revocable on Settings), install via one terminal command. Read-only: the plugin never changes the place. Not done: testing in real Studio, publishing to the Creator Store, any write tools (those would need approval-bound requests as originally planned).

## Non-engineering blockers (owner: muz)

| Item                                                                                           | Needed by                     |
| ---------------------------------------------------------------------------------------------- | ----------------------------- |
| Create the GitHub repository and connect GitHub to Claude                                      | now (to push Phase 1)         |
| Register a Roblox OAuth app (ID-verified account), pick the category, collect client id/secret | Phase 2                       |
| Submit the OAuth app for review (demo video) to lift the 10-user cap                           | before beta                   |
| AWS account (KMS, RDS, S3) or chosen hosting provider                                          | Phase 2 (KMS), Phase 6 (prod) |
| Stripe account and products                                                                    | Phase 6                       |
| Anthropic API key with spend limits                                                            | Phase 5/7                     |
