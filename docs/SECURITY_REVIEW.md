# Security review: analytics platform

Covers (1) existing findings from the code review of `ops-combined` at `3b20746`
(`docs/research/SECURITY_FINDINGS.md`, full detail there), and (2) the threat model for the new
surfaces this branch adds: SDK ingestion, the runtime resolver, experiments, remote configs and
analytics queries. CLAUDE.md security rules apply unchanged.

## 1. Existing findings (no High)

| ID   | Severity | Title                                                                                                                                                             | Plan                                                                                          |
| ---- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| S-01 | Medium   | ~40 org routes lack a cross-tenant 404 e2e case                                                                                                                   | Table-driven test per controller; new analytics routes ship with theirs (done for ingest/SDK) |
| S-02 | Medium   | ~~Trust-admin console accepts a password-only session~~ **Fixed:** `assertAdminSession` requires `mfaVerifiedAt` on trust-admin routes (same wording as `/admin`) | Done                                                                                          |
| S-03 | Low      | MCP and Studio bearer principals authorized as `user`, so human-only guard never applies                                                                          | Authorize them as `agent`/`integration` actors; keep draft-only tools                         |
| S-04 | Low      | 7 single-column FKs between tenant tables                                                                                                                         | Composite FKs in a follow-up migration                                                        |
| S-05 | Low      | Org-scoped tables without RLS and no documented reason                                                                                                            | Document or enable RLS                                                                        |
| S-06 | Low      | OAuth `code`/`state` in request logs                                                                                                                              | Redact query on OAuth callback routes                                                         |
| S-07 | Low      | Discovery uses `connection.read` and no route limit                                                                                                               | Own action + per-user limit                                                                   |
| S-08 | Low      | Per-route limit gaps; AI limits per session not per user                                                                                                          | Key AI limits by user id                                                                      |
| S-09 | Low      | Installer scripts take origin from `Host`/`X-Forwarded-Host`                                                                                                      | Use configured `APP_URL`                                                                      |
| S-10 | Low      | Inbox shows invitations for unverified emails                                                                                                                     | Require verified email                                                                        |
| S-11 | Low      | Three route schemas not `.strict()`                                                                                                                               | Make strict                                                                                   |
| S-12 | Info     | IP limits rely on `TRUST_PROXY_HOPS=2`, untested                                                                                                                  | Add a test                                                                                    |
| S-13 | Info     | Roblox webhook decrypts secret before signature check                                                                                                             | Acceptable; note                                                                              |
| S-14 | Info     | Unused policy actions; production-write approvals not built                                                                                                       | Track                                                                                         |

These are pre-existing and are fixed in a separate hardening PR, not mixed into the analytics PR.

## 2. New surfaces and threat model

### 2.1 SDK ingestion (`POST /v1/ingest/events`)

| Threat                                                                                       | Mitigation                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Key theft from a game (keys live in server Secrets, but a leaked place file could carry one) | Keys are write-only: they can add events to one experience and nothing else. Revocable, labelled, last-used shown. SHA-256 stored; secret shown once. Max 10 active.                                                                                                           |
| Fake or inflated data with a stolen key                                                      | Bounded batches (≤ 200 events, ≤ 256 KB), per-key rate limit 120/min, event age ≤ 7 d, future ≤ 5 min, purchase value ≤ 1e6. Rejections visible on the SDK page. Revoke and rotate. Remaining risk: a valid key holder can still add plausible events; documented as accepted. |
| Client (exploiter) calls from a Roblox client                                                | Roblox clients cannot make HttpService requests; the SDK is server-only and refuses to run on the client. Browser calls with an `Origin` header are refused (403) because the CSRF exemption is scoped to `/v1/ingest/` without Origin.                                        |
| Replay                                                                                       | Idempotent on `(project_id, event_key)`; replays are counted as duplicates.                                                                                                                                                                                                    |
| Resource exhaustion                                                                          | Rate limits, size limits, Postgres-side unique index; bounded property maps (≤ 20 keys, ≤ 4 KB, DB CHECK).                                                                                                                                                                     |
| Cross-tenant write                                                                           | Key resolves to exactly one `(org, project)`; all writes inside `withTenant` with that org; RLS on every table.                                                                                                                                                                |

### 2.2 Player privacy (children's data)

- Roblox user ids are never stored: `playerKey = HMAC-SHA256(per-experience salt, userId)[:32]`.
  The salt never leaves the server. Different experiences give different keys, so players cannot
  be linked across studios.
- Properties are allow-listed by shape (lowercase keys, scalar values, size cap); the SDK docs
  say never to send names, chat or free text. Usernames and display names are not accepted fields.
- Live event feed shows 8-character key prefixes only. Aggregates are the default everywhere.
- Retention: raw events purged after `raw_retention_days` (default 90). Erasure by user id is
  possible because keys are derivable server-side (see `DATABASE_MIGRATION.md`).
- Country is coarse (ISO code from `LocalizationService` on the server), no IP stored.

### 2.3 Runtime resolver (`POST /v1/ingest/resolve`)

- Same ingest key auth; returns only configs and variant keys for that experience, never
  segment definitions, other players or values not targeted at the asking players.
- ≤ 50 user ids per call; ids are hashed and not stored by this route.
- Config values are studio-authored data delivered to game servers; the dashboard warns that
  values must not hold secrets (they are visible to the game's server code).

### 2.4 Experiments and remote configs

- Creating/editing: `experiment.manage`, `segment.manage`. Starting, stopping, deciding:
  `experiment.launch` (human-only). Publishing and rolling back configs:
  `remote_config.publish` (human-only). Agents and MCP tokens can only create DRAFT experiments.
- Every launch, stop, decision, publish and rollback writes an audit row in the same
  transaction; config versions are immutable history.
- Results never claim a winner without p < 0.05 and a passing SRM check; guardrail regressions
  are shown first.

### 2.5 Analytics queries and AI

- Queries are structured (metric id from a closed catalog, bounded filters and splits); no SQL
  from customers or models. All SQL uses tagged-template parameters.
- Every query filters by `org_id` and `project_id` from the verified membership, inside RLS.
- AI tools get the same structured queries; results are passed as data with source and
  freshness; org and experience come from context, never from model output.
- Cost bounds: max range 400 days, hour granularity max 14 days, split limits, funnel player cap.

## 3. Checks run on this branch

- Cross-tenant e2e (404) for ingest, SDK status, keys, events; others added with each route group.
- Ingest key refusal cases (missing, unknown, revoked), browser Origin 403, malformed events
  counted.
- RLS enabled and forced on 16 new tables (migration), verified by `migrate:diff-check` and
  integration tests running as `luaflow_app`.

## 4. Open items

- Production key service: `SecretKeyKms` (master keys in the `SHIPLUA_KMS_KEYS` Render secret,
  separate from the database, rotation by key id). A managed KMS remains the stronger option
  later. Ingestion does not depend on it.
- SMTP not configured in production (no anomaly emails yet).
- Legal review of privacy policy for player data processing before public launch.
