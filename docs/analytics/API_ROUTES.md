# Analytics platform API routes

All org routes live under `/v1/orgs/:orgId/projects/:projectId/` (session auth, CSRF on unsafe
methods, membership checked with `OrgsService.getMembershipContext`, non-members get 404, every
service call goes through `authorizer.assertAllowed` with an action from `@luaflow/policy`).
Request and response shapes are the zod schemas in `packages/contracts/src/analytics-*.ts` and
`experimentation.ts`.

## SDK ingest (public, ingest-key auth: `Authorization: Bearer slk_...`)

| Method | Path                 | Body / result                                                                                 |
| ------ | -------------------- | --------------------------------------------------------------------------------------------- |
| POST   | `/v1/ingest/events`  | `IngestBatchSchema` → `IngestResultSchema` (events and up to 20 `IngestFeedbackSchema` items) |
| POST   | `/v1/ingest/resolve` | `ResolveRequestSchema` → `ResolveResultSchema`                                                |
| GET    | `/v1/ingest/ping`    | `{ ok, projectId, environment }` (key check for the SDK)                                      |

## Analytics (`analytics.read` unless noted)

| Method         | Path                                | Notes                                                                                                                               |
| -------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| GET            | `analytics/metrics`                 | metric catalog                                                                                                                      |
| POST           | `analytics/query`                   | `AnalyticsQuerySchema` → `QueryResultSchema`                                                                                        |
| GET            | `analytics/realtime?environment=`   | `RealtimeSchema`                                                                                                                    |
| POST           | `analytics/funnels/query`           | `FunnelQuerySchema` → `FunnelResultSchema`                                                                                          |
| POST           | `analytics/funnels/assist`          | `FunnelAssistRequestSchema` → `FunnelAssistResultSchema` (`assistant.run`). Drafts a definition and Luau. Does not write the place. |
| POST           | `analytics/retention`               | `RetentionQuerySchema` → `RetentionResultSchema`                                                                                    |
| POST           | `analytics/distributions`           | `DistributionQuerySchema` → `DistributionResultSchema`                                                                              |
| GET            | `analytics/products?from=&to=`      | `ProductsResultSchema`                                                                                                              |
| GET/POST       | `analytics/saved`                   | saved queries and funnels (`analytics.save` to write)                                                                               |
| PATCH/DELETE   | `analytics/saved/:analysisId`       | own items, or any with `analytics.save` + STUDIO visibility                                                                         |
| GET/POST       | `analytics/dashboards`              | GET includes predefined dashboards                                                                                                  |
| GET/PUT/DELETE | `analytics/dashboards/:dashboardId` |                                                                                                                                     |
| GET            | `analytics/anomalies`               |                                                                                                                                     |
| PATCH          | `analytics/anomalies/:anomalyId`    | `analytics.save`                                                                                                                    |
| GET            | `analytics/sdk/status`              | `SdkStatusSchema`                                                                                                                   |
| GET            | `analytics/sdk/events`              | `LiveEventsQuerySchema` → `{ items: LiveEvent[] }`                                                                                  |
| POST           | `analytics/sdk/keys`                | `analytics.sdk.manage`, returns the secret once                                                                                     |
| DELETE         | `analytics/sdk/keys/:keyId`         | `analytics.sdk.manage`                                                                                                              |
| GET            | `game-feedback`                     | `feedback.read`; `GameFeedbackQuerySchema` → `GameFeedbackListSchema`                                                               |
| PATCH          | `game-feedback/:feedbackId`         | `feedback.write`; `{ status: NEW \| REVIEWED \| ARCHIVED }`                                                                         |
| DELETE         | `game-feedback/:feedbackId`         | `feedback.write`, audited                                                                                                           |
| PUT            | `game-feedback/settings`            | `analytics.sdk.manage`; `{ retentionDays }` (7 to 365), audited                                                                     |

## Experimentation

| Method         | Path                                   | Action                                               |
| -------------- | -------------------------------------- | ---------------------------------------------------- |
| GET/POST       | `segments`                             | read: `analytics.read`; write: `segment.manage`      |
| POST           | `segments/estimate`                    | `analytics.read` (body: `{ definition }`)            |
| GET/PUT/DELETE | `segments/:segmentId`                  | DELETE archives                                      |
| POST/GET       | `segments/:segmentId/snapshots`        |                                                      |
| GET/POST       | `experiments`                          | write: `experiment.manage`                           |
| GET/PUT        | `experiments/:experimentId`            | PUT only while DRAFT or SCHEDULED                    |
| POST           | `experiments/:experimentId/transition` | `experiment.launch` (human only, audited)            |
| POST           | `experiments/:experimentId/decision`   | `experiment.launch`                                  |
| GET            | `experiments/:experimentId/results`    | `analytics.read`                                     |
| GET/POST       | `configs`                              | write: `remote_config.publish` (human only, audited) |
| GET/PUT/DELETE | `configs/:configId`                    | every PUT writes a new version                       |
| GET            | `configs/:configId/versions`           |                                                      |
| POST           | `configs/:configId/rollback`           | `remote_config.publish`                              |
