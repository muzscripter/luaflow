# shipLua security findings

Code review of `origin/ops-combined` at `3b20746`, 2026-10-27. Line numbers refer to that commit.
Two later local commits (`b456f0b`, `798a0e8`) and uncommitted work in progress (an `/v1/ingest`
analytics module and an `INGEST_ROUTE` CSRF exemption in `app.factory.ts`) appeared while this
review ran; they are not covered.

Only things seen in the code are reported. Where a category was checked and nothing was found,
it says "none found". Severities: High (exploitable now, cross-tenant or account takeover),
Medium (weakens a stated security rule or protects a high-value surface less than its peers),
Low (defense in depth, hardening), Info (worth knowing, no change strictly needed).

No High findings.

## Summary

| ID   | Severity | Area                     | Title                                                                                                                 |
| ---- | -------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| S-01 | Medium   | Tenant isolation / tests | About 40 org routes have no cross-tenant 404 e2e case (CLAUDE.md rule 1)                                              |
| S-02 | Medium   | Admin                    | Trust-admin console does not require an MFA session; the admin console does                                           |
| S-03 | Low      | Authorization            | MCP and Studio-plugin principals are authorized as `user` actors, so the human-only guard never applies to them       |
| S-04 | Low      | Tenant isolation         | Seven single-column FKs between tenant tables (rule 1 asks for composite FKs)                                         |
| S-05 | Low      | Tenant isolation         | Org-scoped tables without RLS and without a documented reason                                                         |
| S-06 | Low      | Secrets / logging        | OAuth `code` and `state` query parameters are written to request logs                                                 |
| S-07 | Low      | Authorization            | Discovery (outbound Roblox calls with stored credentials) is authorized with `connection.read` and has no route limit |
| S-08 | Low      | Rate limiting            | Per-route limit gaps; AI limits are per session, not per user                                                         |
| S-09 | Low      | Web                      | Plugin installers and plugin file take their origin from `Host` / `X-Forwarded-Host`                                  |
| S-10 | Low      | Information disclosure   | Inbox shows pending invitations for an unverified email address                                                       |
| S-11 | Low      | Input validation         | Three schemas used by routes are not `.strict()`, one of them for a POST body                                         |
| S-12 | Info     | Rate limiting / deploy   | All IP-keyed limits depend on `TRUST_PROXY_HOPS=2` matching Render + the Next rewrite; nothing tests it               |
| S-13 | Info     | Webhooks                 | Roblox webhook route decrypts the webhook secret before checking the signature                                        |
| S-14 | Info     | Policy                   | Unused policy actions; production-write approvals not implemented                                                     |

---

## S-01 Medium: missing cross-tenant e2e tests for org routes

