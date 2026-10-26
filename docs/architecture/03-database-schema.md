# 03 — Database schema design

The full target schema is [`schema.target.prisma`](./schema.target.prisma). The live schema
(`packages/db/prisma/schema.prisma`) holds only implemented models; each phase moves models
across with a reviewed migration. CI validates both files.

## 1. Entity map

```
users ─┬─ password_credentials (1:1)
       ├─ external_identities (Roblox OIDC login)
       ├─ sessions
       ├─ user_tokens (email verification, password reset)
       └─ memberships ── organizations ─┬─ invitations
                                         ├─ audit_logs
                                         ├─ subscriptions ── plans
                                         ├─ usage_records
                                         ├─ connections ─┬─ encrypted_secrets
                                         │               ├─ connection_scopes
                                         │               └─ capability_statuses
                                         └─ projects ─┬─ places ── project_environments
                                                      ├─ project_connections ── connections
                                                      ├─ job_runs
                                                      ├─ audit_schedules
                                                      ├─ audit_runs ─┬─ finding_occurrences ─┐
                                                      │              └─ finding_evidence ────┤
                                                      ├─ findings ─────────────────────────┬─┘
                                                      │                └─ finding_status_changes
                                                      ├─ source_snapshots
                                                      ├─ analytics_snapshots
                                                      ├─ analytics_series ─┬─ analytics_series_dimensions
                                                      │                    └─ analytics_data_points
                                                      ├─ products ── product_price_observations
                                                      ├─ recommendations ─┬─ recommendation_evidence
                                                      │                   └─ recommendation_evaluations
                                                      ├─ game_dna_facts, project_rules
                                                      ├─ agent_runs ─┬─ agent_steps
                                                      │              ├─ tool_invocations ── approvals
                                                      │              └─ approvals
                                                      └─ test_runs ── test_case_results
oauth_flows, webhook_events (system tables)
```

## 2. Tenant ownership

- `organizations` is the tenant root. Every tenant-owned table carries `org_id`.
- Parent tables expose `@@unique([orgId, id])`. Children reference them with **composite foreign keys** `(org_id, parent_id) → (org_id, id)`. The database therefore rejects a finding whose `org_id` differs from its project's `org_id`, even if application code has a bug.
- Repository functions take a `TenantContext` and always include `orgId` in `where`. Integration tests create two orgs and assert that every read and write path returns 404 across tenants.
- Defense in depth (Phase 2): PostgreSQL row-level security on tenant tables with `current_setting('app.org_id')` set per transaction via `SET LOCAL`. Phase 1 relies on composite FKs plus repository filters; RLS is added once the transaction helper is in place for all services, and is tested to fail closed when the setting is absent.

## 3. Keys and constraints (highlights)

| Table                 | Primary key               | Important unique constraints                           |
| --------------------- | ------------------------- | ------------------------------------------------------ |
| users                 | id                        | email (normalized lowercase)                           |
| sessions              | id                        | token_hash                                             |
| organizations         | id                        | slug                                                   |
| memberships           | id                        | (org_id, user_id)                                      |
| invitations           | id                        | token_hash                                             |
| projects              | id                        | (org_id, id), (org_id, roblox_universe_id)             |
| places                | id                        | (project_id, roblox_place_id)                          |
| connection_scopes     | id                        | (connection_id, scope, roblox_universe_id)             |
| capability_statuses   | id                        | (project_id, connection_id, capability)                |
| job_runs              | id                        | (org_id, type, idempotency_key)                        |
| findings              | id                        | (project_id, fingerprint)                              |
| analytics_series      | id                        | (project_id, metric, granularity, breakdown_signature) |
| analytics_data_points | (series_id, bucket_start) |                                                        |
| products              | id                        | (project_id, kind, roblox_id)                          |
| agent_steps           | id                        | (agent_run_id, sequence)                               |
| tool_invocations      | id                        | (agent_run_id, idempotency_key)                        |
| usage_records         | id                        | (org_id, idempotency_key)                              |
| webhook_events        | id                        | (provider, event_id)                                   |
| subscriptions         | id                        | org_id, stripe_subscription_id                         |

Optional composite relations (e.g. `audit_runs.source_snapshot_id`) cannot use Prisma's `SetNull`, because it would null `org_id` too. Prisma declares them `NoAction`, and the migration rewrites the constraint to PostgreSQL 15+ `ON DELETE SET NULL (source_snapshot_id)`, which nulls only the child column.

Partial unique indexes Prisma cannot express are added in SQL inside the migration, for example: one pending invitation per (org, email) `WHERE accepted_at IS NULL AND revoked_at IS NULL`, and slug uniqueness only among non-deleted organizations.

## 4. Indexes for common queries

