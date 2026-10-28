# shipLua repository audit

Audited 2026-10-27 on branch `claude/project-thread-83b9rd`. Baseline is `3b20746` (= `origin/ops-combined`,
the branch Render deploys). While this audit ran, two commits landed on top of it locally
(`b456f0b` "Analytics platform foundation", `798a0e8` "Document analytics API routes"); they are
noted where relevant but not otherwise audited (no routes use them yet).

Method: read `CLAUDE.md`, the package manifests, `render.yaml`, CI, every controller in
`apps/api/src/modules`, the Prisma schema and migrations, and the services behind them. Route
tables and the page-to-API map were produced with small scripts over the source and then
spot-checked by hand. Policy actions were taken from the service method each route calls.

Product name: the code, packages, Docker/Render service names and DB role still say **LuaFlow**
(`@luaflow/*`, `luaflow-api`, `luaflow_app`, `__Host-lf_session`, `__LUAFLOW_API_BASE__`), while
every user-facing string, the plugin (`ShipLua.rbxmx`), MCP tokens (`shiplua_`) and the site say
**shipLua**. 19 files still say "LuaFlow" (CLAUDE.md, README, all of `docs/architecture`, three
ADRs, `docs/deploy/*`, `.env.example`, `design/DESIGN.md`, one web string in
`apps/web/components/app/studio-plugin.tsx:70` that is intentional (it removes old LuaFlow copies);
about 180 files say "shipLua".

---

## 1. Stack, versions, deployment, CI

### Toolchain (root `package.json`)

| Item                       | Version                                    |
| -------------------------- | ------------------------------------------ |
| Node                       | `>=22` (`.nvmrc` in CI)                    |
| pnpm                       | 10.28.0 (workspace + Turborepo 2.11.10)    |
| TypeScript                 | 6.0.3 (strict, `noUncheckedIndexedAccess`) |
| ESLint / typescript-eslint | 10.13.0 / 8.72.0, Prettier 3.9.10          |
| Vitest                     | 5.0.5                                      |

### Apps

| App                               | Main dependencies                                                                                                                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api` (`@luaflow/api`)       | NestJS 12.2.0 on `@nestjs/platform-fastify` 12.2.0, Fastify 5.12.7, `@fastify/helmet` 13.2.0, `@fastify/cors` 11.3.1, `@fastify/cookie` 11.1.3, `@fastify/rate-limit` 11.2.1 (Redis store), ioredis 6.0.0, zod 4.6.7 |
| `apps/worker` (`@luaflow/worker`) | BullMQ 6.3.12, tsx 4.23.15; same domain packages as the API                                                                                                                                                          |
| `apps/web` (`@luaflow/web`)       | Next.js 16.4.3, React 19.3.1, Tailwind 4.3.3 (`@tailwindcss/postcss`), TanStack Query 5.104.5, radix-ui 1.8.1, motion 14.6.0, lenis 1.3.26, lucide-react 1.61.0, uqr 0.1.3 (QR), Geist fonts                         |
| `apps/studio-plugin`              | Luau sources (`Api`, `Config`, `shipLua.server`, `Snapshot`, `Ui`), `scripts/build.mjs` writes `apps/web/lib/generated/studio-plugin.ts`; one test (`plugin.test.ts`)                                                |

### Infrastructure libraries (packages)

Prisma 7.10.1 (`@prisma/client`, `@prisma/adapter-pg`, `pg` 8.23.1), `@anthropic-ai/sdk` 0.133.0
(assistant, agents, review), `jose` 6.2.12 (OIDC / Roblox ID tokens), `@node-rs/argon2` 2.2.2,
`pino` 10.4.0, `nodemailer` 10.1.4, `fast-xml-parser` 5.11.2 (Guardian .rbxlx parsing). Default
model `claude-opus-5-5` (`packages/config/src/config.ts:78`).

### Deployment (`render.yaml`, `docs/deploy/render.md`)

Note: the brief refers to `docs/render-deploy.md`; that file does not exist. The Render guide is
`docs/deploy/render.md` (there is also `docs/deploy/railway.md` and a `deploy/railway` folder).

| Resource         | Type / plan                            | Notes                                                                                                                                                                                                                        |
| ---------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `luaflow-web`    | web, Starter                           | Next.js. `proxy.ts` rewrites `/v1/*` to `API_INTERNAL_URL` (the API's private hostport), so browsers talk to one origin. Sets a per-request nonce CSP.                                                                       |
| `luaflow-api`    | private service (`pserv`), Starter     | Not internet-facing. `preDeployCommand` provisions the restricted `luaflow_app` role (`scripts/db-provision.mjs`, refuses BYPASSRLS) and runs `prisma migrate deploy` as owner. Runs as `luaflow_app`. `TRUST_PROXY_HOPS=2`. |
| `luaflow-worker` | worker, Starter                        | BullMQ consumers + system scheduler.                                                                                                                                                                                         |
| `luaflow-redis`  | Key Value, **free** plan, `noeviction` | Rate-limit store and BullMQ transport. The free plan has no persistence; queued jobs are recoverable because job state is in Postgres (`job_runs`, ADR-0004).                                                                |
| `luaflow-db`     | Postgres 16, basic-256mb               |                                                                                                                                                                                                                              |

Shared env group `luaflow-shared`: `NODE_ENV`, `SESSION_COOKIE_SECURE`, generated
`APP_DB_PASSWORD`, and manually set `WEB_ORIGINS`, `APP_URL`, `API_PUBLIC_URL`. Estimated cost
about $27/month. Production currently has **no KMS adapter**, so MFA, Roblox connections (and so
Insights/game health) and AI review are switched off in production (`docs/deploy/render.md` §4;
`LOCAL_DEV_KMS_KEY` is refused in production at `packages/config/src/config.ts:237`).

### CI (`.github/workflows/ci.yml`)

Runs on push to `main` and `ops-combined` and on PRs. Job `verify` (Postgres 16 service, restricted
`luaflow_app NOBYPASSRLS` role created first): `db:validate`, `db:generate`, migration drift check
(`migrate:diff-check`), `db:deploy`, `format:check`, `typecheck`, `lint`, `test`, `test:int`
(DB + HTTP e2e), `build`, `pnpm audit --audit-level=high`. Job `secret-scan`: gitleaks. No Redis
service in CI (rate-limit store falls back to memory), no browser/E2E tests of the web app, no
deploy step (Render deploys from the branch).

---

## 2. Web routes (`apps/web/app`)

All `app/*` pages are client components that call the API through `lib/api.ts` (`apiFetch`,
cookie + `x-csrf-token`) and the hooks in `lib/queries.ts`, `lib/work.ts`, `lib/insights.ts`,
`lib/agents.ts` and friends. Every `app/[org]/*` page also loads the shell (`/auth/me`, `/orgs`,
the org context). Paths below are API paths under `/v1`.

### Site (`app/(site)`)

| Route                                                                       | Shows                                                                                               | API                                                                                                                        |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `/`                                                                         | Marketing home, live showcase strip, anonymous Guardian script-check demo                           | `GET /public/showcase` (server fetch via `API_INTERNAL_URL`, revalidate 60 s), `POST /public/script-check`                 |
| `/experiences`                                                              | "Popular Roblox games right now" with live player counts (example games, labelled as not customers) | None. Next server fetches `games.roblox.com` / `thumbnails.roblox.com` directly (`lib/example-games.ts`, revalidate 120 s) |
| `/pricing`                                                                  | Plans; says "shipLua is free during early access"                                                   | None                                                                                                                       |
| `/changelog`, `/changelog/rss.xml`                                          | Release notes from `@luaflow/contracts` changelog data                                              | None                                                                                                                       |
| `/contact`                                                                  | Contact form (write-only inbox)                                                                     | `POST /public/contact`                                                                                                     |
| `/docs`, `/docs/rules`, `/docs/data-handling`, `/docs/exporting-your-place` | Static product docs (getting started, Guardian rule list, data handling, how to export a place)     | None                                                                                                                       |
| `/status`                                                                   | Public status and known issues                                                                      | `GET /public/status` (server fetch, revalidate 30 s)                                                                       |
| `/privacy`, `/terms`, `/security`                                           | Static legal/security pages                                                                         | None                                                                                                                       |

### Auth (`app/(auth)`)

| Route                                 | Shows                                                    | API                                                                                                  |
| ------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `/login`                              | Email/password, social sign-in buttons, MFA step         | `POST /auth/login`, `POST /auth/mfa/login`, `GET /auth/providers`, `GET /auth/oauth/:provider/start` |
| `/signup`                             | Sign-up form (invite-only aware, access code / referral) | `GET /auth/signup-mode`, `POST /auth/signup`, `GET /auth/providers`                                  |
| `/signup/finish`                      | Finish a social sign-up that had no email (Roblox)       | `GET /auth/oauth/pending`, `POST /auth/oauth/finish`                                                 |
| `/verify-email`                       | Confirms an email token                                  | `POST /auth/email/verify`                                                                            |
| `/forgot-password`, `/reset-password` | Reset flow                                               | `POST /auth/password/forgot`, `POST /auth/password/reset`                                            |
| `/invite`                             | Accept an email invitation                               | `POST /invitations/accept`                                                                           |
| `/join`                               | Accept a shareable invite link                           | `POST /invite-links/preview`, `POST /invite-links/accept`, `POST /auth/email/resend`                 |

### App (`app/app`)

| Route                                                  | Shows                                                                                                                                                                                                        | API                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/app`                                                 | Redirects to the first workspace or `/app/new`                                                                                                                                                               | `GET /orgs`                                                                                                                                                                                                                                                                                 |
| `/app/new`                                             | Create a studio (workspace)                                                                                                                                                                                  | `POST /orgs`                                                                                                                                                                                                                                                                                |
| `/app/studio`                                          | Approve a Studio plugin device code (`?code=`) and pick the studio/experience                                                                                                                                | `GET /orgs/:orgId/studio/pairings/:userCode`, `POST .../studio/pairings/approve`, `POST .../pairings/:userCode/deny`                                                                                                                                                                        |
| `/app/[org]` (Home)                                    | Command center: ask-the-AI box with model picker and starters, game signals, your games, recent activity, setup checklist                                                                                    | `GET /orgs/:orgId/command-center`, `/conversations`, `/ai/models`, `/insights/signals`, `/projects`, `/projects/live`, `/experience-candidates`, `/audit-log`                                                                                                                               |
| `/app/[org]/inbox`                                     | Personal inbox: welcome, announcements, report replies, pending invitations                                                                                                                                  | `GET /inbox`, `/inbox/unread-count`, `POST /inbox/mark`, `/inbox/read-all`                                                                                                                                                                                                                  |
| `/app/[org]/tasks`                                     | Task board/list with filters (also "My tasks")                                                                                                                                                               | `GET/POST /orgs/:orgId/tasks`, `PATCH /tasks/:taskId`, releases/events lookups                                                                                                                                                                                                              |
| `/app/[org]/work-log`                                  | AI work sessions (from MCP tools), "Make tasks", auto-tasks setting                                                                                                                                          | `GET /work-sessions`, `PATCH /work-sessions/:id`, `POST /work-sessions/:id/tasks`, `GET/PUT /work-log/settings`                                                                                                                                                                             |
| `/app/[org]/releases`, `/releases/[releaseId]`         | Releases with their tasks; release detail with "after release" impact                                                                                                                                        | `GET/POST /releases`, `GET/PATCH /releases/:id`, `GET /releases/:id/impact`, `/tasks`                                                                                                                                                                                                       |
| `/app/[org]/liveops`, `/liveops/[eventId]`             | LiveOps calendar and event detail (shift dates, tasks)                                                                                                                                                       | `GET/POST /liveops/events`, `GET/PATCH/DELETE /liveops/events/:id`, `POST .../shift`                                                                                                                                                                                                        |
| `/app/[org]/library`                                   | Pinned/recent experiences, docs list, conversations, search                                                                                                                                                  | `GET /library`, `/search`, `/docs`, `/conversations`, `PATCH /library/experiences/:id`, `POST .../open`                                                                                                                                                                                     |
| `/app/[org]/library/docs/new`, `/library/docs/[docId]` | Create from a template / edit or archive a doc                                                                                                                                                               | `POST /docs`, `GET/PATCH/DELETE /docs/:docId`                                                                                                                                                                                                                                               |
| `/app/[org]/scheduled`                                 | Scheduled agents, pause/resume, recent scheduled runs                                                                                                                                                        | `GET /scheduled`, `GET/PATCH /agents/:id`                                                                                                                                                                                                                                                   |
| `/app/[org]/ai`                                        | Agent: conversations with checkpoints, model picker, proposals                                                                                                                                               | `GET/POST /conversations`, `GET/PATCH/DELETE /conversations/:id`, `POST .../messages`, checkpoints, `GET /ai/models`, `GET /agents`                                                                                                                                                         |
| `/app/[org]/operations`                                | "Agents and approvals": agent cards, creator, run list, run view, task drafts to accept/dismiss                                                                                                              | `GET/POST /agents`, `POST /agents/:id/runs`, `GET/POST /agent-runs`, `GET /agent-runs/:id`, `GET /task-drafts`, `POST /task-drafts/:id/accept, dismiss`                                                                                                                                     |
| `/app/[org]/experiences`                               | Experience cards, add (manual or from Studio/AI candidates)                                                                                                                                                  | `GET/POST /projects`, `GET /experience-candidates`, `POST .../accept, dismiss`                                                                                                                                                                                                              |
| `/app/[org]/experiences/[projectId]`                   | Tabs: overview (game health, findings summary), insights, reviews (code reviews / findings), store (monetization table), feedback inbox, settings (game profile, connection capabilities, analytics webhook) | `GET/PATCH /projects/:id`, `/health`, `POST /health/refresh`, `/insights?projectId=`, `/insights/refresh`, `/insights/ad-readiness`, `/campaign-plans`, `/audit-runs`, `/audit-runs/upload`, `/guardian-trend`, `/findings`, `/profile`, `/feedback`, `/capabilities`, `/analytics-webhook` |
| `/app/[org]/experiences/[projectId]/audits/[runId]`    | One code review: findings explorer, inventory, AI review panel, create task from finding                                                                                                                     | `GET /audit-runs/:id`, `GET .../ai-review`, `POST /findings/:id/transitions`, `POST /projects/:id/findings/:fid/task`                                                                                                                                                                       |
| `/app/[org]/analytics` ("Insights")                    | Studio-wide Insights for a selected experience: performance chart, signals, Guardian charts (findings per audit, categories)                                                                                 | `GET /insights`, `/insights/access`, `/insights/signals`, `/insights/ad-readiness`, `/campaign-plans`, `/projects/:id/guardian-trend`, `/audit-runs`                                                                                                                                        |
| `/app/[org]/audits` ("Code reviews")                   | Recent code reviews across experiences                                                                                                                                                                       | `GET /orgs/:orgId/audit-runs`, `/projects`                                                                                                                                                                                                                                                  |
| `/app/[org]/monetization`                              | Purchase-handling findings per experience from each latest code review                                                                                                                                       | `GET /projects`, `GET /projects/:id/audit-runs/:lastAuditId` (via `MonetizationTable`)                                                                                                                                                                                                      |
| `/app/[org]/activity`                                  | Audit log ("All activity")                                                                                                                                                                                   | `GET /orgs/:orgId/audit-log`, `/members`                                                                                                                                                                                                                                                    |
| `/app/[org]/integrations`                              | Roblox OAuth / API-key connections, link experiences, analytics access per experience                                                                                                                        | `GET /connections`, `POST /connections/roblox/oauth/start`, `POST /connections/api-keys`, `POST /connections/:id/discover`, link/unlink, `DELETE /connections/:id`, `GET /insights/access`                                                                                                  |
| `/app/[org]/team`                                      | Members, roles, invitations, invite links                                                                                                                                                                    | `GET /members`, `PATCH/DELETE /members/:id`, `GET/POST/DELETE /invitations`, `GET/POST/DELETE /invite-links`                                                                                                                                                                                |
| `/app/[org]/settings`                                  | Tabs: account (profile, sign-in methods, MFA, sessions), studio (name, icon), notifications, AI defaults/persona, assistant settings, AI tools (MCP tokens), Studio plugin                                   | `/auth/*` (mfa, sessions, methods, profile, oauth link), `PATCH /orgs/:id`, `PUT/DELETE /orgs/:id/icon`, `/me/preferences`, `/me/membership`, `/assistant/settings`, `/agent-tokens`, `/studio/tokens`, `/work-log/settings`                                                                |
| `/app/[org]/billing`                                   | Plan, credits, usage, ledger, spend limit, checkout/portal, redeem code, referral                                                                                                                            | `GET /billing`, `/billing/usage`, `/billing/ledger`, `PUT /billing/spend-limit`, `POST /billing/checkout, portal, redeem`, `GET /auth/referral`                                                                                                                                             |
| `/app/[org]/help`                                      | Known issues (mark "affects me"), my reports, report a problem                                                                                                                                               | `GET /known-issues`, `PUT /known-issues/:id/affected`, `GET/POST /reports`, `GET /announcements`                                                                                                                                                                                            |
| `/app/[org]/automations`                               | "Coming soon" placeholder (scheduled reviews, alerts)                                                                                                                                                        | None                                                                                                                                                                                                                                                                                        |
| `/app/admin`                                           | Platform admin console: overview, users, studios (credits, freeze, refunds, members, subscription), AI ops, payment events, beta codes, access/invites, referrals                                            | `/admin/*`                                                                                                                                                                                                                                                                                  |
| `/app/admin/trust`                                     | Team triage: reports, known issues, announcements                                                                                                                                                            | `/trust-admin/*`                                                                                                                                                                                                                                                                            |

### Route handlers

| Route                                       | Purpose                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `/studio/ShipLua.rbxmx`                     | Plugin file with the API base baked in (`NEXT_PUBLIC_API_ORIGIN` or the request's public origin) |
| `/studio/install.sh`, `/studio/install.ps1` | One-line installers that download the plugin from the request's public origin                    |
| `/studio/version`                           | Plugin version for update checks                                                                 |

Orphans: `/app/[org]/audits`, `/app/[org]/monetization` and `/app/[org]/automations` are not in
`components/app/nav.ts` and nothing links to them (`grep` for `href('/audits'`, `/monetization`,
`/automations` finds only the pages themselves). `/analytics` and `/activity` are reachable only
from links on Home.

---

## 3. API modules (`apps/api/src/modules`)

Global behaviour: prefix `/v1`; `SessionGuard` makes every route private unless `@Public()`, and
checks `x-csrf-token` (HMAC of the session) on unsafe methods; `app.factory.ts` additionally
requires an allow-listed `Origin`/`Referer` on unsafe methods except the Studio (`/v1/studio/*`),
MCP (`/v1/mcp` without Origin) and the two webhook routes; JSON-only bodies except the two upload
routes (octet-stream) and the icon route (png/jpeg/webp). Org routes resolve
`OrgsService.getMembershipContext(orgId, userId)` (404 for non-members) and the service then calls
`assertAllowed(ctx, action)` → `authorize()` from `@luaflow/policy`.

"Policy action" is the `authorize()` action the called service checks ("—" means none: public,
self-scoped (`/auth`, `/inbox`, `/reports`), or a separate gate described in the module note).

Module notes:

- **admin**: every handler calls `this.as(auth)` → `PlatformAdminService.authorize`
  (`packages/billing/src/admin.service.ts:57`): email in `PLATFORM_ADMIN_EMAILS`, verified email,
  ACTIVE, and the session must have `mfaVerifiedAt`; non-admins get 404. Writes are rate limited
  60/min (money actions 10/min), except `POST /admin/beta-codes/:id/disable`.
- **trust-admin**: `TrustService.assertAdmin` (allowlist + verified email, 404 otherwise), **no MFA
  requirement** (see SECURITY_FINDINGS S-02).
- **auth**: sign-up/login/MFA/password routes share `authRateLimit` (10/min per IP by default).
- **studio** (plugin side): `@Public()` but every handler resolves the `lfs_` bearer via
  `StudioLinkService.authenticate`, which re-checks the membership and the bound experience.
- **mcp**: `@Public()`; `AgentTokenService.authenticate` resolves `shiplua_` bearer tokens and
  re-checks membership; tool calls are authorized per tool action inside `McpServer`.
- **public**, **health**, **webhooks**: anonymous by design (rate limited; webhooks verify HMAC).

**admin/admin.controller.ts** (prefix `/v1/admin`)

| Method | Path                                                  | Policy action |
| ------ | ----------------------------------------------------- | ------------- |
| GET    | `/v1/admin/me`                                        | —             |
| GET    | `/v1/admin/overview`                                  | —             |
| GET    | `/v1/admin/users`                                     | —             |
| POST   | `/v1/admin/users/:id/suspension`                      | —             |
| GET    | `/v1/admin/studios`                                   | —             |
| GET    | `/v1/admin/studios/:id`                               | —             |
| POST   | `/v1/admin/studios/:id/credits`                       | —             |
| PUT    | `/v1/admin/studios/:id/freeze`                        | —             |
| GET    | `/v1/admin/ai`                                        | —             |
| PUT    | `/v1/admin/flags/hosted-ai`                           | —             |
| GET    | `/v1/admin/payment-events`                            | —             |
| GET    | `/v1/admin/beta-codes`                                | —             |
| POST   | `/v1/admin/beta-codes`                                | —             |
| POST   | `/v1/admin/beta-codes/:id/disable`                    | —             |
| POST   | `/v1/admin/studios/:id/members/:membershipId/removal` | —             |
| POST   | `/v1/admin/studios/:id/subscription/cancel`           | —             |
| GET    | `/v1/admin/studios/:id/payments`                      | —             |
| POST   | `/v1/admin/studios/:id/refunds`                       | —             |
| GET    | `/v1/admin/access`                                    | —             |
| PUT    | `/v1/admin/access/invite-only`                        | —             |
| POST   | `/v1/admin/access/invites`                            | —             |
| POST   | `/v1/admin/access/invites/:id/revoke`                 | —             |
| PUT    | `/v1/admin/referral-codes/:id`                        | —             |
| POST   | `/v1/admin/referrals/:id/reject`                      | —             |

**agents/agents.controller.ts** (prefix `/v1/`)

| Method | Path                                                                              | Policy action                |
| ------ | --------------------------------------------------------------------------------- | ---------------------------- |
| GET    | `/v1/orgs/:orgId/agents`                                                          | agent.read                   |
| POST   | `/v1/orgs/:orgId/agents`                                                          | agent.manage, task.write     |
| GET    | `/v1/orgs/:orgId/agents/:agentId`                                                 | agent.read                   |
| PATCH  | `/v1/orgs/:orgId/agents/:agentId`                                                 | agent.manage, task.write     |
| DELETE | `/v1/orgs/:orgId/agents/:agentId`                                                 | agent.manage                 |
| POST   | `/v1/orgs/:orgId/agents/:agentId/runs`                                            | agent.run.create             |
| GET    | `/v1/orgs/:orgId/agent-runs`                                                      | agent.read                   |
| POST   | `/v1/orgs/:orgId/agent-runs`                                                      | agent.run.create             |
| GET    | `/v1/orgs/:orgId/agent-runs/:runId`                                               | agent.read                   |
| GET    | `/v1/orgs/:orgId/conversations`                                                   | agent.read                   |
| POST   | `/v1/orgs/:orgId/conversations`                                                   | agent.read, agent.run.create |
| GET    | `/v1/orgs/:orgId/conversations/:conversationId`                                   | agent.read                   |
| POST   | `/v1/orgs/:orgId/conversations/:conversationId/messages`                          | agent.read, agent.run.create |
| PATCH  | `/v1/orgs/:orgId/conversations/:conversationId`                                   | agent.read                   |
| DELETE | `/v1/orgs/:orgId/conversations/:conversationId`                                   | agent.read                   |
| POST   | `/v1/orgs/:orgId/conversations/:conversationId/checkpoints`                       | agent.read                   |
| POST   | `/v1/orgs/:orgId/conversations/:conversationId/checkpoints/:checkpointId/restore` | agent.read                   |
| DELETE | `/v1/orgs/:orgId/conversations/:conversationId/checkpoints/:checkpointId`         | agent.read                   |
| GET    | `/v1/orgs/:orgId/ai/models`                                                       | agent.read                   |

**assistant/assistant.controller.ts** (prefix `/v1/`)

| Method | Path                                                               | Policy action       |
| ------ | ------------------------------------------------------------------ | ------------------- |
| GET    | `/v1/orgs/:orgId/assistant/settings`                               | assistant.read      |
| PUT    | `/v1/orgs/:orgId/assistant/settings`                               | assistant.configure |
| GET    | `/v1/orgs/:orgId/assistant/runs`                                   | assistant.read      |
| GET    | `/v1/orgs/:orgId/projects/:projectId/profile`                      | project.read        |
| PUT    | `/v1/orgs/:orgId/projects/:projectId/profile`                      | game_profile.update |
| GET    | `/v1/orgs/:orgId/projects/:projectId/feedback`                     | feedback.read       |
| POST   | `/v1/orgs/:orgId/projects/:projectId/feedback`                     | feedback.write      |
| DELETE | `/v1/orgs/:orgId/projects/:projectId/feedback/:feedbackId`         | feedback.write      |
| GET    | `/v1/orgs/:orgId/projects/:projectId/assistant/runs`               | assistant.read      |
| POST   | `/v1/orgs/:orgId/projects/:projectId/assistant/runs`               | assistant.run       |
| GET    | `/v1/orgs/:orgId/projects/:projectId/assistant/runs/:runId`        | assistant.read      |
| PUT    | `/v1/orgs/:orgId/projects/:projectId/assistant/runs/:runId/rating` | assistant.run       |

**audit-log/audit-log.controller.ts** (prefix `/v1/orgs/:orgId/audit-log`)

| Method | Path                        | Policy action  |
| ------ | --------------------------- | -------------- |
| GET    | `/v1/orgs/:orgId/audit-log` | audit_log.read |

**auth/auth.controller.ts** (prefix `/v1/auth`)

| Method | Path                           | Policy action |
| ------ | ------------------------------ | ------------- |
| GET    | `/v1/auth/signup-mode`         | —             |
| GET    | `/v1/auth/referral`            | —             |
| POST   | `/v1/auth/referral`            | —             |
| POST   | `/v1/auth/signup`              | —             |
| POST   | `/v1/auth/login`               | —             |
| POST   | `/v1/auth/mfa/login`           | —             |
| GET    | `/v1/auth/mfa`                 | —             |
| POST   | `/v1/auth/mfa/setup`           | —             |
| POST   | `/v1/auth/mfa/confirm`         | —             |
| POST   | `/v1/auth/mfa/disable`         | —             |
| POST   | `/v1/auth/mfa/recovery-codes`  | —             |
| POST   | `/v1/auth/logout`              | —             |
| GET    | `/v1/auth/me`                  | —             |
| GET    | `/v1/auth/sessions`            | —             |
| DELETE | `/v1/auth/sessions/:sessionId` | —             |
| POST   | `/v1/auth/email/resend`        | —             |
| POST   | `/v1/auth/email/verify`        | —             |
| POST   | `/v1/auth/password/forgot`     | —             |
| POST   | `/v1/auth/password/reset`      | —             |

**auth/oauth.controller.ts** (prefix `/v1/auth`)

| Method | Path                                | Policy action |
| ------ | ----------------------------------- | ------------- |
| GET    | `/v1/auth/providers`                | —             |
| GET    | `/v1/auth/oauth/:provider/start`    | —             |
| POST   | `/v1/auth/oauth/:provider/link`     | —             |
| GET    | `/v1/auth/oauth/:provider/callback` | —             |
| GET    | `/v1/auth/oauth/pending`            | —             |
| POST   | `/v1/auth/oauth/finish`             | —             |
| GET    | `/v1/auth/methods`                  | —             |
| DELETE | `/v1/auth/methods/:provider`        | —             |

**billing/billing.controller.ts** (prefix `/v1/`)

| Method | Path                                  | Policy action  |
| ------ | ------------------------------------- | -------------- |
| GET    | `/v1/orgs/:orgId/billing`             | billing.read   |
| GET    | `/v1/orgs/:orgId/billing/usage`       | billing.read   |
| GET    | `/v1/orgs/:orgId/billing/ledger`      | billing.read   |
| PUT    | `/v1/orgs/:orgId/billing/spend-limit` | billing.manage |
| POST   | `/v1/orgs/:orgId/billing/checkout`    | billing.manage |
| POST   | `/v1/orgs/:orgId/billing/portal`      | billing.manage |
| POST   | `/v1/orgs/:orgId/billing/redeem`      | billing.manage |
| POST   | `/v1/billing/stripe/webhook`          | —              |

**connections/connections.controller.ts** (prefix `/v1/`)

| Method | Path                                                            | Policy action     |
| ------ | --------------------------------------------------------------- | ----------------- |
| GET    | `/v1/orgs/:orgId/connections`                                   | connection.read   |
| POST   | `/v1/orgs/:orgId/connections/roblox/oauth/start`                | connection.create |
| GET    | `/v1/connections/roblox/oauth/callback`                         | connection.create |
| POST   | `/v1/orgs/:orgId/connections/api-keys`                          | connection.create |
| POST   | `/v1/orgs/:orgId/connections/:connectionId/discover`            | connection.read   |
| POST   | `/v1/orgs/:orgId/connections/:connectionId/projects/:projectId` | connection.create |
| DELETE | `/v1/orgs/:orgId/connections/:connectionId/projects/:projectId` | connection.revoke |
| DELETE | `/v1/orgs/:orgId/connections/:connectionId`                     | connection.revoke |
| GET    | `/v1/orgs/:orgId/projects/:projectId/capabilities`              | connection.read   |

**game-health/game-health.controller.ts** (prefix `/v1/orgs/:orgId/projects/:projectId/health`)

| Method | Path                                                 | Policy action  |
| ------ | ---------------------------------------------------- | -------------- |
| GET    | `/v1/orgs/:orgId/projects/:projectId/health`         | analytics.read |
| POST   | `/v1/orgs/:orgId/projects/:projectId/health/refresh` | health.refresh |

**health/health.controller.ts** (prefix `/v1/health`)

| Method | Path               | Policy action |
| ------ | ------------------ | ------------- |
| GET    | `/v1/health/live`  | —             |
| GET    | `/v1/health/ready` | —             |

**insights/insights.controller.ts** (prefix `/v1/orgs/:orgId`)

| Method | Path                                                                                   | Policy action            |
| ------ | -------------------------------------------------------------------------------------- | ------------------------ |
| GET    | `/v1/orgs/:orgId/insights`                                                             | analytics.read           |
| POST   | `/v1/orgs/:orgId/insights/refresh`                                                     | health.refresh           |
| GET    | `/v1/orgs/:orgId/insights/access`                                                      | —                        |
| GET    | `/v1/orgs/:orgId/insights/suggestions`                                                 | analytics.read           |
| GET    | `/v1/orgs/:orgId/insights/signals`                                                     | analytics.read           |
| GET    | `/v1/orgs/:orgId/insights/ad-readiness`                                                | analytics.read           |
| GET    | `/v1/orgs/:orgId/releases/:releaseId/impact`                                           | analytics.read           |
| GET    | `/v1/orgs/:orgId/campaign-plans`                                                       | analytics.read           |
| POST   | `/v1/orgs/:orgId/campaign-plans`                                                       | campaign.manage          |
| PATCH  | `/v1/orgs/:orgId/campaign-plans/:planId`                                               | campaign.manage          |
| DELETE | `/v1/orgs/:orgId/campaign-plans/:planId`                                               | campaign.manage          |
| GET    | `/v1/orgs/:orgId/projects/:projectId/analytics-webhook`                                | analytics.read           |
| PUT    | `/v1/orgs/:orgId/projects/:projectId/analytics-webhook`                                | analytics.webhook.manage |
| DELETE | `/v1/orgs/:orgId/projects/:projectId/analytics-webhook`                                | analytics.webhook.manage |
| POST   | `/v1/webhooks/roblox/:orgId/:webhookId` (RobloxWebhookController, public, HMAC-signed) | —                        |

**library/docs.controller.ts** (prefix `/v1/orgs/:orgId/docs`)

| Method | Path                          | Policy action               |
| ------ | ----------------------------- | --------------------------- |
| GET    | `/v1/orgs/:orgId/docs`        | project.read                |
| POST   | `/v1/orgs/:orgId/docs`        | project.notes               |
| GET    | `/v1/orgs/:orgId/docs/:docId` | project.notes, project.read |
| PATCH  | `/v1/orgs/:orgId/docs/:docId` | project.notes               |
| DELETE | `/v1/orgs/:orgId/docs/:docId` | project.notes               |

**library/library.controller.ts** (prefix `/v1/`)

| Method | Path                                                  | Policy action                      |
| ------ | ----------------------------------------------------- | ---------------------------------- |
| PATCH  | `/v1/auth/profile`                                    | —                                  |
| GET    | `/v1/orgs/:orgId/me/membership`                       | org.read                           |
| PATCH  | `/v1/orgs/:orgId/me/membership`                       | org.read                           |
| GET    | `/v1/orgs/:orgId/library`                             | agent.read, org.read, project.read |
| POST   | `/v1/orgs/:orgId/library/experiences/:projectId/open` | project.read                       |
| PATCH  | `/v1/orgs/:orgId/library/experiences/:projectId`      | project.read                       |
| GET    | `/v1/orgs/:orgId/search`                              | org.read                           |
| GET    | `/v1/orgs/:orgId/scheduled`                           | agent.read                         |
| GET    | `/v1/orgs/:orgId/me/preferences`                      | org.read                           |
| PATCH  | `/v1/orgs/:orgId/me/preferences`                      | org.read                           |

**mcp/mcp.controller.ts** (prefix `/v1/`)

| Method | Path                                           | Policy action                              |
| ------ | ---------------------------------------------- | ------------------------------------------ |
| POST   | `/v1/mcp`                                      | —                                          |
| GET    | `/v1/mcp`                                      | —                                          |
| DELETE | `/v1/mcp`                                      | —                                          |
| GET    | `/v1/orgs/:orgId/agent-tokens`                 | task.read                                  |
| POST   | `/v1/orgs/:orgId/agent-tokens`                 | task.read, task.write                      |
| DELETE | `/v1/orgs/:orgId/agent-tokens/:tokenId`        | —                                          |
| GET    | `/v1/orgs/:orgId/task-drafts`                  | task.read                                  |
| POST   | `/v1/orgs/:orgId/task-drafts/:draftId/accept`  | liveops.manage, release.manage, task.write |
| POST   | `/v1/orgs/:orgId/task-drafts/:draftId/dismiss` | task.write                                 |

**orgs/orgs.controller.ts** (prefix `/v1/`)

| Method | Path                                        | Policy action               |
| ------ | ------------------------------------------- | --------------------------- |
| POST   | `/v1/orgs`                                  | —                           |
| GET    | `/v1/orgs`                                  | —                           |
| GET    | `/v1/orgs/:orgId`                           | org.read                    |
| PATCH  | `/v1/orgs/:orgId`                           | org.update                  |
| GET    | `/v1/orgs/:orgId/members`                   | member.list                 |
| PATCH  | `/v1/orgs/:orgId/members/:membershipId`     | member.change_role          |
| DELETE | `/v1/orgs/:orgId/members/:membershipId`     | member.leave, member.remove |
| POST   | `/v1/orgs/:orgId/invitations`               | member.invite               |
| GET    | `/v1/orgs/:orgId/invitations`               | member.invite               |
| DELETE | `/v1/orgs/:orgId/invitations/:invitationId` | member.invite               |
| POST   | `/v1/invitations/accept`                    | —                           |
| PUT    | `/v1/orgs/:orgId/icon`                      | org.update                  |
| GET    | `/v1/orgs/:orgId/icon`                      | org.read                    |
| DELETE | `/v1/orgs/:orgId/icon`                      | org.update                  |
| POST   | `/v1/orgs/:orgId/invite-links`              | member.invite               |
| GET    | `/v1/orgs/:orgId/invite-links`              | member.invite               |
| DELETE | `/v1/orgs/:orgId/invite-links/:linkId`      | member.invite               |
| POST   | `/v1/invite-links/preview`                  | —                           |
| POST   | `/v1/invite-links/accept`                   | —                           |

**projects/experience-candidates.controller.ts** (prefix `/v1/orgs/:orgId/experience-candidates`)

| Method | Path                                                         | Policy action  |
| ------ | ------------------------------------------------------------ | -------------- |
| GET    | `/v1/orgs/:orgId/experience-candidates`                      | project.read   |
| POST   | `/v1/orgs/:orgId/experience-candidates/:candidateId/accept`  | project.create |
| POST   | `/v1/orgs/:orgId/experience-candidates/:candidateId/dismiss` | project.create |

**projects/projects.controller.ts** (prefix `/v1/orgs/:orgId`)

| Method | Path                                                                   | Policy action                                  |
| ------ | ---------------------------------------------------------------------- | ---------------------------------------------- |
| GET    | `/v1/orgs/:orgId/projects`                                             | project.read                                   |
| GET    | `/v1/orgs/:orgId/projects/live`                                        | project.read                                   |
| GET    | `/v1/orgs/:orgId/audit-runs`                                           | finding.read                                   |
| POST   | `/v1/orgs/:orgId/projects`                                             | project.create                                 |
| GET    | `/v1/orgs/:orgId/projects/:projectId`                                  | project.read                                   |
| PATCH  | `/v1/orgs/:orgId/projects/:projectId`                                  | project.archive, project.create, project.notes |
| POST   | `/v1/orgs/:orgId/projects/:projectId/audit-runs/upload`                | audit.run, finding.read                        |
| GET    | `/v1/orgs/:orgId/projects/:projectId/audit-runs`                       | finding.read                                   |
| GET    | `/v1/orgs/:orgId/projects/:projectId/guardian-trend`                   | finding.read                                   |
| GET    | `/v1/orgs/:orgId/projects/:projectId/audit-runs/:auditRunId`           | finding.read                                   |
| GET    | `/v1/orgs/:orgId/projects/:projectId/audit-runs/:auditRunId/ai-review` | finding.read                                   |
| GET    | `/v1/orgs/:orgId/ai-review`                                            | finding.read                                   |
| GET    | `/v1/orgs/:orgId/projects/:projectId/findings`                         | finding.read                                   |
| POST   | `/v1/orgs/:orgId/findings/:findingId/transitions`                      | finding.transition                             |

**public/script-check.controller.ts** (prefix `/v1/public`)

| Method | Path                      | Policy action |
| ------ | ------------------------- | ------------- |
| POST   | `/v1/public/script-check` | —             |

**public/site.controller.ts** (prefix `/v1/public`)

| Method | Path                  | Policy action |
| ------ | --------------------- | ------------- |
| GET    | `/v1/public/showcase` | —             |
| POST   | `/v1/public/contact`  | —             |

**studio/studio.controller.ts** (prefix `/v1/`)

| Method | Path                                             | Policy action                                                                  |
| ------ | ------------------------------------------------ | ------------------------------------------------------------------------------ |
| POST   | `/v1/studio/pairings`                            | —                                                                              |
| POST   | `/v1/studio/pairings/claim`                      | — (public, device code; returns a token with the role-derived capability list) |
| GET    | `/v1/studio/me`                                  | — (bearer `lfs_`; reports role capabilities)                                   |
| DELETE | `/v1/studio/me`                                  | — (own token; `studio.manage` only for someone else's)                         |
| POST   | `/v1/studio/place`                               | project.read                                                                   |
| POST   | `/v1/studio/audits`                              | audit.run, finding.read                                                        |
| GET    | `/v1/studio/audits/:auditRunId/ai-review`        | finding.read                                                                   |
| GET    | `/v1/studio/findings`                            | finding.read                                                                   |
| POST   | `/v1/studio/assistant/runs`                      | assistant.run                                                                  |
| GET    | `/v1/studio/assistant/runs/:runId`               | assistant.read                                                                 |
| GET    | `/v1/orgs/:orgId/studio/pairings/:userCode`      | studio.connect                                                                 |
| POST   | `/v1/orgs/:orgId/studio/pairings/approve`        | studio.connect                                                                 |
| POST   | `/v1/orgs/:orgId/studio/pairings/:userCode/deny` | studio.connect                                                                 |
| GET    | `/v1/orgs/:orgId/studio/tokens`                  | studio.read                                                                    |
| DELETE | `/v1/orgs/:orgId/studio/tokens/:tokenId`         | studio.manage                                                                  |

**trust/inbox.controller.ts** (prefix `/v1/inbox`)

| Method | Path                     | Policy action |
| ------ | ------------------------ | ------------- |
| GET    | `/v1/inbox`              | —             |
| GET    | `/v1/inbox/unread-count` | —             |
| POST   | `/v1/inbox/mark`         | —             |
| POST   | `/v1/inbox/read-all`     | —             |

**trust/trust-admin.controller.ts** (prefix `/v1/trust-admin`)

| Method | Path                                    | Policy action |
| ------ | --------------------------------------- | ------------- |
| GET    | `/v1/trust-admin/me`                    | —             |
| GET    | `/v1/trust-admin/overview`              | —             |
| PATCH  | `/v1/trust-admin/reports/:id`           | —             |
| POST   | `/v1/trust-admin/known-issues`          | —             |
| PATCH  | `/v1/trust-admin/known-issues/:id`      | —             |
| POST   | `/v1/trust-admin/announcements`         | —             |
| PATCH  | `/v1/trust-admin/announcements/:id`     | —             |
| POST   | `/v1/trust-admin/announcements/:id/end` | —             |

**trust/trust.controller.ts** (prefix `/v1/`)

| Method | Path                            | Policy action |
| ------ | ------------------------------- | ------------- |
| GET    | `/v1/public/status`             | —             |
| GET    | `/v1/announcements`             | —             |
| GET    | `/v1/known-issues`              | —             |
| PUT    | `/v1/known-issues/:id/affected` | —             |
| GET    | `/v1/reports`                   | —             |
| POST   | `/v1/reports`                   | —             |

**work/work-sessions.controller.ts** (prefix `/v1/orgs/:orgId`)

| Method | Path                                             | Policy action         |
| ------ | ------------------------------------------------ | --------------------- |
| GET    | `/v1/orgs/:orgId/work-sessions`                  | task.read             |
| GET    | `/v1/orgs/:orgId/work-sessions/:sessionId`       | task.read             |
| PATCH  | `/v1/orgs/:orgId/work-sessions/:sessionId`       | task.read             |
| POST   | `/v1/orgs/:orgId/work-sessions/:sessionId/tasks` | task.read, task.write |
| GET    | `/v1/orgs/:orgId/work-log/settings`              | task.read             |
| PUT    | `/v1/orgs/:orgId/work-log/settings`              | task.read, task.write |

**work/work.controller.ts** (prefix `/v1/orgs/:orgId`)

| Method | Path                                                           | Policy action              |
| ------ | -------------------------------------------------------------- | -------------------------- |
| GET    | `/v1/orgs/:orgId/command-center`                               | task.read                  |
| GET    | `/v1/orgs/:orgId/tasks`                                        | task.read                  |
| POST   | `/v1/orgs/:orgId/tasks`                                        | task.write                 |
| GET    | `/v1/orgs/:orgId/tasks/by-number/:number`                      | task.read                  |
| GET    | `/v1/orgs/:orgId/tasks/:taskId`                                | task.read                  |
| PATCH  | `/v1/orgs/:orgId/tasks/:taskId`                                | task.write                 |
| DELETE | `/v1/orgs/:orgId/tasks/:taskId`                                | task.delete                |
| POST   | `/v1/orgs/:orgId/tasks/:taskId/comments`                       | task.comment               |
| POST   | `/v1/orgs/:orgId/tasks/:taskId/dependencies`                   | task.write                 |
| DELETE | `/v1/orgs/:orgId/tasks/:taskId/dependencies/:blockedById`      | task.write                 |
| POST   | `/v1/orgs/:orgId/projects/:projectId/findings/:findingId/task` | finding.read, task.write   |
| GET    | `/v1/orgs/:orgId/releases`                                     | release.read               |
| POST   | `/v1/orgs/:orgId/releases`                                     | release.manage             |
| GET    | `/v1/orgs/:orgId/releases/:releaseId`                          | release.read               |
| PATCH  | `/v1/orgs/:orgId/releases/:releaseId`                          | release.manage             |
| GET    | `/v1/orgs/:orgId/liveops/events`                               | liveops.read               |
| POST   | `/v1/orgs/:orgId/liveops/events`                               | liveops.manage             |
| GET    | `/v1/orgs/:orgId/liveops/events/:eventId`                      | liveops.read               |
| PATCH  | `/v1/orgs/:orgId/liveops/events/:eventId`                      | liveops.manage             |
| POST   | `/v1/orgs/:orgId/liveops/events/:eventId/shift`                | liveops.manage, task.write |
| DELETE | `/v1/orgs/:orgId/liveops/events/:eventId`                      | liveops.manage             |

---

## 4. Packages (`packages/*`)

Tests: "unit" = `*.test.ts` without I/O, "int" = `*.int.test.ts` against Postgres. Line counts
exclude tests and generated code.

| Package                                                      | Purpose                                                                                                                                                                                                                       | Main services / exports                                                                                        | Tests                                                                                                                                                                                 |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config`                                                     | Env parsing and production guard rails (refuses mock Roblox/assistant, `LOCAL_DEV_KMS_KEY`, http origins in prod)                                                                                                             | `loadConfig`                                                                                                   | 1 unit                                                                                                                                                                                |
| `contracts`                                                  | zod schemas (`.strict()` requests), DTOs, `AppError`, changelog, Guardian rule docs                                                                                                                                           | 28 modules (auth, orgs, projects, audits, connections, insights, work, agents, billing, trust, …)              | 1 unit                                                                                                                                                                                |
| `security`                                                   | Tokens/hashing, Argon2id, TOTP, envelope encryption + `LocalDevKms`, Roblox webhook HMAC, UUIDv7, redaction lists                                                                                                             | `EnvelopeEncryptor`, `verifyRobloxWebhookSignature`, `hashToken`                                               | 7 unit                                                                                                                                                                                |
| `observability`                                              | pino logger with header/sensitive-key redaction                                                                                                                                                                               | `createLogger`                                                                                                 | 1 unit                                                                                                                                                                                |
| `db`                                                         | Prisma client, `withTenant` (sets `app.org_id` for RLS), `withPlatformAdmin` (read-only cross-tenant reads), role check (refuses BYPASSRLS)                                                                                   | `createPrismaClient`, `withTenant`                                                                             | 2 int (schema, RLS)                                                                                                                                                                   |
| `policy`                                                     | Closed action list, roles, `authorize()` (deny by default, human-only actions, owner/last-owner rules, self-approval)                                                                                                         | `authorize`, `roleCan`, `ACTIONS`                                                                              | 1 unit                                                                                                                                                                                |
| `audit-log`                                                  | Append-only audit writes and org listing                                                                                                                                                                                      | `AuditLogService`                                                                                              | 1 int                                                                                                                                                                                 |
| `identity`                                                   | Sessions, password login + lockout, email verify/reset, MFA (TOTP + recovery), Google/Roblox OIDC sign-in, signup tickets                                                                                                     | `IdentityService`, `AccountEmailService`, `MfaService`, `SocialSignInService` (`GoogleSignIn`, `RobloxSignIn`) | 1 unit, 4 int                                                                                                                                                                         |
| `orgs`                                                       | Studios, memberships, roles, invitations, invite links, icons; `getMembershipContext` + `assertAllowed`                                                                                                                       | `OrgsService`                                                                                                  | 1 int                                                                                                                                                                                 |
| `projects`                                                   | Experiences, Guardian uploads/audit runs/findings/trend, experience candidates (from Studio/MCP)                                                                                                                              | `ProjectsService`, `AuditsService`, `ExperienceCandidatesService`                                              | 1 int                                                                                                                                                                                 |
| `guardian`                                                   | Framework-free static analyzer: Luau lexer/analysis, `.rbxlx`/Luau-folder/Studio-snapshot parsers, inventory, 26 rules (monetization, receipts, reliability, performance, security, quality)                                  | `runAudit`, `ENGINE_VERSION`                                                                                   | 4 unit (engine, lexer, parse, data-and-network rules). No dedicated tests for `monetization`, `receipts`, `reliability`, `security` rule files (covered only via engine/e2e fixtures) |
| `review`                                                     | Opt-in AI script review: select scripts, seal source, Claude structured output (no tools, adaptive thinking), validate, erase source                                                                                          | `ReviewService`                                                                                                | 1 unit, 1 int                                                                                                                                                                         |
| `connections`                                                | Roblox OAuth (PKCE, nonce, single-use refresh), API keys (introspect), capability discovery, analytics queries, mock adapter + demo data                                                                                      | `ConnectionsService`, `RobloxHttpAdapter`, `RobloxMockAdapter`, `AccessCredential`                             | 2 unit, 1 int                                                                                                                                                                         |
| `health`                                                     | Game health reports (crash/memory/FPS), Insights (stored metric observations, benchmarks, signals, suggestions, ad readiness, release impact, seasons), campaign plans, Roblox analytics webhooks, analytics access explainer | `HealthService`, `InsightsService`, `CampaignsService`, `AnalyticsWebhooksService`                             | 5 unit, 1 int                                                                                                                                                                         |
| `assistant`                                                  | Studio assistant: plan from stored data (profile, feedback, findings, inventory), settings, ratings, feedback inbox, game profile                                                                                             | `AssistantService`                                                                                             | 1 unit, 1 int                                                                                                                                                                         |
| `agents`                                                     | Agent definitions, schedules, runs, conversations + checkpoints, LuaFlow-owned step loop over the Messages API with per-tool policy gate, citations, model roster                                                             | `AgentsService`, `runAgentLoop`, `PolicyAuthorizer`                                                            | 3 unit, **0 int**                                                                                                                                                                     |
| `mcp`                                                        | MCP server (stateless Streamable HTTP), agent tokens, tool catalog shared with agents                                                                                                                                         | `McpServer`, `AgentTokenService`, tool definitions                                                             | 1 unit, **0 int**                                                                                                                                                                     |
| `work`                                                       | Tasks, comments, dependencies, releases, LiveOps events, command center, task drafts, work sessions/work log                                                                                                                  | `WorkService`, `WorkSessionsService`                                                                           | 2 unit, 1 int                                                                                                                                                                         |
| `library`                                                    | Library (pins, recents), docs, member profile/preferences, search, scheduled view                                                                                                                                             | `LibraryService`, `DocsService`, `ProfileService`                                                              | 1 unit, **0 int**                                                                                                                                                                     |
| `studio`                                                     | Plugin device-code pairing and `lfs_` tokens                                                                                                                                                                                  | `StudioLinkService`                                                                                            | 1 int                                                                                                                                                                                 |
| `mailer`                                                     | SMTP and dev-file mailer, templates                                                                                                                                                                                           | `SmtpMailer`, `DevOutboxMailer`                                                                                | 1 unit                                                                                                                                                                                |
| `site`                                                       | Homepage showcase with live Roblox numbers, live stats cache, write-only contact inbox                                                                                                                                        | `ShowcaseService`, `LiveStatsService`, `ContactService`                                                        | 1 unit                                                                                                                                                                                |
| `billing`                                                    | Plans, AI credits (buckets, reservations, ledger), Stripe checkout/portal/webhook, beta codes, referrals, access (invite-only), platform admin                                                                                | `BillingService`, `CreditsService`, `PlatformAdminService`, `ReferralService`, `AccessService`, `StripeHttp`   | 0 unit, 3 int                                                                                                                                                                         |
| `trust`                                                      | Product reports, known issues, announcements, inbox                                                                                                                                                                           | `TrustService`, `InboxService`                                                                                 | 1 unit, **0 int**                                                                                                                                                                     |
| `analytics` (new in `b456f0b`, not on `origin/ops-combined`) | Metric catalog and hashing skeleton for first-party SDK analytics                                                                                                                                                             | `metrics`, `hashing`                                                                                           | 1 unit                                                                                                                                                                                |

Packages with database services but no `*.int.test.ts`: `agents`, `mcp`, `library`, `trust`
(they are exercised only through `apps/api/test/*.e2e.test.ts`). Packages with no unit tests:
`audit-log`, `billing`, `jobs`, `orgs`, `projects`, `studio`. The web app has 6 unit test files
(all in `lib/`), no component tests and no browser E2E. The worker has one int test (`sweep`).

---

## 5. Prisma schema (`packages/db/prisma/schema.prisma`)

81 models on `origin/ops-combined` (98 after `b456f0b`). "RLS" = `ENABLE` + `FORCE ROW LEVEL
SECURITY` with `tenant_isolation` policy `org_id = app_current_org_id()` in the migrations.

| Domain                         | Models                                                                                                                                                                                                                                                                                                                               | Org scoping                                                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity                       | `User`, `PasswordCredential`, `Session`, `UserToken`, `TotpFactor`, `MfaRecoveryCode`, `ExternalIdentity`, `SignupTicket`, `MfaChallenge`                                                                                                                                                                                            | User-level, no `org_id`                                                                                                                                                                    |
| Orgs                           | `Organization`, `Membership`, `Invitation`, `OrgIcon`, `InviteLink`                                                                                                                                                                                                                                                                  | `org_id`, **no RLS** (looked up before a tenant is known)                                                                                                                                  |
| Audit                          | `AuditLog`                                                                                                                                                                                                                                                                                                                           | nullable `org_id`, no RLS; append-only trigger, `UPDATE/DELETE` revoked from `luaflow_app`                                                                                                 |
| Projects / Guardian            | `Project`, `SourceSnapshot`, `AuditRun`, `Finding`, `FindingOccurrence`, `FindingEvidence`, `FindingStatusChange`, `AiReview`                                                                                                                                                                                                        | RLS; composite FKs `(org_id, …)`                                                                                                                                                           |
| Jobs                           | `JobRun`                                                                                                                                                                                                                                                                                                                             | RLS                                                                                                                                                                                        |
| Connections                    | `Connection`, `ConnectionScope`, `ProjectConnection`, `EncryptedSecret`, `CapabilityStatus`, `OAuthFlow`                                                                                                                                                                                                                             | RLS except `oauth_flows` (documented exemption: looked up by state hash)                                                                                                                   |
| Assistant                      | `GameProfile`, `AssistantSettings`, `FeedbackItem`, `AssistantRun`                                                                                                                                                                                                                                                                   | RLS                                                                                                                                                                                        |
| Studio                         | `StudioPairing` (nullable org), `StudioToken`                                                                                                                                                                                                                                                                                        | no RLS (looked up by hash; documented)                                                                                                                                                     |
| Health / Insights              | `HealthReport`, `MetricObservation`, `MetricFetch`, `AnalyticsWebhook`, `AnalyticsWebhookEvent`, `CampaignPlan`                                                                                                                                                                                                                      | RLS                                                                                                                                                                                        |
| Work                           | `Release`, `Task`, `TaskComment`, `TaskDependency`, `TaskEvent`, `LiveOpsEvent`, `TaskDraft`, `WorkSession`, `WorkLogSetting`                                                                                                                                                                                                        | RLS                                                                                                                                                                                        |
| Agents / MCP                   | `Agent`, `AgentRun`, `AgentRunStep`, `Conversation`, `ConversationMessage`, `ConversationCheckpoint`, `AgentToken`                                                                                                                                                                                                                   | RLS except `agent_tokens` (documented)                                                                                                                                                     |
| Billing                        | `BillingAccount`, `CreditBucket`, `CreditReservation`, `CreditLedgerEntry`, `AiUsageEvent`, `StripeEvent`, `BetaCode`, `BetaRedemption`, `FeatureFlag`, `AccessInvite`, `AccessInviteUse`, `ReferralCode`, `Referral`                                                                                                                | RLS on credit tables and `ai_usage_events` (plus a SELECT-only `platform_admin_read` policy); **no RLS** on `billing_accounts`, `stripe_events`, `beta_redemptions` (no documented reason) |
| Library                        | `ExperienceCandidate`, `MemberProjectState`, `MemberPreference`, `Doc`                                                                                                                                                                                                                                                               | RLS                                                                                                                                                                                        |
| Site                           | `ContactMessage`                                                                                                                                                                                                                                                                                                                     | RLS insert-only policy (app can write, not read)                                                                                                                                           |
| Trust                          | `ProductReport`, `KnownIssue`, `KnownIssueAffected`, `Announcement`, `InboxState`                                                                                                                                                                                                                                                    | Platform-level, no `org_id` (`ProductReport.studioId` optional)                                                                                                                            |
| Analytics platform (`b456f0b`) | `AnalyticsIngestKey`, `AnalyticsSettings`, `AnalyticsEvent`, `AnalyticsPlayer`, `AnalyticsPlayerDay`, `AnalyticsIngestRejection`, `SavedAnalysis`, `Dashboard`, `Segment`, `SegmentSnapshot`, `Experiment`, `ExperimentVariant`, `ExperimentExposure`, `RemoteConfig`, `RemoteConfigRule`, `RemoteConfigVersion`, `AnalyticsAnomaly` | RLS on all but `analytics_ingest_keys` (documented: looked up by hash)                                                                                                                     |

Composite FK exceptions (single-column FKs from tenant child tables to tenant parents):
`TaskDraft.tokenId` and `.agentRunId` (`schema.prisma:1303-1304`), `WorkSession.tokenId` (`:1348`),
`AgentRun.agentId` and `.conversationId` (`:1467`, `:1471`), `ConversationMessage.conversationId`
(`:1607`), `ConversationCheckpoint.conversationId` (`:1626`). All are on RLS tables, and the
`SetNull` ones cannot be composite without nulling `org_id`, but the two `Cascade` ones could.

### Migrations (`packages/db/prisma/migrations`)

`20261026061127_init`, `20261026070000_app_role_grants`, `20261026071817_projects_and_audits`,
`20261026090000_mfa`, `20261026093000_job_runs`, `20261026100000_roblox_connections`,
`20261026110000_assistant`, `20261026120000_studio_link`, `20261026130000_game_health`,
`20261026140000_ai_review`, `20261026183220_contact_messages`, `20261026193334_work_management`,
`20261026210000_social_sign_in`, `20261026220000_agent_mcp`, `20261026233000_agents`,
`20261027013000_studio_details_invite_links`, `20261027020000_liveops_conversations`,
`20261027030000_draft_plans_check`, `20261027060000_agent_token_rejections`,
`20261027060000_ai_workspace_analytics`, `20261027070000_billing_credits`,
`20261027070000_library_preferences`, `20261027071000_access_and_referrals`,
`20261027080000_experience_owner`, `20261027090000_experience_candidates`,
`20261027100000_work_sessions`, `20261027101000_profile_and_agent`, `20261027102000_docs`,
`20261027110000_trust_feedback`, `20261027110100_inbox` (30), plus
`20261027140000_analytics_platform` in `b456f0b`. Two pairs share a timestamp prefix
(`20261027060000_*`, `20261027070000_*`); order then falls back to name, which works but is fragile.

---

## 6. Existing analytics: how Roblox data is fetched, cached and refreshed

All Roblox calls go through `RobloxPort` (`packages/connections/src/roblox-port.ts`); the real
adapter is `RobloxHttpAdapter` (`roblox-http.ts`, base `https://apis.roblox.com`): OAuth token
exchange/refresh/revoke, `verifyIdToken`, `grantedUniverses`, `introspectApiKey`, `getUniverse`,
`queryMetric` (Analytics Query API, async operations) and `queryBenchmark`
(`/analytics-benchmark/v1/universes/{id}/benchmarks`, **listed as Unverified in doc 06 §84**).
Credentials are unsealed per call through `AccessCredential` (OAuth refresh serialized per
connection). Without OAuth client config the mock adapter serves `analytics-demo.ts` data and the
UI shows a demo badge. There is **no developer-product or game-pass catalog call** in the port,
although CLAUDE.md lists `developer-product:read` / `game-pass:read` as MVP scopes.

| Feature                                            | Where                                                                                                   | Roblox data                                                                                                                                                                  | Stored / cached                                                                            | Refresh cadence                                                                                                                                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Capability discovery                               | `connections.service.ts` `discover` (job `connections.discover`)                                        | Granted universes, key introspection, universe info                                                                                                                          | `capability_statuses`, `connection_scopes`                                                 | On connect, on "Check again" (`POST /connections/:id/discover`)                                                                                                                                                         |
| Game health                                        | `packages/health/src/health.service.ts` (job `health.refresh`), `GET/POST /projects/:id/health`         | `ClientCrashRate15m` (by `PlaceVersion`), `MemoryUsageAvg` (by `ServerAgeBucket`), `OomUnexpectedExits`, `ServerCrashCount`, `ServerFrameRateAvg`, `PeakConcurrentPlayers`   | One `health_reports` row per refresh with checks                                           | **Manual only**; a report from the last 10 min is reused (`REUSE_WINDOW_MS`)                                                                                                                                            |
| Insights                                           | `packages/health/src/insights.service.ts` (job `insights.refresh`), `GET /orgs/:id/insights?projectId=` | `DailyActiveUsers`, `ForwardD1Retention`, `ForwardD7Retention`, `AverageSessionLengthMinutes`, `ClientCrashRate15m`, `DailyRevenue`, `PayingUsersCVR`, plus daily benchmarks | `metric_observations` (value + Roblox status + fetched time), `metric_fetches` (fetch log) | Worker `insights-tick` every 60 min enqueues projects with `ANALYTICS_READ=AVAILABLE` whose last series fetch is older than 20 h; manual refresh allowed once per 10 min; the page polls every 3 s while a refresh runs |
| Signals, suggestions, ad readiness, release impact | `insights.service.ts`, `suggestions.ts`, `seasons.ts`                                                   | None (computed from stored observations + releases + campaign plans)                                                                                                         | —                                                                                          | On read                                                                                                                                                                                                                 |
| Analytics alert webhooks                           | `webhooks.service.ts`, `POST /v1/webhooks/roblox/:orgId/:webhookId`                                     | Pushed by Roblox, HMAC verified with a sealed per-webhook secret                                                                                                             | `analytics_webhook_events` (dedup by `NotificationId`)                                     | Push                                                                                                                                                                                                                    |
| Campaign plans                                     | `campaigns.service.ts`                                                                                  | None (spend and results typed in by hand)                                                                                                                                    | `campaign_plans`                                                                           | —                                                                                                                                                                                                                       |
| Monetization / store                               | `components/app/monetization-table.tsx`                                                                 | **None from Roblox**: reads the latest Guardian audit report (monetization/receipt findings, inventory)                                                                      | Audit report (web `staleTime: Infinity`)                                                   | When a new audit runs                                                                                                                                                                                                   |
| Live player counts                                 | `packages/site/src/live-stats.ts` + `games-port.ts` (`GET /projects/live`, `/public/showcase`)          | Public `games.roblox.com/v1/games`, `thumbnails.roblox.com`, `apis.roblox.com/universes/v1/places/{id}/universe` (not in doc 06)                                             | In-process map, 1 min                                                                      | On read                                                                                                                                                                                                                 |
| Public example games                               | `apps/web/lib/example-games.ts`                                                                         | Same public endpoints, called from the Next server directly                                                                                                                  | Next fetch cache 120 s                                                                     | On read                                                                                                                                                                                                                 |

Game health and Insights both fetch `ClientCrashRate15m` independently into two different tables.

---

## 7. AI infrastructure

| Piece                | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Tools                                                                                                                                                                                                                                                                                                                                                                                                                                             | Writes / approval                                                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/assistant` | Per-experience "plan" runs from stored data (game profile, feedback, findings, inventory). Messages API with structured output, **no tools** (`anthropic-model.ts:22`). Job `assistant.run`. Used by the web and by the Studio plugin (`POST /v1/studio/assistant/runs`).                                                                                                                                                                                                                                          | None                                                                                                                                                                                                                                                                                                                                                                                                                                              | None; output is a plan with evidence refs, rated by members                                                                                                                                                               |
| `packages/review`    | Opt-in AI review of selected scripts per upload. Structured output, no tools, adaptive thinking. Sealed source is erased when the review ends or after 24 h (sweep). Job `review.run`.                                                                                                                                                                                                                                                                                                                             | None                                                                                                                                                                                                                                                                                                                                                                                                                                              | None                                                                                                                                                                                                                      |
| `packages/agents`    | Agents (name, instructions, read tools, `canPropose`, schedule), one-off questions and conversations with checkpoints. LuaFlow-owned loop (`runner.ts`): model step → tool calls → results until `finish_run`; caps 12 tool calls / 4 proposals per run (`agents.service.ts:590`). Every tool call is gated by `authorize()` with `actor: {type:'agent'}` (`agents.service.ts:555-587`). Job `agent.run`; `agents-tick` every 5 min starts scheduled agents. Model roster: opus / fable / sonnet / haiku families. | Read tools from the MCP catalog (`AGENT_READ_TOOL_NAMES` or the agent's `reads`); draft tools only when the member's role has `task.write`                                                                                                                                                                                                                                                                                                        | Proposals are `TaskDraft` rows; a person accepts/dismisses on Operations (`POST /task-drafts/:id/accept, dismiss`, `task.write`, plus `release.manage`/`liveops.manage` for plan drafts)                                  |
| `packages/mcp`       | `POST /v1/mcp` (stateless Streamable HTTP, JSON). Bearer `shiplua_` tokens per user and studio, scope READ or DRAFT, TTL, revocable, last-rejected tracking.                                                                                                                                                                                                                                                                                                                                                       | Read: `get_studio`, `get_project_context`, `get_briefing`, `list_tasks`, `get_task`, `list_releases`, `get_release`, `list_experiences`, `list_findings`, `list_events`, `get_event`, `get_game_metrics`, `get_release_impact`, `get_ad_readiness`. Draft: `draft_task`, `propose_task_update`, `draft_release_plan`, `draft_event_plan`, `draft_work_plan`, `propose_experience`. Work log: `start_work`, `update_work`, `list_work`, `get_work` | Drafts wait for a person. Work-log tools write `work_sessions` directly; with the member's "Always allow" (`autoTasks`) setting, remaining items become tasks without a per-item approval (`work-sessions.service.ts:52`) |

Policy actions defined but never used by any service: `agent.approval.decide.development`,
`agent.approval.decide.production`, `recommendation.decide`, `audit.schedule`, `org.delete`,
`org.transfer_ownership`. There is no approval object for production writes yet; "approvals" in
the UI are task-draft accept/dismiss.

---

## 8. Worker jobs and sweeps (`apps/worker/src`)

Queues (`packages/jobs/src/catalog.ts`): `connections` (`connections.discover`, `health.refresh`,
`insights.refresh`, max 4 attempts) and `assistant` (`assistant.run` 4, `agent.run` 3,
`review.run`). Handlers in `handlers.ts` map model/Roblox unavailability to retryable errors.
The worker gets a stub authorizer that refuses all user actions (`main.ts:35-40`).

System queue (`upsertJobScheduler`, one schedule shared by replicas):

| Schedule        | Every  | Does                                                                                                                                                                        |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sweep`         | 15 min | Deletes expired sessions, user tokens, MFA challenges; per org resends stale `job_runs`; erases expired AI-review sources; returns expired credit holds; pays due referrals |
| `agents-tick`   | 5 min  | `agents.runDueSchedules()`                                                                                                                                                  |
| `insights-tick` | 60 min | `insights.refreshDue()` → enqueue `insights.refresh` (idempotency key per project per hour)                                                                                 |

Not swept: `oauth_flows`, `studio_pairings`, `signup_tickets`, expired invitations/invite links
(rows stay; they are checked by `expiresAt` on use).

---

## 9. Existing-feature inventory

Verdicts: Keep, Improve, Consolidate, Rewrite, Remove, Build New. Guardian, audits, code reviews,
AI review and game health are grouped under **Game Health / Development**.

| Feature                                                                                                    | Where                                                                                                            | Verdict          | Reason                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Game Health / Development: Guardian static analyzer** (26 rules, .rbxlx / Luau folder / Studio snapshot) | `packages/guardian`, `POST /projects/:id/audit-runs/upload`, `POST /studio/audits`                               | Keep             | Framework-free, deterministic, the product's core differentiator. Add per-rule tests for `monetization`, `receipts`, `reliability`, `security` rule files.                                                                                 |
| Game Health / Development: code reviews (audit runs, findings, transitions, trend)                         | `packages/projects/audits.service.ts`; experience "reviews" tab; `/experiences/[id]/audits/[runId]`              | Keep             | Solid tenant tests (`audits.e2e.test.ts` "isolates tenants and enforces roles on every audit route").                                                                                                                                      |
| Game Health / Development: studio-wide "Code reviews" page                                                 | `app/app/[org]/audits/page.tsx`                                                                                  | Consolidate      | Orphan (not in nav, no links); duplicates the per-experience reviews tab and the Guardian charts on `/analytics`. Fold into one Game Health / Development hub.                                                                             |
| Game Health / Development: AI script review                                                                | `packages/review`                                                                                                | Improve          | Good data-handling design (sealed, erased). Unavailable in production until a KMS adapter exists.                                                                                                                                          |
| Game Health / Development: game health report (crash/memory/FPS)                                           | `packages/health/health.service.ts`, `GET/POST /projects/:id/health`, `components/app/game-health.tsx`           | Consolidate      | Manual-only refresh, separate `health_reports` table, and fetches `ClientCrashRate15m` again although Insights already stores it. Merge into the Insights metric store with a shared refresh schedule.                                     |
| Game Health / Development: Studio plugin + device-code sign-in                                             | `apps/studio-plugin`, `packages/studio`, `/app/studio`                                                           | Improve          | Works end to end in tests; CLAUDE.md says untested in real Studio. Install scripts take the origin from request headers (SECURITY_FINDINGS S-09).                                                                                          |
| Game Health / Development: public script check demo                                                        | `POST /public/script-check`, site home                                                                           | Keep             | Stateless, rate limited, nothing stored.                                                                                                                                                                                                   |
| Insights (per experience)                                                                                  | `packages/health/insights.service.ts`; experience "insights" tab (`components/insights/experience-insights.tsx`) | Keep / Improve   | Good caching model (stored observations with Roblox status). Benchmarks endpoint is still "Unverified" in doc 06.                                                                                                                          |
| Insights (studio-wide page)                                                                                | `app/app/[org]/analytics/page.tsx`                                                                               | Consolidate      | Same `/insights?projectId=` data as the experience tab behind a project picker, plus Guardian charts. Duplicate of per-experience Insights; route name `analytics` vs nav label "Insights".                                                |
| Signals / suggestions / ad readiness / release impact                                                      | `insights.service.ts`, `suggestions.ts`, `seasons.ts`; Home "Game signals", release detail                       | Keep             | Derived from stored data only; cheap.                                                                                                                                                                                                      |
| Campaign plans (manual ad spend)                                                                           | `packages/health/campaigns.service.ts`, `/campaign-plans`                                                        | Improve          | Hand-entered; lives in the `health` package although it is marketing. Move next to Insights/ads.                                                                                                                                           |
| Roblox analytics alert webhooks                                                                            | `packages/health/webhooks.service.ts`, `/webhooks/roblox/...`                                                    | Keep             | HMAC + timestamp + NotificationId dedupe. Add a cross-tenant e2e for the settings routes.                                                                                                                                                  |
| Monetization page                                                                                          | `app/app/[org]/monetization/page.tsx`                                                                            | Remove (merge)   | Orphan; renders the same `MonetizationTable` as the experience "store" tab, and its copy says catalog prices "will appear once Roblox connections are available".                                                                          |
| Store tab (per experience)                                                                                 | `MonetizationTable` in experience page                                                                           | Improve          | Only Guardian purchase-handling findings; no developer-product / game-pass catalog fetch exists despite the documented scopes. Build the catalog read (Build New) or rename the tab.                                                       |
| Roblox connections (OAuth, API keys, discovery, access explainer)                                          | `packages/connections`, `/app/[org]/integrations`                                                                | Keep             | Careful implementation (PKCE, nonce, state hash, sealed secrets, AAD). Blocked in production by the missing KMS adapter (Build New: managed KMS adapter).                                                                                  |
| Live player counts / showcase                                                                              | `packages/site` (`LiveStatsService`), `apps/web/lib/example-games.ts`                                            | Consolidate      | Two separate fetchers of the same public Roblox endpoints (API service with 1-min cache, and the Next server directly). Endpoints not in doc 06.                                                                                           |
| Studio assistant (plan runs)                                                                               | `packages/assistant`, assistant routes, plugin                                                                   | Consolidate      | Second AI system next to `agents` (own runs table, prompt, model adapter, settings). The agent loop can do the same with read tools. Keep the plugin entry point, move execution onto agents.                                              |
| Agents, conversations, checkpoints, scheduled agents                                                       | `packages/agents`, `/ai`, `/operations`, `/scheduled`                                                            | Keep / Improve   | Per-tool policy gate with agent actor, caps, drafts only. No package int tests.                                                                                                                                                            |
| MCP server + agent tokens                                                                                  | `packages/mcp`, `/v1/mcp`, Settings → AI tools                                                                   | Keep / Improve   | Tool calls run with the token owner's `user` actor in services (S-05); no package int tests.                                                                                                                                               |
| Task drafts / approvals                                                                                    | `work.service.ts` drafts, Operations page                                                                        | Improve          | The only approval mechanism. Policy actions `agent.approval.decide.*` exist but are unused; production-write approvals are not built.                                                                                                      |
| Tasks, releases, LiveOps, command center                                                                   | `packages/work`, `/tasks`, `/releases`, `/liveops`, Home                                                         | Keep             | Covered by `work`, `liveops` e2e; a few routes lack cross-tenant cases (S-04).                                                                                                                                                             |
| Work log (AI work sessions, auto tasks)                                                                    | `work-sessions.service.ts`, `/work-log`                                                                          | Improve          | `autoTasks` lets an AI client create tasks without per-item approval; make that explicit in UI and audit.                                                                                                                                  |
| Library, docs, search, pins                                                                                | `packages/library`, `/library`, `/library/docs/*`                                                                | Keep             | Good e2e coverage; no package int tests.                                                                                                                                                                                                   |
| Feedback inbox (player feedback import)                                                                    | assistant routes `/projects/:id/feedback`, experience "feedback" tab                                             | Keep             | Delete route has no e2e coverage at all.                                                                                                                                                                                                   |
| Activity (audit log)                                                                                       | `/app/[org]/activity`, `GET /audit-log`                                                                          | Keep             | Reachable only from Home ("All activity"); add to nav under Studio.                                                                                                                                                                        |
| Inbox                                                                                                      | `packages/trust/inbox.service.ts`, `/inbox`                                                                      | Keep             | User-scoped; shows invitations by unverified email (S-10).                                                                                                                                                                                 |
| Help, reports, known issues, announcements, status                                                         | `packages/trust`, `/help`, `/status`, `/app/admin/trust`                                                         | Keep / Improve   | Trust-admin lacks the MFA check the admin console has (S-02).                                                                                                                                                                              |
| Billing, credits, Stripe, referrals, beta codes, invite-only                                               | `packages/billing`, `/billing`, `/app/admin`                                                                     | Improve          | Substantial (3,256 lines) and webhook handling is correct, but CLAUDE.md still lists billing as "Planned" and `/pricing` says "free during early access". No billing unit tests; the portal, redeem and usage routes have no e2e coverage. |
| Platform admin console                                                                                     | `/app/admin`, `/v1/admin/*`                                                                                      | Keep             | Allowlist + verified email + MFA session, audited, rate limited.                                                                                                                                                                           |
| Automations                                                                                                | `app/app/[org]/automations/page.tsx`                                                                             | Remove           | "Coming soon" placeholder, not linked; overlaps scheduled agents which already exist.                                                                                                                                                      |
| Team, invitations, invite links, roles                                                                     | `packages/orgs`, `/team`                                                                                         | Keep             | Policy edge cases (last owner, grant ceilings) are unit tested.                                                                                                                                                                            |
| Auth, MFA, sessions, social sign-in                                                                        | `packages/identity`, `(auth)` pages                                                                              | Keep             | Matches the security rules; MFA unavailable in production without KMS.                                                                                                                                                                     |
| First-party analytics platform (SDK events, experiments, remote config)                                    | `b456f0b`: schema, contracts, `packages/analytics` skeleton                                                      | Build New        | Tables and contracts only; no services or routes yet.                                                                                                                                                                                      |
| Naming (LuaFlow vs shipLua)                                                                                | packages, services, DB role, cookie, docs                                                                        | Rewrite (rename) | Internal identifiers and all architecture docs say LuaFlow; product says shipLua. Decide whether to rename internals; at least update CLAUDE.md, README and docs.                                                                          |

### Duplicated or overlapping pages

- `/app/[org]/analytics` ("Insights") vs experience `?tab=insights`: same API, same components.
- `/app/[org]/monetization` vs experience `?tab=store`: same `MonetizationTable`.
- `/app/[org]/audits` ("Code reviews") vs experience `?tab=reviews` and the Guardian charts on `/analytics`.
- Game health (overview tab) vs Insights crash rate: two pipelines, two tables, overlapping metric.
- `/scheduled` vs `/operations` vs `/automations`: scheduled agents appear on two pages and a placeholder promises a third.
- `/ai` (conversations) vs Home ask box vs Operations "ask" (`POST /agent-runs`) vs assistant runs: four entry points into two AI systems.

### Dead code and stale documentation

- Unused policy actions: `agent.approval.decide.development`, `agent.approval.decide.production`, `recommendation.decide`, `audit.schedule`, `org.delete`, `org.transfer_ownership`.
- Orphan pages: `/audits`, `/monetization`, `/automations`.
- `contracts/src/analytics-ingest.ts`, `analytics-query.ts`, `experimentation.ts` and 17 tables from `b456f0b` have no consumers yet.
- CLAUDE.md status table: phases 6 (billing) and 7 (supervised agent) are marked "Planned" but `packages/billing`, `packages/agents` and `packages/mcp` are implemented and deployed. `docs/render-deploy.md` (referenced in the brief) does not exist; the guide is `docs/deploy/render.md`.
- `SESSION_COOKIES` in `apps/api/src/common/rate-limits.ts:63` hard-codes cookie names instead of using `sessionCookieName(config)`.

### Missing tests (highest value first)

1. Cross-tenant e2e cases for the org routes listed in SECURITY_FINDINGS S-04.
2. Int tests for `packages/agents`, `packages/mcp`, `packages/library`, `packages/trust`.
3. Guardian per-rule tests for `monetization.ts`, `receipts.ts`, `reliability.ts`, `security.ts`.
4. Billing unit tests (pricing, credit math) and e2e for portal/redeem/usage.
5. Web: no component or browser tests; Studio plugin: one build test, nothing run in Studio.
6. A test that `request.ip` is the real client IP behind Render + the Next rewrite (`TRUST_PROXY_HOPS=2`).
