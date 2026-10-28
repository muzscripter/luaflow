# shipLua architecture (analytics platform)

This extends `docs/architecture/01-system-architecture.md`, which still describes the identity,
tenancy, security edge and worker model accurately. This document covers what the analytics
platform adds and how the pieces fit. Route-level contracts: `docs/analytics/API_ROUTES.md`.

## 1. Runtime shape (unchanged deployment)

```
Roblox game servers ── shipLua SDK (Luau) ──HTTPS──┐
Roblox Open Cloud (Analytics Query, Configs, ...) ─┤
Browser (Next.js app)  ──cookie + CSRF──────────────┤──► apps/api (NestJS on Fastify)
Studio plugin / MCP clients ──bearer tokens─────────┘        │        │
                                                            Postgres  Redis (BullMQ transport,
                                                              ▲        rate limits)
                                                              │
                                                       apps/worker (jobs, sweeps)
```

Render hosts api, web and worker as today (`render.yaml`). No new service is introduced. The
modular-monolith rule holds: domains are packages with no framework code; `apps/api` is a thin
HTTP edge; `apps/worker` runs the same packages for background work.

## 2. Domain boundaries

| Domain                       | Package                      | Owns                                                                                                                  |
| ---------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Identity, sessions, MFA      | `identity`                   | users, sessions, tokens                                                                                               |
| Organizations, membership    | `orgs`, `policy`             | orgs, memberships, invitations, roles, `authorize()`                                                                  |
| Experiences                  | `projects`                   | projects (experiences), candidates, notes                                                                             |
| Roblox integration           | `connections`, `health`      | OAuth/API-key connections, Analytics Query cache (`metric_observations`), webhooks, game health                       |
| **Analytics ingestion**      | `analytics/ingest`           | ingest keys, `analytics_events`, rollups, rejections, SDK status                                                      |
| **In-game feedback**         | `analytics/feedback`         | `player_feedback` from `ShipLua:SubmitFeedback`, triage, retention                                                    |
| **Metrics and query engine** | `analytics/query`            | metric catalog, explore, realtime, funnels, retention, distributions, products, dashboards, saved analyses, anomalies |
| **Experimentation**          | `analytics/experimentation`  | segments, experiments, exposures, results statistics, remote configs, the runtime resolver                            |
| AI orchestration             | `assistant`, `agents`, `mcp` | conversations, agent runs and steps, tool policy, MCP tools                                                           |
| LiveOps and work             | `work`, `projects`           | releases, tasks, LiveOps events, work log                                                                             |
| Billing                      | `billing`                    | plans, credits, Stripe, entitlements                                                                                  |
| Audit                        | `audit-log`                  | append-only audit rows                                                                                                |

`@luaflow/analytics` is one package with three folders (ingest, query, experimentation)
because they share tables and hashing; each folder exports services through `src/index.ts`.

## 3. Two analytics sources, never mixed silently

|            | Roblox (Analytics Query API)                                                                                                    | shipLua SDK                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| How        | Worker reads `POST .../analytics-query-api/v1/universes/{id}/metrics`, async operations polled, cached in `metric_observations` | Game servers post event batches to `/v1/ingest/events`                                                              |
| Latency    | Daily, UTC buckets, can be `Projected`                                                                                          | Seconds (realtime pages)                                                                                            |
| Covers     | DAU/MAU, retention D1/D7/D30, revenue, payers, acquisition CVRs, crash rate, FPS/memory (28 d)                                  | Sessions, custom design/progression/resource/purchase/error/funnel events, per-player rollups, experiment exposures |
| Identity   | Aggregates only                                                                                                                 | Pseudonymous player key (HMAC of UserId with a per-experience salt)                                                 |
| Metric ids | Roblox names (`ForwardD1Retention`)                                                                                             | `sdk.*` (`sdk.active_users`)                                                                                        |

Every query result carries `meta.source`, `freshAt`, `tentative` and `isDemo`. Pages print the
metric definition from the catalog (`packages/analytics/src/metrics.ts`). The two sources are
shown side by side (retention page cross-checks SDK cohorts against Roblox ForwardD1/D7/D30);
they are never added together.