**Where:** `apps/api/test/*.e2e.test.ts`; rule in `CLAUDE.md` ("Add a cross-tenant e2e case for
every new org route").

**What:** For every `/v1/orgs/:orgId/...` route I searched the e2e files for a request to that
path with a `404` assertion within the surrounding ~400 characters (heuristic, then spot-checked).
These routes have no such case. Routes marked "none" are not called by any e2e test at all.

| Route                                                                                                                         | Tested at all?   |
| ----------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `DELETE /orgs/:orgId/projects/:projectId/feedback/:feedbackId`                                                                | none             |
| `PUT /orgs/:orgId/projects/:projectId/assistant/runs/:runId/rating`                                                           | none             |
| `GET /orgs/:orgId/billing/usage`                                                                                              | none             |
| `POST /orgs/:orgId/billing/portal`                                                                                            | none             |
| `POST /orgs/:orgId/billing/redeem`                                                                                            | none             |
| `GET /orgs/:orgId/projects/:projectId/capabilities`                                                                           | none             |
| `GET /orgs/:orgId/projects/:projectId/guardian-trend`                                                                         | none             |
| `POST /orgs/:orgId/studio/pairings/:userCode/deny`                                                                            | none             |
| `POST /orgs/:orgId/tasks/:taskId/dependencies`                                                                                | none             |
| `DELETE /orgs/:orgId/tasks/:taskId/dependencies/:blockedById`                                                                 | none             |
| `POST /orgs/:orgId/agents/:agentId/runs`                                                                                      | yes, no 404 case |
| `GET /orgs/:orgId/assistant/runs`                                                                                             | yes, no 404 case |
| `GET`/`PUT /orgs/:orgId/projects/:projectId/profile`                                                                          | yes, no 404 case |
| `GET`/`POST /orgs/:orgId/projects/:projectId/assistant/runs`, `GET .../runs/:runId`                                           | yes, no 404 case |
| `GET /orgs/:orgId/billing/ledger`, `PUT .../spend-limit`, `POST .../checkout`                                                 | yes, no 404 case |
| `POST /orgs/:orgId/connections/roblox/oauth/start`, `POST .../connections/api-keys`                                           | yes, no 404 case |
| `GET /orgs/:orgId/insights/suggestions`, `/insights/signals`, `/insights/ad-readiness`                                        | yes, no 404 case |
| `GET /orgs/:orgId/scheduled`                                                                                                  | yes, no 404 case |
| `POST /orgs/:orgId/task-drafts/:draftId/dismiss`                                                                              | yes, no 404 case |
| `DELETE /orgs/:orgId/members/:membershipId`                                                                                   | yes, no 404 case |
| `POST /orgs/:orgId/experience-candidates/:candidateId/dismiss`                                                                | yes, no 404 case |
| `GET /orgs/:orgId/projects/:projectId/audit-runs/:auditRunId/ai-review`, `GET /orgs/:orgId/ai-review`                         | yes, no 404 case |
| `GET /orgs/:orgId/studio/pairings/:userCode`, `POST .../studio/pairings/approve`, `GET`/`DELETE .../studio/tokens[/:tokenId]` | yes, no 404 case |
| `GET /orgs/:orgId/command-center`, `GET /tasks/by-number/:number`, `POST /tasks/:taskId/comments`                             | yes, no 404 case |
| `POST /orgs/:orgId/projects/:projectId/findings/:findingId/task`                                                              | yes, no 404 case |
| `POST /orgs/:orgId/liveops/events/:eventId/shift`                                                                             | yes, no 404 case |

I did not find a route that actually leaks across tenants: every one of these resolves
`getMembershipContext` (404 for non-members) and the services filter by `ctx.org.id` inside
`withTenant` (RLS). The gap is in the evidence, which is what the rule exists for.

**Fix:** add a table-driven cross-tenant test per controller like the one in
`apps/api/test/audits.e2e.test.ts:115` ("isolates tenants and enforces roles on every audit
route": user B calls each route with org B + A's ids and with org A, expects 404). A lint or test
that enumerates registered routes and fails when one is missing from the table would keep it true.

## S-02 Medium: trust-admin console does not require MFA

**Where:** `packages/trust/src/trust.service.ts:67-80` (`isAdmin` / `assertAdmin`: allowlist +
ACTIVE + verified email), used by every route in
`apps/api/src/modules/trust/trust-admin.controller.ts`. Compare
`packages/billing/src/admin.service.ts:63-66`, which also requires `session.mfaVerifiedAt` for
`/v1/admin/*`.

**What:** the same `PLATFORM_ADMIN_EMAILS` people use both consoles, but `/v1/trust-admin/*`
accepts a password-only session. Trust-admin can publish announcements that are shown to every
signed-in user's inbox and on the public status page, and can reply to users' reports, so a
stolen admin password is enough to post content to all users under the shipLua team's name.

**Fix:** have `TrustAdminController` (or `TrustService.assertAdmin`) take the session id and
require `mfaVerifiedAt`, or reuse `PlatformAdminService.authorize`. Add an e2e case for a
password-only admin session getting 403.

## S-03 Low: MCP and plugin principals are authorized as human users

**Where:** `packages/orgs/src/orgs.service.ts:104-109` and
`packages/agents/src/authorizer.ts:17` always build `actor: { type: 'user', ... }`.
`packages/mcp/src/agent-tokens.service.ts:186-196` and
`packages/studio/src/studio-link.service.ts:210-235` turn a bearer token into a plain
`MembershipContext`, which the services then pass to `assertAllowed`.

**What:** `authorize()` refuses human-only actions (`member.*`, `connection.create/revoke`,
`billing.manage`, `analytics.webhook.manage`, approvals) for non-user actors
(`packages/policy/src/authorize.ts`, `HUMAN_ONLY_ACTIONS`). The agent loop applies that correctly
with `type: 'agent'` (`packages/agents/src/agents.service.ts:555-587`), but calls made by an
external AI tool through `/v1/mcp` reach services as the token owner's `user` actor. Today no MCP
tool calls a human-only action, so nothing is exploitable; protection rests on the tool list
rather than on the policy (security rule 2).

**Fix:** carry the actor in the context (`MembershipContext & { actor }`), set
`{ type: 'agent', ... }` for MCP principals, and pass it through `assertAllowed`. Add a unit test
that an MCP principal is denied `connection.create` even with an OWNER role.

## S-04 Low: single-column foreign keys between tenant tables

**Where:** `packages/db/prisma/schema.prisma`:
`TaskDraft.token` and `TaskDraft.agentRun` (`:1303-1304`), `WorkSession.token` (`:1348`),
`AgentRun.agent` and `AgentRun.conversation` (`:1467`, `:1471`),
`ConversationMessage.conversation` (`:1607`), `ConversationCheckpoint.conversation` (`:1626`).
SQL in `migrations/20261026220000_agent_mcp/migration.sql:67`,
`20261026233000_agents/migration.sql:107,119`, `20261027020000_liveops_conversations/migration.sql:110,137`,
`20261027060000_ai_workspace_analytics/migration.sql:156`, `20261027100000_work_sessions/migration.sql:49`.

**What:** rule 1 asks child tables to reference parents with `(org_id, parent_id)`. These
reference `id` alone, so the database does not stop a row in org A pointing at a parent in org B.
All seven child tables have RLS, and the services look the parent up with `orgId` first, so this
is defense in depth. The `SetNull` relations cannot be composite in Prisma without nulling
`org_id`; the two `Cascade` relations on conversations can.

**Fix:** make `ConversationMessage` and `ConversationCheckpoint` composite
(`fields: [orgId, conversationId], references: [orgId, id]`); for the `SetNull` ones add a
hand-written trigger or `CHECK` via a composite FK with `ON DELETE SET NULL (token_id)`
(Postgres 15+ column list) below the generated SQL.

## S-05 Low: org-scoped tables without RLS and without a documented reason

**Where:** RLS is enabled table by table in the migrations. Tables with `org_id` and no policy:
`memberships`, `invitations`, `invite_links`, `org_icons`, `audit_logs`, `billing_accounts`,
`stripe_events`, `beta_redemptions`, `oauth_flows`, `studio_pairings`, `studio_tokens`,
`agent_tokens`. Exemptions are documented in SQL only for `oauth_flows`
(`20261026100000_roblox_connections/migration.sql:162`) and `agent_tokens`/`studio_tokens`
(`20261026220000_agent_mcp/migration.sql:85`).

**What:** for these tables tenant isolation is application-only. Several are naturally read
before a tenant is known (membership lookup, token hash, invitation token), but `org_icons`,
`billing_accounts` and `beta_redemptions` are read and written with a known org.

**Fix:** add RLS to `org_icons`, `billing_accounts` and `beta_redemptions` (with a
`platform_admin_read` policy where the admin console needs cross-org reads, as done for the credit
tables), and add a one-line SQL comment for each remaining exemption.

## S-06 Low: OAuth codes and state in request logs

**Where:** `apps/api/src/app.factory.ts:38-47` passes the pino logger to Fastify
(`loggerInstance`) without `disableRequestLogging` or a custom `req` serializer, so Fastify's
default "incoming request" line logs `req.url`. Callback routes receive the authorization code and
state in the query: `GET /v1/connections/roblox/oauth/callback`
(`apps/api/src/modules/connections/connections.controller.ts:79`) and
`GET /v1/auth/oauth/:provider/callback` (`apps/api/src/modules/auth/oauth.controller.ts:113`).
`packages/observability/src/logger.ts` redacts headers and body keys, not URLs.

**What:** codes are single use, short-lived and PKCE-bound, so the practical risk is small, but it
conflicts with "never log secrets" and puts them in whatever log sink Render forwards to.

**Fix:** add a `req` serializer that drops the query string (or redacts `code`, `state`,
`token`) for all routes.

## S-07 Low: discovery authorized with a read action

**Where:** `packages/connections/src/connections.service.ts:539-543` (`requestDiscovery` checks
`connection.read`); route `POST /v1/orgs/:orgId/connections/:connectionId/discover`
(`apps/api/src/modules/connections/connections.controller.ts:113`) has no route-level rate limit.

**What:** a DEVELOPER (who has `connection.read`) can queue unlimited discovery jobs, each of which
unseals the owner's Roblox credential and calls Roblox (and can rotate the single-use OAuth
refresh token). Only the global 300/min per-IP limit applies.

**Fix:** add a route limit (for example 6/min per identity) and dedupe while a discovery job for
the connection is queued; consider a dedicated `connection.verify` action.

## S-08 Low: rate-limiting gaps

**Where and what:**

- `apps/api/src/common/rate-limits.ts:12-24` (`perIdentityKey`): the key is a hash of the raw
  cookie or bearer value, taken before the guard validates it. A user with several sessions gets
  the AI limit (`aiRateLimit`, 20/min) once per session, and on bearer routes (`/v1/studio/*`)
  random invalid tokens each get a fresh bucket (they are still rejected). Credits bound the cost.
- No route-level limit (global 300/min per IP only) on: `POST /v1/invite-links/preview` (public,
  `apps/api/src/modules/orgs/orgs.controller.ts:250`), `POST /v1/invitations/accept` (`:156`),
  `POST /v1/invite-links/accept` (`:258`), `GET /v1/orgs/:orgId/studio/pairings/:userCode`
  (`apps/api/src/modules/studio/studio.controller.ts:243`; user codes are 8 characters from a
  20-letter alphabet, about 34.6 bits, 10-minute TTL), `POST /v1/connections/.../discover` (S-07),
  `POST /v1/admin/beta-codes/:id/disable` (`apps/api/src/modules/admin/admin.controller.ts:166`,
  the only admin write without `adminRateLimit`). Tokens are high-entropy, so this is hardening.

**Fix:** key AI limits on the user id after authentication (a Nest guard or a `preHandler` that
runs after the session lookup), and add `authRateLimit`-style limits to the public token routes.

## S-09 Low: installer and plugin origin taken from request headers

**Where:** `apps/web/lib/studio-install.ts:17-22` (`publicOrigin` reads `x-forwarded-host` /
`host`), used by `apps/web/app/studio/install.sh/route.ts`, `install.ps1/route.ts` and
`ShipLua.rbxmx/route.ts` (site base always; API base when `NEXT_PUBLIC_API_ORIGIN` is unset).

**What:** the value is constrained to a plain origin (`SAFE_ORIGIN`), so there is no script
injection, and responses are `no-store`. But the URL written into a shell/PowerShell one-liner and
into the plugin comes from a client-controlled header. If any cache or proxy in front ever stores
these responses, or `NEXT_PUBLIC_API_ORIGIN` is left unset, a forged header would point installers
or the plugin's API base at another host.

**Fix:** build these from `APP_URL` / `NEXT_PUBLIC_API_ORIGIN` only, and fall back to headers only
in development.

## S-10 Low: inbox lists invitations for an unverified email

**Where:** `packages/trust/src/inbox.service.ts:129-138` (query by `user.email`) and `:260-275`.

**What:** an account created with someone else's address, never verified, sees that person's
pending invitations: studio name and role. Accepting still needs the emailed token, and
`acceptInvitation` checks the email (`packages/orgs/src/orgs.service.ts:704`).

**Fix:** only include invitations when `user.emailVerifiedAt` is set.

## S-11 Low: schemas without `.strict()`

**Where:**

- `packages/contracts/src/auth.ts:139` `OAuthStartQuerySchema`, used for the query of
  `GET /v1/auth/oauth/:provider/start` and for the **JSON body** of
  `POST /v1/auth/oauth/:provider/link` (`apps/api/src/modules/auth/oauth.controller.ts:100`).
- `packages/contracts/src/auth.ts:141` `SignInCallbackQuerySchema` and
  `packages/contracts/src/connections.ts:75` `OAuthCallbackQuerySchema` (provider callbacks; a
  provider may add parameters such as `iss`, so leaving these non-strict is defensible).

Every other `ZodValidationPipe` schema in `apps/api/src` is `.strict()` (checked by script), and
the MCP tool input schemas are strict too.

**Fix:** add a strict `OAuthLinkRequestSchema` for the POST body; leave a comment on the two
callback schemas explaining why they are not strict.

## S-12 Info: proxy-hop trust is untested

**Where:** `render.yaml:50-51` (`TRUST_PROXY_HOPS=2`), `apps/api/src/app.factory.ts:41`
(`trustProxy: hop < trustProxyHops`), `apps/web/proxy.ts:22-29` (Next rewrite to the private API).

**What:** the login limit, sign-up/reset limits, script-check limit and global limit key on
`request.ip`. That is only the client's address if exactly two proxies (Render's edge and the Next
server) append to `X-Forwarded-For`. If the real chain differs, either everyone shares one bucket
or clients can choose their own IP. Nothing in the repo verifies the chain.

