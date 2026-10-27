# Agent workstreams

Parallel work on the analytics platform, 2026-10-27. Each stream ran in its own git worktree
branched from the integration branch `claude/project-thread-83b9rd` after the foundation and
ingestion commits, so all streams share the schema, contracts and policy actions and only touch
their own files. The integrating session merges each branch and resolves shared registration
files (`app.module.ts`, `common/tokens.ts`, `packages/analytics/src/index.ts`, audit actions).

| Stream                              | Owns (files)                                                                                                                   | Depends on      | Output                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------- | -------------------------------------------------------------------------- |
| analytics-query                     | `packages/analytics/src/query/**`, `apps/api/src/modules/analytics/{analytics,dashboards}.controller.ts`, worker anomaly sweep | M0, M1          | Query services, routes, tests                                              |
| analytics-experimentation           | `packages/analytics/src/experimentation/**`, `apps/api/src/modules/experimentation/**`                                         | M0, M1          | Segments, experiments, stats, configs, resolver, tests                     |
| roblox-sdk                          | `apps/roblox-sdk/**`, `apps/web/lib/generated/shiplua-sdk.json`                                                                | Ingest contract | Luau SDK, build script, docs                                               |
| analytics-web                       | `apps/web/components/analytics/**`, `apps/web/lib/analytics.ts`, analytics pages                                               | API routes doc  | Pages + screenshots                                                        |
| experimentation-web                 | `apps/web/components/experimentation/**`, `apps/web/lib/{experimentation,sdk-setup}.ts`, experimentation + integration pages   | API routes doc  | Pages + screenshots                                                        |
| onboarding and nav (sibling thread) | Onboarding flow, org/experience navigation shell, `apps/web/lib/analytics-routes.ts`                                           | none            | Shell with thin placeholder pages swapped for these components after merge |

## Rules every stream followed

- Contracts in `docs/analytics/API_ROUTES.md` and `@luaflow/contracts` are the interface; a
  stream that needs a change asks the integrator instead of editing shared files.
- CLAUDE.md security rules; cross-tenant e2e for every new org route; no fabricated data
  (demo only behind the existing `isMock` flag, badged).
- No production changes; nothing merged to `ops-combined` without muz.