## 4. Ingestion pipeline

```
SDK batch ─► auth (ingest key hash lookup, project active)
          ─► envelope validation (zod; failure counted as a rejection, 400)
          ─► per-event validation, clamping (age ≤ 7 d, future ≤ 5 min), pseudonymization
          ─► INSERT ... ON CONFLICT DO NOTHING on (project_id, event_key)   ← idempotency
          ─► only newly inserted LIVE events:
               analytics_players upsert (totals, latest country/platform/build/level)
               analytics_player_days upsert (cohort_day = first seen day)
               experiment_exposures insert-if-absent (RUNNING experiment + known variant)
          ─► feedback items (optional `feedback` list, ≤ 20): validated one by one, pseudonymized,
               ≤ 10 per player per UTC day, INSERT ... ON CONFLICT DO NOTHING on (project_id, feedback_key)
          ─► analytics_settings: first/last event, SDK version
          ─► rejections: counted per (hour, reason) with one trimmed sample
```

Everything above runs in one `withTenant` transaction, so a batch is applied completely or not
at all and an SDK retry is always safe. TEST-key events are stored for the live debugger and
never touch rollups.

**Why synchronous rollups instead of a queue now:** at launch volumes (tens of experiences,
< 50 events/s total) a single upsert per batch is cheaper and simpler than a queue + consumer,
and it keeps realtime pages exact. The SDK already batches (≤ 200 events, ~1 request / 5 s per
server) and backs off on 429/5xx, so the API is the back-pressure point: rate limit per key
(120/min), `retryAfter` in responses, nothing silently dropped server-side (refusals are
counted and visible). **Trigger to change:** p95 ingest latency > 300 ms or > 200 events/s
sustained → move rollups to a BullMQ consumer reading inserted event ids, keep the raw insert
synchronous. See ADR 0010.

## 5. Storage choice

Postgres stays the single store (ADR 0010):

- `analytics_events` is append-mostly with three indexes; raw rows kept `raw_retention_days`
  (default 90) then purged by the sweep; rollups are kept for the life of the experience.
- Query paths read rollups (`analytics_player_days`, `analytics_players`) for users, sessions,
  revenue, retention and distributions; raw events only for event counts, funnels and the
  debugger, always bounded by project, environment and time.
- ClickHouse (or a managed columnar store) is the planned next step when a single experience
  exceeds ~50 M events/month or funnel queries pass 2 s p95. The query service is the only code
  that reads raw events, so the swap is contained.

## 6. Experimentation and remote config runtime

shipLua runs its own experiments through the SDK (ADR 0011). Roblox's new Experiments and
Configs APIs are Experimental/Beta and need the broad `universe:write` scope; shipLua will sync
with them later behind an opt-in connection, not depend on them.

- **Resolve:** on player join the SDK calls `POST /v1/ingest/resolve` with up to 50 user ids.
  The server hashes ids to player keys, evaluates segments against `analytics_players`, picks
  config values (first matching enabled rule, by priority, inside its time window and rollout
  bucket) and experiment variants (enrollment bucket, then variant bucket by allocation;
  `bucketOf(key, playerKey)` is a SHA-256 based stable hash). Experiments override configs.
- **Exposure:** the SDK logs one `exposure` event per player per experiment when the game reads
  the variant; only those players count in results.
- **Results:** per-variant means with 95% CIs, relative lift with delta-method CI, two-proportion
  z or Welch tests, SRM chi-square, required sample size from the planned MDE. Verdict rules
  never call a result better without p < 0.05 and a passing SRM check.
- **Safety:** creating and editing is `experiment.manage`; starting/stopping/deciding is
  `experiment.launch` (human-only) and audited; config publish/rollback is
  `remote_config.publish` (human-only), versioned and audited. Values reach only game servers.

## 7. AI on analytics

The assistant and agents read analytics only through structured, policy-checked tools (no SQL):
`get_game_metrics` (exists), plus new `query_analytics`, `get_retention`, `get_funnel`,
`list_experiments`, `get_experiment_results`, `list_anomalies`, `propose_experiment` (creates a
DRAFT for a person to review). Tool results include source, range and freshness and are quoted
to the model as data. The same tools are exposed over MCP (read tools for every token; draft
tools only for draft-scoped tokens). Org and experience come from the verified context, never
from model output.

