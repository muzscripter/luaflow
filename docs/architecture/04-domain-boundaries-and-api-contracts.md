# 04 — Backend domain boundaries and API contracts

## 1. Domains

| #   | Domain                 | Package                      | Owns (tables)                                                                                             | Public service API (examples)                                                                                     | Depends on                                    |
| --- | ---------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 1   | Identity               | `identity`                   | users, password_credentials, external_identities, sessions, user_tokens                                   | `signup`, `login`, `logout`, `resolveSession`, `revokeSession`, `listSessions`                                    | security, db, audit-log                       |
| 2   | Organizations          | `orgs`                       | organizations, memberships, invitations                                                                   | `createOrg`, `listMyOrgs`, `getMembership`, `changeRole`, `removeMember`, `invite`, `acceptInvitation`            | policy, audit-log, billing (limits, P6)       |
| 3   | Projects               | `projects`                   | projects, places, project_environments                                                                    | `createProject`, `listProjects`, `archiveProject`, `syncPlaces`                                                   | orgs, policy, connections                     |
| 4   | Connections            | `connections`                | connections, encrypted_secrets, connection_scopes, project_connections, capability_statuses, oauth_flows  | `startOAuth`, `completeOAuth`, `addApiKey`, `revoke`, `discoverCapabilities`, `getAccessCredential` (worker only) | security, kms port, roblox port               |
| 5   | Analytics ingestion    | `ingestion`                  | analytics_snapshots, analytics_series(+dims), analytics_data_points, products, product_price_observations | `ingestAnalytics`, `importCatalog`                                                                                | connections, roblox port                      |
| 6   | Audit engine           | `guardian`                   | audit_schedules, audit_runs, findings(+occurrences, evidence, status changes), source_snapshots           | `runAudit`, `listFindings`, `transitionFinding`, `scheduleAudits`                                                 | ingestion read models, storage port, game-dna |
| 7   | Monetization analysis  | `economy`                    | recommendations (PRICING), evidence, evaluations                                                          | `analyzeCatalog`, `proposeExperiments`, `decideRecommendation`                                                    | ingestion read models                         |
| 7b  | Intelligence           | `intelligence`               | recommendations (non-pricing)                                                                             | `computeTrends`, `detectAnomalies`, `evaluateRecommendation`                                                      | ingestion read models                         |
| 7c  | Game DNA               | `game-dna`                   | game_dna_facts, project_rules                                                                             | `recordFacts`, `currentFacts`, `reindex`                                                                          | storage port                                  |
| 8   | Agent orchestration    | `agent`                      | agent_runs, agent_steps, tool_invocations, approvals, test_runs                                           | `createRun`, `advanceRun` (worker), `cancelRun`, `decideApproval`                                                 | policy, anthropic port, companion port, jobs  |
| 9   | Authorization          | `policy`                     | none (pure)                                                                                               | `authorize(subject, action, resource, context) → Decision`                                                        | contracts                                     |
| 10  | Job execution          | `jobs`                       | job_runs                                                                                                  | `enqueue(type, payload, idempotencyKey)`, `markRunning`, `complete`, `fail`                                       | db, BullMQ                                    |
| 11  | Billing and usage      | `billing`                    | plans, subscriptions, usage_records, webhook_events (stripe)                                              | `entitlements(orgId)`, `checkLimit`, `recordUsage`, `handleStripeEvent`                                           | stripe port                                   |
| 12  | Logs and observability | `observability`, `audit-log` | audit_logs                                                                                                | `audit.record(ctx, event)`, `createLogger`                                                                        | db                                            |

Cross-domain rules:

- A domain writes only its own tables. Others read through its service or a read-only query module it exports (e.g. `ingestion` exports `ProductCatalogReader`).
- Cross-domain workflows (OAuth callback → discover capabilities → enqueue first import) are orchestrated in the app layer or a job, not by domains calling each other in circles.
- External systems are ports: `RobloxOpenCloudPort`, `RobloxOAuthPort`, `KmsPort`, `ObjectStoragePort`, `LlmPort`, `CompanionPort`, `PaymentsPort`, `MailerPort`.

## 2. Authorization model