**Fix:** after deploy, log `request.ip` and the raw header for one request and confirm; add a
note to `docs/deploy/render.md`.

## S-13 Info: webhook secret decrypted before the signature check

**Where:** `packages/health/src/webhooks.service.ts:163-190`.

**What:** any anonymous request to `/v1/webhooks/roblox/:orgId/:webhookId` with a known webhook id
causes a KMS decrypt before verification. With a managed KMS that is a per-request cost an outsider
can trigger (120/min per IP route limit). The verification itself is correct: HMAC-SHA256 over
`t.rawBody`, 300 s tolerance, timing-safe compare (`packages/security/src/roblox-webhook.ts`),
dedupe by `NotificationId`.

**Fix:** reject requests without a well-formed, fresh `roblox-signature` header before decrypting.

## S-14 Info: unused policy actions, approvals not built

`packages/policy/src/actions.ts` defines `agent.approval.decide.development`,
`agent.approval.decide.production`, `recommendation.decide`, `audit.schedule`, `org.delete` and
`org.transfer_ownership`, but no service uses them. The only approval path is task-draft
accept/dismiss (`task.write`). This is consistent with "no production writes", but the
self-approval rule in `authorize()` is untested in practice until an approval route exists.

---

## Checked, none found

- **Routes missing `authorize()`**: none found among org routes. Every `/v1/orgs/:orgId/*`
  handler calls `getMembershipContext` and a service that calls `assertAllowed`
  (including `GET /insights/access` via `packages/health/src/access.ts`). Non-org routes are
  self-scoped (`/auth/*`, `/inbox`, `/reports`, `/known-issues/:id/affected`) or gated separately
  (admin, trust-admin, bearer tokens). Conversation routes use `agent.read` but filter by the
  member's own conversations (`ownConversation`).
