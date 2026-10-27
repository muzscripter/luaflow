# ADR-0010: SDK analytics events in Postgres, rollups on ingest

Status: Accepted (2026-10-27)

## Context

ShipLua now ingests its own game-server events (sessions, custom design/progression/resource
events, purchases, errors, exposures). Options: Postgres (already run, RLS, backups on Render),
ClickHouse (fast columnar scans, another service to run and secure, ~$50-200/mo managed), or a
queue + warehouse (BigQuery) pipeline.

## Decision

- Store raw events in Postgres `analytics_events` (RLS by org, unique `(project_id, event_key)`
  for idempotency), keep them 90 days by default.
- Maintain `analytics_players` and `analytics_player_days` in the same transaction as the insert,
  from newly inserted LIVE rows only. Pages and AI read rollups wherever possible.
- Authenticate game servers with a write-only bearer ingest key whose SHA-256 is stored (no KMS
  dependency, revocable, environment-bound LIVE/TEST). No HMAC request signing: the key is a
  server-only secret in Roblox Secrets and TLS protects the transport.

## Consequences

- No new infrastructure; tenant isolation and backups work as for every other table.
- Funnels and event counts scan raw rows bounded by project and time: fine to roughly 50 M
  events per experience per month. Past that (or funnel p95 > 2 s), move raw events to a
  columnar store behind the same query service; rollups can stay in Postgres.
- Synchronous rollups cap ingest throughput; the switch to an async consumer is documented in
  `docs/ARCHITECTURE.md` §4 with its trigger.