Roles (per organization): `OWNER > ADMIN > DEVELOPER > ANALYST > VIEWER`.

Game teams: an owner or admin can limit any other member to chosen games (`game_access_limits` plus `project_members`). A limited member gets 404 for every other game, and studio-wide lists, agents and MCP tools leave those games out. Owners and admins always see every game.

| Action                                               | OWNER | ADMIN | DEVELOPER | ANALYST | VIEWER |
| ---------------------------------------------------- | :---: | :---: | :-------: | :-----: | :----: |
| org.read, project.read, finding.read, analytics.read |   ✓   |   ✓   |     ✓     |    ✓    |   ✓    |
| org.update (name, slug)                              |   ✓   |   ✓   |           |         |        |
| org.delete, org.transfer_ownership                   |   ✓   |       |           |         |        |
| member.invite, member.remove, member.change_role     |   ✓   |  ✓¹   |           |         |        |
| member.games (limit a member to chosen games)        |   ✓   |   ✓   |           |         |        |
| project.create, project.archive                      |   ✓   |   ✓   |           |         |        |
| connection.create, connection.revoke                 |   ✓   |   ✓   |           |         |        |
| connection.read (metadata only, never secrets)       |   ✓   |   ✓   |     ✓     |         |        |
| audit.run, audit.schedule                            |   ✓   |   ✓   |     ✓     |         |        |
| finding.transition                                   |   ✓   |   ✓   |     ✓     |         |        |
| recommendation.decide                                |   ✓   |   ✓   |           |    ✓    |        |
| agent.read (agents, runs, steps)                     |   ✓   |   ✓   |     ✓     |    ✓    |   ✓    |
| agent.manage (create, schedule, enable, delete)      |   ✓   |   ✓   |           |         |        |
| agent.team.spawn (coordinator adds a starter Agent³) |   ✓   |   ✓   |           |         |        |
| agent.board.write (post on a game's shared board)    |   ✓   |   ✓   |     ✓     |         |        |
| agent.run.create (run now, ask the studio)           |   ✓   |   ✓   |     ✓     |         |        |
| agent.approval.decide (dev environment)              |   ✓   |   ✓   |    ✓²     |         |        |
| agent.approval.decide (production)                   |   ✓   |   ✓   |           |         |        |
| billing.manage                                       |   ✓   |       |           |         |        |
| audit_log.read                                       |   ✓   |   ✓   |           |         |        |

¹ Admins cannot grant or remove OWNER and cannot change their own role. An org always keeps at least one OWNER.
² Never the member who requested the run, for production-class capabilities. Approvals are human-only; an `AGENT` actor can never decide.
³ `write` risk: only inside the plan's Agent slots, read tools only, at most a daily schedule and a per-Agent daily credit cap, acting for a manager. Members still pause or remove it (`agent.manage`).

Every action also has a risk class in `@luaflow/policy` (`riskOf`, `packages/policy/src/risk.ts`):

- `read`: looks only. Agents run these on their own.
- `write`: changes shipLua's own records (tasks, notes, plans, drafts). Agents do this only through their fixed tools; anything that becomes real work is a proposal a person accepts.
- `approval`: touches a live game, money, player data, publishing, people or access (for example `experiment.launch`, `remote_config.publish`, `billing.manage`, `campaign.manage`, `connection.create`, `studio.connect`, every `member.*` change and `agent.approval.decide.*`). `authorize()` denies these to every `agent` and `system` actor with `actor_not_human`.

Deciding on a proposal (accept or dismiss a task draft) checks `agent.approval.decide.development` plus what accepting does (`task.write`, and `release.manage` / `liveops.manage` for plans). A member's "always allow" setting never auto-accepts a proposal whose effects include an `approval` action. The Approvals inbox (`GET /orgs/:orgId/approvals`, `/approvals/:draftId/trail`) shows the same lists.

The policy engine is a pure function over a typed `Action` union. Unknown actions are denied. Decisions carry a machine-readable reason (`role_insufficient`, `not_member`, `self_approval`, `last_owner`, `plan_limit`, ...) that is logged on denial.

## 3. HTTP API conventions

- Base path `/v1`. JSON only. Versioned: breaking changes go to `/v2`.
- Auth: `lf_session` cookie (`HttpOnly; Secure; SameSite=Lax; Path=/`).
- CSRF: every unsafe method must carry an `Origin` header on the allow-list and `content-type: application/json` (cross-origin JSON forces a CORS preflight that the allow-list rejects). Authenticated unsafe requests additionally need `x-csrf-token` matching the session's token (synchronizer token, returned by login and `/auth/me`).
- Tenant routes: `/v1/orgs/:orgId/...`. IDs are UUIDs and validated as such.
- Errors: `{ "error": { "code": "string", "message": "string", "requestId": "string", "details"?: [...] } }`.
  Codes: `validation_failed` (400), `unauthenticated` (401), `csrf_failed` (403), `forbidden` (403), `mfa_required` (403, owner or admin without two-step where `MFA_REQUIRE_PRIVILEGED` is on), `not_found` (404), `conflict` (409), `rate_limited` (429), `plan_limit_reached` (402), `provider_unavailable` (503), `internal` (500).
- Pagination: cursor-based, `?cursor=&limit=` (limit ≤ 100), response `{ items, nextCursor }`.
- Idempotency: `Idempotency-Key` header accepted on POSTs that enqueue work.
- Contracts are zod schemas in `packages/contracts`; the API validates input with them and the web app imports the same types.

## 4. Endpoints

### Phase 1 (implemented in this phase)

| Method | Path                                        | Auth                          | Body / query                       | Response                                                                          |
| ------ | ------------------------------------------- | ----------------------------- | ---------------------------------- | --------------------------------------------------------------------------------- |
| GET    | `/v1/health/live`                           | none                          |                                    | `{ status: "ok" }`                                                                |
| GET    | `/v1/health/ready`                          | none                          |                                    | `{ status, checks: { db } }`                                                      |
| POST   | `/v1/auth/signup`                           | none (Origin check)           | `{ email, password, displayName }` | `201 { user }` + session cookie                                                   |
| POST   | `/v1/auth/login`                            | none (Origin check)           | `{ email, password }`              | `200 { user, csrfToken }` + session cookie                                        |
| POST   | `/v1/auth/logout`                           | session                       |                                    | `204`                                                                             |
| GET    | `/v1/auth/me`                               | session                       |                                    | `{ user, csrfToken }`                                                             |
| GET    | `/v1/auth/sessions`                         | session                       |                                    | `{ items: SessionSummary[] }`                                                     |
| DELETE | `/v1/auth/sessions/:sessionId`              | session                       |                                    | `204`                                                                             |
| POST   | `/v1/orgs`                                  | session                       | `{ name, slug }`                   | `201 { org, membership }` (caller becomes OWNER)                                  |
| GET    | `/v1/orgs`                                  | session                       |                                    | `{ items: OrgWithRole[] }`                                                        |
| GET    | `/v1/orgs/:orgId`                           | member                        |                                    | `{ org, role }`                                                                   |
| PATCH  | `/v1/orgs/:orgId`                           | org.update                    | `{ name?, slug? }`                 | `{ org }`                                                                         |
| GET    | `/v1/orgs/:orgId/members`                   | member                        |                                    | `{ items: Member[] }`                                                             |
| PATCH  | `/v1/orgs/:orgId/members/:membershipId`     | member.change_role            | `{ role }`                         | `{ member }`                                                                      |
| DELETE | `/v1/orgs/:orgId/members/:membershipId`     | member.remove (or self-leave) |                                    | `204`                                                                             |
| POST   | `/v1/orgs/:orgId/invitations`               | member.invite                 | `{ email, role }`                  | `201 { invitation }` (token delivered by mailer, never in response in production) |
| GET    | `/v1/orgs/:orgId/invitations`               | member.invite                 |                                    | `{ items }`                                                                       |
| DELETE | `/v1/orgs/:orgId/invitations/:invitationId` | member.invite                 |                                    | `204`                                                                             |
| POST   | `/v1/invitations/accept`                    | session                       | `{ token }`                        | `{ org, membership }` (email must match the invited email)                        |
| GET    | `/v1/orgs/:orgId/audit-log`                 | audit_log.read                | `?cursor&limit&action`             | `{ items, nextCursor }`                                                           |

### Later phases (contract sketch)

| Phase | Method   | Path                                                                 | Notes                                                                                                                                                               |
| ----- | -------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2     | POST/GET | `/v1/orgs/:orgId/projects`                                           | create from a universe id the connection can reach                                                                                                                  |
| 2     | POST     | `/v1/orgs/:orgId/connections/roblox/oauth/start`                     | returns `{ authorizeUrl }`; creates `oauth_flows` row                                                                                                               |
| 2     | GET      | `/v1/connections/roblox/oauth/callback`                              | validates state (hash match, unexpired, unconsumed, same session), exchanges code with PKCE verifier, validates ID token (iss, aud, exp, nonce, signature via JWKS) |
| 2     | POST     | `/v1/orgs/:orgId/connections/roblox/api-keys`                        | `{ label, apiKey }`; key is encrypted immediately, introspected, never echoed                                                                                       |
| 2     | DELETE   | `/v1/orgs/:orgId/connections/:connectionId`                          | revokes at Roblox (OAuth) and crypto-shreds secrets                                                                                                                 |
| 2     | GET      | `/v1/orgs/:orgId/projects/:projectId/capabilities`                   | discovered capability states                                                                                                                                        |
| 3     | POST     | `/v1/orgs/:orgId/projects/:projectId/imports`                        | enqueue catalog/analytics import                                                                                                                                    |
| 3     | GET      | `/v1/orgs/:orgId/projects/:projectId/analytics/series`               | `?metric&granularity&from&to&breakdown`                                                                                                                             |
| 4     | POST     | `/v1/orgs/:orgId/projects/:projectId/source-snapshots`               | presigned upload flow                                                                                                                                               |
| 4     | POST     | `/v1/orgs/:orgId/projects/:projectId/audit-runs`                     | manual audit                                                                                                                                                        |
| 4     | PUT      | `/v1/orgs/:orgId/projects/:projectId/audit-schedule`                 | `{ intervalMinutes, enabled }` bounded by plan                                                                                                                      |
| 4     | GET      | `/v1/orgs/:orgId/projects/:projectId/findings`                       | filters: status, severity, rule                                                                                                                                     |
| 4     | POST     | `/v1/orgs/:orgId/findings/:findingId/transitions`                    | `{ toStatus, note }`                                                                                                                                                |
| 5     | GET      | `/v1/orgs/:orgId/projects/:projectId/health`                         | health report read model                                                                                                                                            |
| 5     | GET/POST | `/v1/orgs/:orgId/projects/:projectId/recommendations[/:id/decision]` |                                                                                                                                                                     |
| 6     | POST     | `/v1/orgs/:orgId/billing/checkout`                                   | Stripe Checkout session                                                                                                                                             |
| 6     | POST     | `/v1/webhooks/stripe`                                                | raw body, signature verified                                                                                                                                        |
| 3+    | POST     | `/v1/webhooks/roblox/:endpointId`                                    | `roblox-signature` verified, replay protected                                                                                                                       |
| 7     | POST     | `/v1/orgs/:orgId/projects/:projectId/agent-runs`                     | `{ goal, environmentId, budgets }`                                                                                                                                  |
| 7     | POST     | `/v1/orgs/:orgId/agent-runs/:runId/cancel`                           |                                                                                                                                                                     |
| 7     | POST     | `/v1/orgs/:orgId/approvals/:approvalId/decision`                     | `{ decision, note }`, human session only                                                                                                                            |

## 5. Job contracts

Every job payload extends:

```ts
const JobEnvelope = z.object({
  jobRunId: z.uuid(),
  orgId: z.uuid(),
  projectId: z.uuid().optional(),
  requestedBy: z.discriminatedUnion('type', [
    z.object({ type: z.literal('user'), userId: z.uuid() }),
    z.object({ type: z.literal('system'), reason: z.string() }),
  ]),
  traceparent: z.string().optional(),
});
```

| Queue       | Job type                | Payload extras                                               | Idempotency key                                  |
| ----------- | ----------------------- | ------------------------------------------------------------ | ------------------------------------------------ |
| ingestion   | `ingestion.catalog`     | `connectionId`                                               | `catalog:{projectId}:{yyyy-mm-ddThh}`            |
| ingestion   | `ingestion.analytics`   | `connectionId, metrics[], rangeStart, rangeEnd, granularity` | `analytics:{projectId}:{metric-set}:{range}`     |
| audits      | `audit.run`             | `trigger, sourceSnapshotId?`                                 | `audit:{projectId}:{scheduleTick or request id}` |
| schedules   | `schedule.tick`         | none                                                         | `tick:{minute}`                                  |
| connections | `connection.refresh`    | `connectionId`                                               | `refresh:{connectionId}:{expiresAt}`             |
| connections | `connection.discover`   | `connectionId, projectId`                                    | `discover:{connectionId}:{projectId}:{hour}`     |
| agent-steps | `agent.step`            | `agentRunId, expectedStateVersion`                           | `step:{agentRunId}:{sequence}`                   |
| maintenance | `maintenance.retention` | none                                                         | `retention:{date}`                               |

## 6. Agent run state machine

| From                 | Event                                      | To                   | Guard                                                                  |
| -------------------- | ------------------------------------------ | -------------------- | ---------------------------------------------------------------------- |
| queued               | worker picks up                            | planning             | budgets set, environment resolved, project lock acquired               |
| planning             | plan produced (structured output)          | waiting_for_approval | plan schema-valid                                                      |
| planning             | model refusal / invalid plan after retries | failed               |                                                                        |
| waiting_for_approval | human approves plan                        | running              | approver is human member with role ≥ required, not self for production |
| waiting_for_approval | rejected / expired                         | cancelled            |                                                                        |
| running              | tool call needs device                     | waiting_for_device   | companion offline                                                      |
| waiting_for_device   | device connects and acks                   | running              | device bound to org + user                                             |
| running              | tool call requires approval                | waiting_for_approval | policy returned REQUIRE_APPROVAL                                       |
| running              | changes ready                              | testing              |                                                                        |
| testing              | tests pass                                 | completed            | diff + evidence stored                                                 |
| testing / running    | transient error, retry budget left         | retrying → running   | backoff elapsed                                                        |
| any non-terminal     | cancel requested                           | cancelled            | checked between steps                                                  |
| any non-terminal     | budget exhausted / timeout                 | failed               | `failure_code = budget_exhausted`                                      |

Transitions are applied with optimistic concurrency (`UPDATE ... WHERE id = $1 AND state_version = $2`). A transition table in code is the only way to change state; tests cover every edge and assert illegal ones throw.

Every `ToolInvocation` records requesting user, org, project, environment, capability and resource reference, plus the policy decision and reason, before any execution.

## 7. Ports (selected signatures)

```ts
interface RobloxOpenCloudPort {
  getUniverse(cred: AccessCredential, universeId: bigint): Promise<RobloxUniverse>;
  listDeveloperProducts(
    cred: AccessCredential,
    universeId: bigint,
    pageToken?: string,
  ): Promise<Page<RobloxDeveloperProduct>>;
  listGamePasses(
    cred: AccessCredential,
    universeId: bigint,
    pageToken?: string,
  ): Promise<Page<RobloxGamePass>>;
  queryMetrics(
    cred: AccessCredential,
    universeId: bigint,
    q: MetricQuery,
  ): Promise<MetricQueryResult | PendingOperation>;
  pollMetricsOperation(
    cred: AccessCredential,
    universeId: bigint,
    operationId: string,
  ): Promise<MetricQueryResult | PendingOperation>;
}

interface KmsPort {
  generateDataKey(keyId: string): Promise<{ plaintext: Buffer; encrypted: Buffer }>;
  decryptDataKey(keyId: string, encrypted: Buffer): Promise<Buffer>;
}

interface LlmPort {
  createMessage(req: LlmRequest, budget: TokenBudget): Promise<LlmResponse>; // wraps @anthropic-ai/sdk
}
```

`AccessCredential` is an opaque, short-lived object created by `connections` inside the worker; it never crosses into API responses or logs (its `toJSON` and `inspect` return `"[redacted]"`).
