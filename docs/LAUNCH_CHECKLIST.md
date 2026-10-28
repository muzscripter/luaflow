# Launch checklist: analytics platform

## Before merging to `ops-combined` (auto-deploys to Render)

- [ ] muz approves the PR (large change, new tables).
- [ ] CI green: validate, generate, migrate diff-check, format, typecheck, lint, unit, integration, e2e, build.
- [ ] Manual Render Postgres backup taken (`DATABASE_MIGRATION.md`).

## After deploy

- [ ] Migration applied; RLS on `analytics_events` verified (`DATABASE_MIGRATION.md` step 3).
- [ ] `GET /v1/ingest/ping` returns ok in production.
- [ ] Create a TEST key on a real experience, run the SDK in a Studio play session, see events
      in Live events and stage "receiving test events".
- [ ] Publish with a LIVE key to a private server; stage turns to "receiving events"; realtime
      shows the session; nothing from TEST appears in charts.
- [ ] Resolve call returns defaults with no configs; publish one config and see it in game.
- [ ] Run one A/B test in a private place end to end (draft → start → exposures → results → stop).

## Before public launch

- [ ] `SHIPLUA_KMS_KEYS` set on Render (MFA, Roblox connections, Roblox analytics in prod); managed KMS later.
- [ ] SMTP configured (invites, anomaly emails).
- [ ] Roblox OAuth app reviewed and published (10-user cap otherwise); then set `ROBLOX_OAUTH_REVIEWED=true`.
- [ ] Privacy policy and terms legally reviewed, including player data processing and erasure.
- [ ] Security finding S-01 fixed (S-02 trust-admin MFA is required on the same path as `/admin`).
- [ ] SDK published as a Creator Store model and documented install path verified by someone new.
- [ ] Load test ingestion at 10× expected volume; check p95 against the ADR 0010 trigger.
- [ ] Market: lawyer's written read on Roblox Terms 10.b for showing public counts, and a question to Roblox developer relations about polling explore-api and games.roblox.com, before `MARKET_SOURCE=roblox` in production (docs/research/MARKET_DATA_SOURCES.md §5).
- [ ] Pricing for analytics tiers decided by muz (current Stripe prices are test mode).