- **Tenant query gaps**: none found. Queries by bare `id` after an org-scoped `findFirst` all run
  inside `withTenant` (RLS).
- **Raw SQL injection**: none found (`$queryRawUnsafe` / `$executeRawUnsafe` only in a test).
- **CSP / headers in `app.factory.ts`**: none found. API: `default-src 'none'`,
  `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'none'`, CORP same-site,
  `no-referrer`, HSTS with preload in production, `cache-control: no-store` on every response,
  CORS allow-list with credentials, request ids not taken from clients, JSON-only bodies with
  octet-stream and image types allowed only on their routes. Web (`apps/web/proxy.ts`): nonce +
  `strict-dynamic` scripts, `object-src 'none'`, `frame-ancestors 'none'`; `style-src` allows
  `'unsafe-inline'` (documented, for computed styles).
- **CSRF**: none found. Session guard checks `x-csrf-token`; unsafe methods need an allow-listed
  Origin/Referer except bearer-only Studio/MCP routes and signed webhooks.
- **Webhook verification**: none found beyond S-13. Stripe: `t`/`v1` HMAC over raw body, 300 s
  tolerance, timing-safe, livemode check, idempotent by event id
  (`packages/billing/src/stripe.ts:249-286`, `billing.service.ts:411-425`).
- **Secrets handling**: none found beyond S-06. `LocalDevKms` refused in production
  (`packages/config/src/config.ts:237`, `packages/security/src/envelope.ts:71`); secrets sealed with
  org-bound AAD; token secrets stored as hashes; logger redacts auth headers and sensitive keys;
  no `console.*` in production code; `.env` is git-ignored.
- **Admin console**: none found beyond S-02 and the one missing route limit in S-08. Allowlist +
  verified email + MFA session, 404 for everyone else, audited writes, per-identity limits,
  read-only cross-tenant transaction (`withPlatformAdmin`).
- **Social sign-in account linking**: none found. Links by email only when both the provider and
  the existing account have verified it; MFA is still enforced after social sign-in.
- **XSS sinks in web**: one `dangerouslySetInnerHTML` (`apps/web/components/app/two-step.tsx:169`),
  rendering the QR SVG generated locally by `uqr` from the server-issued TOTP URI; not user input.
