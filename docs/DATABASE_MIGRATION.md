# Database migration plan (analytics platform)

## What changes

One additive migration, `packages/db/prisma/migrations/20261027140000_analytics_platform`, adds
17 tables and 7 enums. **No existing table, column or row is altered or removed.** Existing
users, orgs, experiences, conversations, tasks, releases, billing and audit data are untouched.

| Table                                                             | Purpose                                                   | RLS                                                                 |
| ----------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| `analytics_ingest_keys`                                           | Write-only SDK keys (SHA-256 of secret)                   | No (looked up by hash before tenant is known, like `studio_tokens`) |
| `analytics_settings`                                              | Per-experience salt, raw retention, SDK health timestamps | Yes                                                                 |
| `analytics_events`                                                | Raw SDK events, unique `(project_id, event_key)`          | Yes                                                                 |
| `analytics_players`                                               | Lifetime totals per pseudonymous player                   | Yes                                                                 |
| `analytics_player_days`                                           | One row per player per UTC day with cohort day            | Yes                                                                 |
| `analytics_ingest_rejections`                                     | Refused events per hour and reason with one sample        | Yes                                                                 |
| `saved_analyses`, `dashboards`                                    | Saved Explore queries/funnels, custom dashboards          | Yes                                                                 |
| `segments`, `segment_snapshots`                                   | Audiences and frozen sizes                                | Yes                                                                 |
| `experiments`, `experiment_variants`, `experiment_exposures`      | A/B tests and who saw what                                | Yes                                                                 |
| `remote_configs`, `remote_config_rules`, `remote_config_versions` | Configs, targeted rules, history                          | Yes                                                                 |
| `analytics_anomalies`                                             | Detected metric anomalies                                 | Yes                                                                 |

Hand-written SQL below the generated part adds: CHECK constraints (event categories, property
size ≤ 4 KB, percentages 1-100, dashboard widgets array, retention 7-400 days), the
`tenant_isolation` policy and FORCE RLS on 16 tables, and grants to `luaflow_app`.

## Preservation and compatibility

- Expand-only: new tables, new back-relations in Prisma (no column changes on `projects` or
  `organizations`). Old code paths keep working; the new routes are additive.
- `metric_observations` (Roblox cache) is reused, not replaced; the new query service reads it.
- Existing pages (`/analytics`, `/monetization`, experience tabs) keep working until the new
  experience navigation ships; their removal is a later, separate change (see
  `IMPLEMENTATION_PLAN.md`, milestone M3) after the new pages are live.

## Deploy procedure (Render)

1. Before merging to `ops-combined`, take a manual Render Postgres backup (Render dashboard →
   database → Backups → "Create backup"), or confirm the daily automatic backup exists.
2. Merge. Render runs `pnpm db:deploy` in the API pre-deploy step (see `render.yaml`).
3. Verify: `SELECT count(*) FROM analytics_events;` returns 0 and
   `SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname = 'analytics_events';`
   returns `t, t`.

## Rollback

The migration only creates objects, so rolling back the app is safe without touching the
database (old code ignores the new tables). To remove the tables entirely (only if no studio has
started sending events, and only after review):

```sql
BEGIN;
DROP TABLE IF EXISTS analytics_anomalies, remote_config_versions, remote_config_rules,
  remote_configs, experiment_exposures, experiment_variants, experiments, segment_snapshots,
  segments, dashboards, saved_analyses, analytics_ingest_rejections, analytics_player_days,
  analytics_players, analytics_events, analytics_settings, analytics_ingest_keys;
DROP TYPE IF EXISTS "AnalyticsEnvironment", "AnalysisKind", "AnalysisVisibility", "SegmentStatus",
  "ExperimentStatus", "ExperimentDecision", "RemoteConfigType", "RemoteConfigStatus", "AnomalyStatus";
DELETE FROM _prisma_migrations WHERE migration_name = '20261027140000_analytics_platform';
COMMIT;
```

Never run this once real events exist; a forward fix is always preferred.

## Data retention and deletion

- Raw events: `analytics_settings.raw_retention_days` (default 90, 7-400), purged daily in
  batches by the worker.
- Rollups and players: kept while the experience exists; deleting an experience cascades.
- Right to erasure (Roblox "Right to Erasure" requests or a studio request): compute the player
  key from the Roblox user id and the experience salt, then delete that key from
  `analytics_events`, `analytics_players`, `analytics_player_days` and `experiment_exposures`.
  Service method and Roblox webhook handling are tracked in `IMPLEMENTATION_PLAN.md` (P1).

## Future migrations planned

- Per-experience membership access (`experience_access`), when per-game permissions ship.
- Partitioning `analytics_events` by month (hand-written SQL) if a single experience passes
  ~20 M rows, before considering a columnar store (ADR 0010).
