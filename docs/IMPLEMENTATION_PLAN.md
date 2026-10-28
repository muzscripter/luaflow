# Implementation plan: shipLua analytics platform

Order follows dependencies: data in → data out → pages → experimentation → AI on top. Each
milestone is shippable and keeps existing features working.

## Priorities

- **P0 (smallest complete release):** SDK + ingest keys + "waiting for first event" setup,
  realtime + overview dashboard on SDK data next to existing Roblox metrics, retention and
  monetization from both sources with labels, onboarding (sibling thread).
- **P1:** Explore, funnels, custom dashboards, segments, remote configs, A/B tests with honest
  stats, anomalies, AI and MCP tools on the new data, erasure, retention purge.
- **P2:** Distributions, calculated metrics, scheduled emails (needs SMTP), CSV export, public
  API, SDK auto-instrumentation proposals in the Studio plugin, trials.
- **P3:** Roblox Experiments/Configs sync, engagement matrix, pLTV (only with enough history),
  thumbnail personalization, columnar store.

## Milestones

| #   | Milestone          | Contents                                                                                                                               | State                         |
| --- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| M0  | Foundation         | Schema + migration, contracts, policy actions, research and planning docs                                                              | Done (b456f0b, docs)          |
| M1  | Ingestion          | Ingest keys, `/v1/ingest/events`, normalization, rollups, SDK status, live feed, e2e                                                   | Done (9103e6a)                |
| M2  | SDK                | Luau SDK (sessions, events, purchases, errors, batching, backoff, resolve), docs, setup snippet                                        | Building (agent)              |
| M3  | Query backend      | Metric catalog, realtime, explore, funnels, retention, distributions, products, dashboards, saved analyses, anomaly sweep              | Building (agent)              |
| M4  | Analytics pages    | Realtime, dashboards, explore, funnels, engagement, distributions, monetization, anomalies                                             | Building (agent)              |
| M5  | Experimentation    | Segments, experiments, stats, remote configs, resolver, pages, integration page                                                        | Building (agents)             |
| M6  | AI + MCP           | `query_analytics`, `get_retention`, `get_funnel`, `list_experiments`, `get_experiment_results`, `list_anomalies`, `propose_experiment` | Next                          |
| M7  | Integration        | Merge, CI-equivalent run, journeys verified in a browser, PR into `ops-combined`                                                       | Next                          |
| M8  | Navigation cleanup | Experience nav with Understand / Optimize / Operate groups; retire duplicate pages (`/monetization`, old `/analytics`) after redirects | After M7, with sibling thread |
| M9  | Hardening          | Security findings S-01..S-11, retention purge, erasure endpoint                                                                        | Parallel                      |

## Definition of done per milestone

Typecheck, lint, unit, integration and e2e tests pass; new org routes have a cross-tenant 404
test; empty, loading, error and demo states exist for every page; no metric shown without a
source badge; docs updated.

## Risks

| Risk                                 | Mitigation                                                         |
| ------------------------------------ | ------------------------------------------------------------------ |
| Postgres query cost as events grow   | Rollup tables, bounded ranges, ClickHouse trigger in ADR 0010      |
| SDK untested in real Roblox servers  | Studio test with TEST keys before launch; launch checklist item    |
| Roblox Beta/Experimental APIs change | Only stable/Beta used for core features; Experimental behind flags |
| Big PR hard to review                | Commits per milestone; PR description maps files to milestones     |
