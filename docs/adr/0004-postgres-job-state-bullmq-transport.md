# ADR-0004: Postgres is the source of truth for jobs; BullMQ is transport

Status: Accepted (2026-10-26)

## Decision

Every background job has a `job_runs` row (status, attempts, idempotency key, errors). BullMQ on Redis delivers work. Schedules live in Postgres and are claimed with `FOR UPDATE SKIP LOCKED` by a scheduler tick.

## Consequences

History survives Redis loss and is tenant-scoped and queryable for the UI. Processors must be idempotent and check `job_runs` before acting.