| Query                                   | Index                                               |
| --------------------------------------- | --------------------------------------------------- |
| Resolve session from cookie             | `sessions(token_hash)` unique                       |
| List my orgs                            | `memberships(user_id)`                              |
| Org audit log, newest first             | `audit_logs(org_id, created_at desc)`               |
| Open findings by severity for a project | `findings(org_id, project_id, status, severity)`    |
| Audit history for a project             | `audit_runs(project_id, created_at desc)`           |
| Due schedules                           | `audit_schedules(enabled, next_run_at)`             |
| Time series for a chart                 | PK `analytics_data_points(series_id, bucket_start)` |
| Job dashboard                           | `job_runs(org_id, status, queued_at)`               |
| Session cleanup                         | `sessions(expires_at)`                              |

## 5. Why some things are and are not JSON

The spec forbids JSON blobs as a substitute for relational modeling. The schema has exactly one JSON column: `audit_logs.metadata`, a small redacted object of event-specific context whose shape varies by action and is never queried relationally. Everything queryable (scopes, dimensions, evidence, price history, budgets) has its own columns or tables. Large opaque payloads (agent transcripts, uploaded places, raw provider responses kept for debugging) go to object storage, referenced by key.

## 6. Soft deletion

| Entity                    | Strategy                                            | Why                                                             |
| ------------------------- | --------------------------------------------------- | --------------------------------------------------------------- |
| users                     | `deleted_at`, then anonymize after 30 days          | account recovery window; audit log must still resolve actor ids |
| organizations             | `deleted_at`, hard purge after 30 days              | undo window; billing reconciliation                             |
| projects                  | `deleted_at` + status `ARCHIVED`                    | users archive experiences but keep history                      |
| memberships, invitations  | hard delete / revoke timestamp                      | audit log records the change                                    |
| encrypted_secrets         | `destroyed_at` + ciphertext wiped                   | crypto-shredding on revoke                                      |
| products                  | `removed_at`                                        | product disappeared from Roblox; keep history                   |
| findings, runs, analytics | never deleted individually; retention sweeps by age | history is the product                                          |

Every query in a soft-delete table filters `deleted_at IS NULL` through the repository helper, not ad hoc.

## 7. Retention

| Data                       | Retention                                                                 | Mechanism                                                        |
| -------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| sessions                   | delete 30 days after expiry/revocation                                    | maintenance job                                                  |
| user_tokens, oauth_flows   | delete 7 days after expiry                                                | maintenance job                                                  |
| audit_logs                 | 400 days (≥1 year for customer security reviews), then delete             | monthly partition drop (partitioning added when volume requires) |
| job_runs                   | 90 days                                                                   | maintenance job                                                  |
| analytics_data_points      | as long as the subscription is active; 30 days after org deletion         | org purge                                                        |
| source_snapshots (uploads) | 90 days by default, configurable per org, deleted from object storage too | maintenance job + storage lifecycle rule                         |
| agent transcripts          | 90 days                                                                   | storage lifecycle rule                                           |
| webhook_events             | 30 days                                                                   | maintenance job                                                  |
| deleted orgs               | purge all tenant rows 30 days after `deleted_at`                          | purge job, writes a system audit log entry                       |

Roblox right-to-erasure webhooks (Phase 3+) trigger deletion of any stored data keyed to that Roblox user id. LuaFlow stores aggregated analytics only, so normally there is none, but the handler must exist and be logged.

## 8. Migration strategy

- Prisma Migrate with committed SQL migrations in `packages/db/prisma/migrations`. `prisma migrate dev` locally, `prisma migrate deploy` in CI/CD as a separate release step before new app versions roll out.
- Expand → migrate → contract for breaking changes: add new columns nullable, backfill in a job, switch reads, then drop in a later release. Never rename in place in one release.
- Every migration is reviewed for locking: no full-table rewrites on large tables, `CREATE INDEX CONCURRENTLY` in hand-edited migrations for big tables.
- Hand-written SQL (partial indexes, grants, RLS policies, the append-only audit log trigger) lives in the same migration files, below the generated SQL, with a comment.
- CI checks: `prisma validate`, `prisma migrate diff --exit-code` between the migrations folder and the schema (detects drift), and the integration test suite runs against a fresh database built from migrations.

## 9. Backup and recovery

- Managed PostgreSQL (e.g. AWS RDS / Aurora) with automated daily snapshots retained 35 days and continuous WAL archiving for point-in-time recovery (target RPO ≤ 5 minutes, RTO ≤ 4 hours for the MVP).
- Weekly logical dump (`pg_dump`) to a separate account/bucket with object lock, for protection against account compromise.
- Quarterly restore drill into an isolated environment, verified by running the integration test suite and a row-count comparison; the runbook lives in `docs/runbooks/restore.md` (Phase 2).
- Encrypted secrets stay encrypted in backups. Restoring needs the KMS key; key deletion is protected by a waiting period and an alarm.
- Redis is not backed up: it holds only queues and rate-limit counters, and Postgres `job_runs` lets the scheduler re-enqueue lost work.
