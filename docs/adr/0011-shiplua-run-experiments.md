# ADR-0011: shipLua runs experiments and remote configs through its SDK

Status: Accepted (2026-10-27)

## Context

Roblox announced Open Cloud Experiments (Experimental) and Configs (Beta) APIs with
server-only `ConfigService`. They need the broad `universe:write` scope (which also allows
universe changes and server restarts), document few result statistics (only an SRM flag), and
cap experiments at 1 baseline + 2 treatments for 14-60 days. See `docs/ROBLOX_API_CAPABILITIES.md`.

## Decision

- shipLua assigns variants itself (stable hash of experiment key and pseudonymous player key),
  serves values through `POST /v1/ingest/resolve`, logs exposures through the SDK and computes
  results from its own rollups with frequentist tests (z / Welch, delta-method lift CI, SRM).
- Experiments override remote config rules for enrolled players. Rule priority is explicit
  (lower number first, first match wins).
- Launching, stopping and deciding experiments and publishing configs are human-only actions.
- Roblox Experiments/Configs sync is a later, opt-in integration: import Roblox experiments for
  reporting, and optionally mirror a shipLua config to a Roblox config repository after approval.

## Consequences

- Works today for any experience with the SDK, without Experimental APIs or write scopes.
- Studios already using Roblox Configs keep them; shipLua must not fight them (documented in
  the SDK README: read one system per key).
- shipLua owns the statistics, so they are tested in `packages/analytics` unit tests.
