# shipLua homepage refresh

Refine, not rebrand. Audited against `ops-combined` after [#88](https://github.com/muzscripter/luaflow/pull/88)
(`deacd25` — restored authorized hero before this refresh). Closed [#83](https://github.com/muzscripter/luaflow/pull/83)
matched this brief and was reused as the starting point, then rebased onto post-#88 and extended
(RobloxBench link, current route inventory including Learn).

## Homepage audit

The existing homepage keeps the crescent-and-star mark, Geist typography, dark surface tokens, blue
CTAs, responsive navigation, real workspace-style previews, product tour, revenue preview, Market,
use cases, agents, approval/security principles and FAQ. Preserve these and their destinations.
Hero leads with product UI (`WorkspacePreview`); decorative GlassFold was removed from this page so
real product screenshots lead. Public Roblox example player counts must not imply customers or
connected studio metrics.

**Clarity bar (Linear / Amplitude / PostHog):** aim for the same plainness and hierarchy those tools
are known for—clear jobs, connected workflows, honest labels—without copying their UI, branding or
layout. shipLua stays Roblox-native (Market, LiveOps, Guardian, Studio plugin).

Brain is the flagship intelligence presentation, built around existing analytics, health and agent
capabilities. No independent Brain service or self-training system was found by name. Its homepage
walkthrough is an interactive concept with **Example data**, fictional Harbor Tycoon, and no live
connection. Possible causes stay hypotheses. It does not claim a measured lift, automatically pause
campaigns, or modify a game.

## Proposed copy and page order

- Hero (exact): **Your game has data. shipLua knows what to do with it.**
- Tagline (exact): **Everything you need to build, understand, and grow your Roblox game.**
- No other invented hero copy. CTAs remain Start free + See how it works (Market stays via section).
- Connected categories: Intelligence, Analytics, Growth, LiveOps, Marketplace, Monetization,
  Developer Tools. Each names actual implementation and links to a relevant section or docs.
- Brain: **From what happened to what’s next.** Daily summary → unusual change → possible causes →
  recommended actions. Stable Example data badge and concept disclaimer.
- Connection story: **Read the signal → investigate the cause → plan the work → ship → compare again.**
- How it gets better: more readings and release context give the team better comparisons; automatic
  learning from outcomes remains a future research goal.
- Keep product tour, monetization, Market, use cases, agents, security, FAQ and conversion.
- `/research`: Intelligence Lab with Implemented / Active research / Future plans and four Q1–Q4
  placeholders. Links **RobloxBench** (`/research/robloxbench`). No invented benchmark results.

## Navigation

Keep existing header destinations: Features, Market, Experiences, AI agents, Security, Pricing,
Docs, Roadmap, Contact. **Lab → `/research` is proposed for the header** but this PR does not edit
header/nav chrome (a separate polish PR owns that surface). Preserve signed-in **Continue to
dashboard** (`/app`), login/signup and mobile menu behavior. Footer: add Brain demo and Intelligence
Lab; keep RobloxBench under Developers. In-page Brain demo and `/research` itself link Lab.

## Feature inventory from implementation

“Implemented” means code exists, not that production integration or research performance is proven.
SDK-dependent tools need game integration; Roblox metrics need the relevant scopes.

| Area                       | Implemented capabilities                                                                                                                                                             | Primary code evidence                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Intelligence               | Studio conversations, agent runs, tools/context, citations, schedules, draft proposals and approvals, health suggestions, anomalies and Playbook                                     | `packages/agents/src`, `packages/assistant/src`, `packages/health/src`, `packages/analytics/src/agent-tools.ts`, `components/experience/nav.ts` |
| Roblox analytics           | Players, playtime, D1/D7/D30 retention, revenue, payer conversion, crash/memory/FPS, release comparisons, freshness/demo/source labels                                               | `packages/health/src/insights.ts`, `packages/connections/src`, `components/insights`                                                            |
| SDK analytics              | Luau event ingestion, realtime/debugger, event explore, saved analyses and dashboards, funnels, retention, distributions, segments, anomalies, feedback/triage                       | `packages/analytics/src/ingest`, `packages/analytics/src/query`, `packages/analytics/src/feedback`, `apps/roblox-sdk`                           |
| Experimentation            | Stable variants, exposure/results, guardrails, approval-gated rollouts, remote configs, targeting and safe defaults                                                                  | `packages/analytics/src/experimentation`, game `experiments`, `configs`, `segments` routes                                                      |
| Growth / creator campaigns | Advertising readiness, manual ad or creator plans, manually entered spend/results, suggestions; no ad-account campaign control or invented attribution                               | `components/insights/ads.tsx`, `packages/health/src/campaigns.service.ts`, `packages/health/src/suggestions.ts`                                 |
| Marketplace / Market       | Discover/trending/rising, finder and filters, charts, game intelligence, tracking and snapshot history, comparisons, opportunities, studio profiles, lists/notes/alerts              | `components/market`, `packages/market/src`, `lib/market.ts`, game and studio Market routes                                                      |
| Monetization               | Revenue, payers and products, purchase handling reviews, funding surface, experiment/config controls where integrated                                                                | game `monetization` and `funding` routes, `components/analytics`, `packages/guardian/src/rules/monetization.ts`                                 |
| LiveOps / teamwork         | Events/calendar/readiness, updates/releases, tasks/owners/dependencies, work log, activity/logs, inbox, library/docs, team/profiles, game notes/settings                             | `packages/work/src`, `packages/library/src`, `components/work`, studio and game routes                                                          |
| Developer Tools            | Guardian rules/findings, source parsing/place and Rojo review, opt-in AI review, Studio device sign-in/plugin, Luau SDK, MCP tools, integration credentials                          | `packages/guardian/src`, `packages/review/src`, `packages/mcp/src`, `apps/studio-plugin`, `apps/roblox-sdk`                                     |
| Research                   | Intelligence Lab overview; RobloxBench public AI suite and leaderboard (scores only when runs exist)                                                                                 | `apps/web/app/(site)/research`, `lib/robloxbench`                                                                                               |
| Account / platform         | Login/signup/finish/welcome, email verification, password reset, invitations/join, studios, roles, sessions/MFA, connections, billing/credits/plans, admin/trust, audit and policies | `packages/identity/src`, `packages/orgs/src`, `packages/policy/src`, `packages/billing/src`, auth/admin routes                                  |
| Public site / docs         | Homepage, features, experiences, pricing, roadmap, docs and guides, contact, security/privacy/terms, status/changelog                                                                | `apps/web/app/(site)`                                                                                                                           |

## Additional domain inventory

- `packages/playbook/src`: game-design checklist and evidence references.
- `packages/funding/src`: funding records and alerts.
- `packages/trust/src`: browser trust, sign-in/inbox checks and administrative trust surfaces.
- `packages/site/src`: public showcase and site operations.
- `packages/jobs/src`, `apps/worker`: scheduled/background work and maintenance.
- `packages/audit-log`, `security`, `config`, `mailer`, `observability`, `db`: supporting platform.

## Complete page route inventory

Generated from every existing `app/**/page.tsx` on the post-#88 base after this refresh. Route groups
are omitted from URLs. Nothing in auth, signup, app layouts, middleware/proxy or dashboard
navigation is changed by this PR. `/research` is the only added page route (RobloxBench already
existed under `/research/robloxbench`).

| Route                                                           | Source                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `/forgot-password`                                              | `apps/web/app/(auth)/forgot-password/page.tsx`                                       |
| `/invite`                                                       | `apps/web/app/(auth)/invite/page.tsx`                                                |
| `/join`                                                         | `apps/web/app/(auth)/join/page.tsx`                                                  |
| `/login`                                                        | `apps/web/app/(auth)/login/page.tsx`                                                 |
| `/reset-password`                                               | `apps/web/app/(auth)/reset-password/page.tsx`                                        |
| `/signup/finish`                                                | `apps/web/app/(auth)/signup/finish/page.tsx`                                         |
| `/signup`                                                       | `apps/web/app/(auth)/signup/page.tsx`                                                |
| `/verify-email`                                                 | `apps/web/app/(auth)/verify-email/page.tsx`                                          |
| `/changelog`                                                    | `apps/web/app/(site)/changelog/page.tsx`                                             |
| `/contact`                                                      | `apps/web/app/(site)/contact/page.tsx`                                               |
| `/docs/ab-testing`                                              | `apps/web/app/(site)/docs/ab-testing/page.tsx`                                       |
| `/docs/agents`                                                  | `apps/web/app/(site)/docs/agents/page.tsx`                                           |
| `/docs/ai-tools`                                                | `apps/web/app/(site)/docs/ai-tools/page.tsx`                                         |
| `/docs/connect-roblox`                                          | `apps/web/app/(site)/docs/connect-roblox/page.tsx`                                   |
| `/docs/data-handling`                                           | `apps/web/app/(site)/docs/data-handling/page.tsx`                                    |
| `/docs/exporting-your-place`                                    | `apps/web/app/(site)/docs/exporting-your-place/page.tsx`                             |
| `/docs/first-audit`                                             | `apps/web/app/(site)/docs/first-audit/page.tsx`                                      |
| `/docs/funnels`                                                 | `apps/web/app/(site)/docs/funnels/page.tsx`                                          |
| `/docs/install-sdk`                                             | `apps/web/app/(site)/docs/install-sdk/page.tsx`                                      |
| `/docs/integrations`                                            | `apps/web/app/(site)/docs/integrations/page.tsx`                                     |
| `/docs/liveops`                                                 | `apps/web/app/(site)/docs/liveops/page.tsx`                                          |
| `/docs`                                                         | `apps/web/app/(site)/docs/page.tsx`                                                  |
| `/docs/player-feedback`                                         | `apps/web/app/(site)/docs/player-feedback/page.tsx`                                  |
| `/docs/remote-configs`                                          | `apps/web/app/(site)/docs/remote-configs/page.tsx`                                   |
| `/docs/rules`                                                   | `apps/web/app/(site)/docs/rules/page.tsx`                                            |
| `/docs/saved-funnels`                                           | `apps/web/app/(site)/docs/saved-funnels/page.tsx`                                    |
| `/docs/track-events`                                            | `apps/web/app/(site)/docs/track-events/page.tsx`                                     |
| `/docs/update-planner`                                          | `apps/web/app/(site)/docs/update-planner/page.tsx`                                   |
| `/docs/what-shiplua-does`                                       | `apps/web/app/(site)/docs/what-shiplua-does/page.tsx`                                |
| `/experiences`                                                  | `apps/web/app/(site)/experiences/page.tsx`                                           |
| `/features`                                                     | `apps/web/app/(site)/features/page.tsx`                                              |
| `/`                                                             | `apps/web/app/(site)/page.tsx`                                                       |
| `/pricing`                                                      | `apps/web/app/(site)/pricing/page.tsx`                                               |
| `/privacy`                                                      | `apps/web/app/(site)/privacy/page.tsx`                                               |
| `/research`                                                     | `apps/web/app/(site)/research/page.tsx`                                              |
| `/research/robloxbench`                                         | `apps/web/app/(site)/research/robloxbench/page.tsx`                                  |
| `/roadmap`                                                      | `apps/web/app/(site)/roadmap/page.tsx`                                               |
| `/security`                                                     | `apps/web/app/(site)/security/page.tsx`                                              |
| `/status`                                                       | `apps/web/app/(site)/status/page.tsx`                                                |
| `/terms`                                                        | `apps/web/app/(site)/terms/page.tsx`                                                 |
| `/app/[org]/activity`                                           | `apps/web/app/app/[org]/activity/page.tsx`                                           |
| `/app/[org]/ai`                                                 | `apps/web/app/app/[org]/ai/page.tsx`                                                 |
| `/app/[org]/analytics`                                          | `apps/web/app/app/[org]/analytics/page.tsx`                                          |
| `/app/[org]/audits`                                             | `apps/web/app/app/[org]/audits/page.tsx`                                             |
| `/app/[org]/automations`                                        | `apps/web/app/app/[org]/automations/page.tsx`                                        |
| `/app/[org]/billing`                                            | `apps/web/app/app/[org]/billing/page.tsx`                                            |
| `/app/[org]/experiences/[projectId]/anomalies`                  | `apps/web/app/app/[org]/experiences/[projectId]/anomalies/page.tsx`                  |
| `/app/[org]/experiences/[projectId]/audits/[runId]`             | `apps/web/app/app/[org]/experiences/[projectId]/audits/[runId]/page.tsx`             |
| `/app/[org]/experiences/[projectId]/configs/[configId]`         | `apps/web/app/app/[org]/experiences/[projectId]/configs/[configId]/page.tsx`         |
| `/app/[org]/experiences/[projectId]/configs/new`                | `apps/web/app/app/[org]/experiences/[projectId]/configs/new/page.tsx`                |
| `/app/[org]/experiences/[projectId]/configs`                    | `apps/web/app/app/[org]/experiences/[projectId]/configs/page.tsx`                    |
| `/app/[org]/experiences/[projectId]/dashboards`                 | `apps/web/app/app/[org]/experiences/[projectId]/dashboards/page.tsx`                 |
| `/app/[org]/experiences/[projectId]/distributions`              | `apps/web/app/app/[org]/experiences/[projectId]/distributions/page.tsx`              |
| `/app/[org]/experiences/[projectId]/engagement`                 | `apps/web/app/app/[org]/experiences/[projectId]/engagement/page.tsx`                 |
| `/app/[org]/experiences/[projectId]/experiments/[experimentId]` | `apps/web/app/app/[org]/experiences/[projectId]/experiments/[experimentId]/page.tsx` |
| `/app/[org]/experiences/[projectId]/experiments/new`            | `apps/web/app/app/[org]/experiences/[projectId]/experiments/new/page.tsx`            |
| `/app/[org]/experiences/[projectId]/experiments`                | `apps/web/app/app/[org]/experiences/[projectId]/experiments/page.tsx`                |
| `/app/[org]/experiences/[projectId]/explore/events`             | `apps/web/app/app/[org]/experiences/[projectId]/explore/events/page.tsx`             |
| `/app/[org]/experiences/[projectId]/explore`                    | `apps/web/app/app/[org]/experiences/[projectId]/explore/page.tsx`                    |
| `/app/[org]/experiences/[projectId]/feedback`                   | `apps/web/app/app/[org]/experiences/[projectId]/feedback/page.tsx`                   |
| `/app/[org]/experiences/[projectId]/funding`                    | `apps/web/app/app/[org]/experiences/[projectId]/funding/page.tsx`                    |
| `/app/[org]/experiences/[projectId]/funnels`                    | `apps/web/app/app/[org]/experiences/[projectId]/funnels/page.tsx`                    |
| `/app/[org]/experiences/[projectId]/health`                     | `apps/web/app/app/[org]/experiences/[projectId]/health/page.tsx`                     |
| `/app/[org]/experiences/[projectId]/integration`                | `apps/web/app/app/[org]/experiences/[projectId]/integration/page.tsx`                |
| `/app/[org]/experiences/[projectId]/monetization`               | `apps/web/app/app/[org]/experiences/[projectId]/monetization/page.tsx`               |
| `/app/[org]/experiences/[projectId]`                            | `apps/web/app/app/[org]/experiences/[projectId]/page.tsx`                            |
| `/app/[org]/experiences/[projectId]/playbook`                   | `apps/web/app/app/[org]/experiences/[projectId]/playbook/page.tsx`                   |
| `/app/[org]/experiences/[projectId]/realtime`                   | `apps/web/app/app/[org]/experiences/[projectId]/realtime/page.tsx`                   |
| `/app/[org]/experiences/[projectId]/reviews`                    | `apps/web/app/app/[org]/experiences/[projectId]/reviews/page.tsx`                    |
| `/app/[org]/experiences/[projectId]/segments/[segmentId]`       | `apps/web/app/app/[org]/experiences/[projectId]/segments/[segmentId]/page.tsx`       |
| `/app/[org]/experiences/[projectId]/segments/new`               | `apps/web/app/app/[org]/experiences/[projectId]/segments/new/page.tsx`               |
| `/app/[org]/experiences/[projectId]/segments`                   | `apps/web/app/app/[org]/experiences/[projectId]/segments/page.tsx`                   |
| `/app/[org]/experiences/[projectId]/settings`                   | `apps/web/app/app/[org]/experiences/[projectId]/settings/page.tsx`                   |
| `/app/[org]/experiences/[projectId]/updates`                    | `apps/web/app/app/[org]/experiences/[projectId]/updates/page.tsx`                    |
| `/app/[org]/experiences/found`                                  | `apps/web/app/app/[org]/experiences/found/page.tsx`                                  |
| `/app/[org]/experiences`                                        | `apps/web/app/app/[org]/experiences/page.tsx`                                        |
| `/app/[org]/experiences/sample`                                 | `apps/web/app/app/[org]/experiences/sample/page.tsx`                                 |
| `/app/[org]/help`                                               | `apps/web/app/app/[org]/help/page.tsx`                                               |
| `/app/[org]/inbox`                                              | `apps/web/app/app/[org]/inbox/page.tsx`                                              |
| `/app/[org]/integrations/credentials`                           | `apps/web/app/app/[org]/integrations/credentials/page.tsx`                           |
| `/app/[org]/integrations`                                       | `apps/web/app/app/[org]/integrations/page.tsx`                                       |
| `/app/[org]/learn/[slug]`                                       | `apps/web/app/app/[org]/learn/[slug]/page.tsx`                                       |
| `/app/[org]/learn`                                              | `apps/web/app/app/[org]/learn/page.tsx`                                              |
| `/app/[org]/library/docs/[docId]`                               | `apps/web/app/app/[org]/library/docs/[docId]/page.tsx`                               |
| `/app/[org]/library/docs/new`                                   | `apps/web/app/app/[org]/library/docs/new/page.tsx`                                   |
| `/app/[org]/library`                                            | `apps/web/app/app/[org]/library/page.tsx`                                            |
| `/app/[org]/liveops/[eventId]`                                  | `apps/web/app/app/[org]/liveops/[eventId]/page.tsx`                                  |
| `/app/[org]/liveops`                                            | `apps/web/app/app/[org]/liveops/page.tsx`                                            |
| `/app/[org]/logs`                                               | `apps/web/app/app/[org]/logs/page.tsx`                                               |
| `/app/[org]/market/[universeId]`                                | `apps/web/app/app/[org]/market/[universeId]/page.tsx`                                |
| `/app/[org]/market/charts`                                      | `apps/web/app/app/[org]/market/charts/page.tsx`                                      |
| `/app/[org]/market/compare`                                     | `apps/web/app/app/[org]/market/compare/page.tsx`                                     |
| `/app/[org]/market/finder`                                      | `apps/web/app/app/[org]/market/finder/page.tsx`                                      |
| `/app/[org]/market/opportunities`                               | `apps/web/app/app/[org]/market/opportunities/page.tsx`                               |
| `/app/[org]/market`                                             | `apps/web/app/app/[org]/market/page.tsx`                                             |
| `/app/[org]/market/saved`                                       | `apps/web/app/app/[org]/market/saved/page.tsx`                                       |
| `/app/[org]/market/studios/[type]/[creatorId]`                  | `apps/web/app/app/[org]/market/studios/[type]/[creatorId]/page.tsx`                  |
| `/app/[org]/market/studios`                                     | `apps/web/app/app/[org]/market/studios/page.tsx`                                     |
| `/app/[org]/monetization`                                       | `apps/web/app/app/[org]/monetization/page.tsx`                                       |
| `/app/[org]/operations`                                         | `apps/web/app/app/[org]/operations/page.tsx`                                         |
| `/app/[org]`                                                    | `apps/web/app/app/[org]/page.tsx`                                                    |
| `/app/[org]/scheduled`                                          | `apps/web/app/app/[org]/scheduled/page.tsx`                                          |
| `/app/[org]/settings`                                           | `apps/web/app/app/[org]/settings/page.tsx`                                           |
| `/app/[org]/tasks`                                              | `apps/web/app/app/[org]/tasks/page.tsx`                                              |
| `/app/[org]/team/[userId]`                                      | `apps/web/app/app/[org]/team/[userId]/page.tsx`                                      |
| `/app/[org]/team`                                               | `apps/web/app/app/[org]/team/page.tsx`                                               |
| `/app/[org]/updates/[releaseId]`                                | `apps/web/app/app/[org]/updates/[releaseId]/page.tsx`                                |
| `/app/[org]/updates`                                            | `apps/web/app/app/[org]/updates/page.tsx`                                            |
| `/app/[org]/whats-new`                                          | `apps/web/app/app/[org]/whats-new/page.tsx`                                          |
| `/app/[org]/work-log`                                           | `apps/web/app/app/[org]/work-log/page.tsx`                                           |
| `/app/admin`                                                    | `apps/web/app/app/admin/page.tsx`                                                    |
| `/app/admin/trust`                                              | `apps/web/app/app/admin/trust/page.tsx`                                              |
| `/app/new`                                                      | `apps/web/app/app/new/page.tsx`                                                      |
| `/app`                                                          | `apps/web/app/app/page.tsx`                                                          |
| `/app/studio`                                                   | `apps/web/app/app/studio/page.tsx`                                                   |
| `/app/studios`                                                  | `apps/web/app/app/studios/page.tsx`                                                  |
| `/app/welcome`                                                  | `apps/web/app/app/welcome/page.tsx`                                                  |

## Validation

No dependencies are added. Static content stays in Server Components; only the Brain walkthrough
adds a client state boundary. Verify `/`, `/login`, `/signup`, `/app` (dashboard), and Market
(`/#market` and in-app `/app/.../market`) still resolve. Local typecheck/lint/tests when Actions
billing blocks CI.
