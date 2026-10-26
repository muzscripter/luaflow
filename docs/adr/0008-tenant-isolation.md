# ADR-0008: Tenant isolation through composite foreign keys, scoped repositories and RLS

Status: Accepted (2026-10-26)

## Decision

All tenant tables carry `org_id`; children reference parents with `(org_id, parent_id)` composite foreign keys. Repositories require a `TenantContext`. Cross-tenant access returns 404. Row-level security policies are added in Phase 2 as a third layer once every tenant query runs inside a transaction that sets `app.org_id`.

## Consequences

A single missed `where` clause cannot create a cross-tenant reference, and isolation is tested per endpoint.