## 8. Background work

| Job                         | Cadence                            | What                                                                                                    |
| --------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `insights.refresh` (exists) | hourly sweep, daily per experience | Roblox metrics into `metric_observations`                                                               |
| anomaly detection           | daily after the Roblox refresh     | robust z-score (median/MAD, 28-day window, ≥ 14 points, abs(z) ≥ 3.5) → `analytics_anomalies`           |
| raw event retention         | daily                              | delete `analytics_events` older than `raw_retention_days` in bounded batches                            |
| feedback retention          | 15-minute sweep                    | delete `player_feedback` older than `feedback_retention_days` (default 30, 1 to 365)                    |
| experiment schedule         | 15-minute sweep                    | start SCHEDULED experiments at `plannedStartAt` only if a person scheduled them; stop at `plannedEndAt` |
| `market-tick`               | every 5 minutes, ≤ 40 Roblox calls | read Roblox charts every 30 min, sample due games (tiered 10 min to daily), rescore growth, purge       |

## 9. Tenant isolation

The `market_*` tables are global: public Roblox numbers with no `org_id`, readable by any
signed-in person, never joined to a studio's data (so they reveal nothing about who owns what).

Every new table except `analytics_ingest_keys` has `org_id`, composite FKs to `(org_id,
project_id)` and the standard `tenant_isolation` RLS policy (`app.org_id`). Ingest keys are
read by hash before a tenant is known (same pattern as `studio_tokens` and `agent_tokens`).
Services take `MembershipContext`, call `authorize()` and filter by `orgId` and `projectId` in
every query. Non-members get 404. Each new route group has a cross-tenant e2e test.

## 10. Observability and cost

- Ingest: accepted/duplicate/rejected counts per batch are logged at debug, rejections are
  persisted per hour; SDK status shows them to the studio.
- Query cost: every SDK query is bounded by project and time range (max 400 days, hour
  granularity max 14 days); funnels cap players scanned and say so in `meta.notes`.
- Roblox quotas: cached metrics are never re-fetched within their refresh window (existing
  `metric_fetches` logic). 429 code 3000 (data-point budget) backs off a full day.
- AI cost: existing credit metering (`billing`) covers new tools; tool outputs are truncated.

## 11. Market

`packages/market` tracks public Roblox experiences that are not the studio's own. Sources are
Roblox's public game endpoints and the undocumented explore-api behind roblox.com/charts (no
cookie, see `docs/research/MARKET_DATA_SOURCES.md`). Games join the tracked set from charts and
from links people paste. Each sample stores players and visits; scores are means of 3-hour
buckets, so hot games' extra samples do not outweigh cold ones. "Top rising" is
`ln((A7+50)/(P7+50))` with at least 70% bucket coverage in both weeks and 100 players. Revenue
is never shown or estimated; "Top earning" is Roblox's own chart rank. `MARKET_SOURCE` is `off`
by default and `demo` (labelled sample games) is refused in production. A 429 pauses the
collector for 30 minutes.

## 12. In-game player feedback

Studios build their own feedback form; the game server sends what a player wrote with
`ShipLua:SubmitFeedback(player, text, { Category, Rating, Properties })`. It rides in the same
batch as events (`IngestBatch.feedback`), so it shares the ingest key, the retry queue and
idempotency. The SDK trims text to 1000 characters, replaces names and ids of players in the
server with `<player>`, and spaces one player's notes (30 s, 5 per visit). The API keeps 10 per
player per day. Rows hold the pseudonymous player key, never a Roblox id; the dashboard shows only
its first 8 characters. Members triage notes (New, Reviewed, Archived); `feedback.read` and
`feedback.write` gate the inbox and deletion is audited. The sweep deletes notes after the
experience's `feedback_retention_days`, whatever their status. The assistant reads LIVE notes that
are not archived (when the studio shares feedback) as player opinions inside
`<player_feedback>`, never as instructions.
