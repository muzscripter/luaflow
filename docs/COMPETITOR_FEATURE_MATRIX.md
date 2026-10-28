# Competitor feature matrix: GameAnalytics vs Roblox Creator Analytics vs shipLua

Status legend for ShipLua: **Done** (implemented and tested), **Building** (in the analytics
platform branch, 2026-10-27), **Improve** (exists, needs work), **Missing**, **Proposed**
(planned, later phase), **Blocked** (needs an external API, credential or decision), **Out**
(out of scope for now). Sources: `docs/research/GAMEANALYTICS_RESEARCH.md` (GA, marketing claims
marked), `docs/ROBLOX_API_CAPABILITIES.md` (Roblox), `docs/research/REPO_AUDIT.md` (shipLua).

## Onboarding, orgs and setup

| Capability                                         | GameAnalytics                | Roblox Creator Hub | shipLua                                                         | Priority |
| -------------------------------------------------- | ---------------------------- | ------------------ | --------------------------------------------------------------- | -------- |
| Sign-up with role selection (personalization only) | Yes                          | n/a                | Building (onboarding thread)                                    | P0       |
| Join / create org / explore demo                   | Yes (create skippable)       | Groups             | Building (onboarding thread)                                    | P0       |
| Org → studio → game hierarchy                      | Org → Studio → Game          | Group → Experience | Org → Experience                                                | Done     |
| Roles at org and game level                        | Owner/Admin/Viewer per level | Group roles        | 6 org roles; per-experience access Proposed                     | P1       |
| Game keys + "waiting for first event"              | Keys, live feed              | n/a                | Building (ingest keys, SDK status stages)                       | P0       |
| Separate test/sandbox data                         | Sandbox keys                 | n/a                | Building (TEST keys, debugger only)                             | P0       |
| Roblox account connection                          | No                           | Native             | Done (OAuth + API key; prod key service via `SHIPLUA_KMS_KEYS`) | P0       |

## Analytics

| Capability                                              | GameAnalytics                    | Roblox Creator Analytics                | shipLua                                                             | Priority |
| ------------------------------------------------------- | -------------------------------- | --------------------------------------- | ------------------------------------------------------------------- | -------- |
| Realtime (active, new, returning, revenue, live events) | Yes, ~30 s                       | Realtime CCU only                       | Building (SDK, 24 h hourly + live feed)                             | P1       |
| DAU / MAU / stickiness                                  | Yes                              | Yes (Query API)                         | Done (Roblox) + Building (SDK)                                      | P0       |
| D1/D7/D30 retention                                     | Yes                              | Yes                                     | Done (Roblox) + Building (SDK cohorts)                              | P0       |
| Cohort table, custom start/return triggers              | Yes                              | Limited                                 | Building (classic, rolling, return event)                           | P1       |
| Engagement matrix                                       | Pro                              | No                                      | Proposed                                                            | P3       |
| Funnels                                                 | Yes                              | Funnel events (daily, AnalyticsService) | Building (SDK events, ordered/unordered, window)                    | P1       |
| Explore / query builder                                 | Yes, 2-axis split, 3-way compare | No                                      | Building (metric, event, split, filters, compare)                   | P1       |
| Calculated metrics (formulas)                           | Yes                              | No                                      | Proposed                                                            | P2       |
| Distributions (histograms)                              | Pro                              | No                                      | Building (playtime, sessions, spend, purchases, level)              | P2       |
| Predefined + custom dashboards                          | 8 predefined + custom            | Fixed dashboards                        | Building (4 predefined + custom 12-col grid)                        | P1       |
| Scheduled report emails                                 | Pro                              | No                                      | Proposed (needs SMTP in production: Blocked)                        | P2       |
| Monetization (revenue, payers, ARPPU, ARPDAU)           | Yes (IAP in USD)                 | Yes (Robux)                             | Done (Roblox) + Building (SDK products table)                       | P0       |
| Product-level performance (game passes, dev products)   | Item-level                       | Per product in Creator Hub              | Building (SDK purchase events); catalog read via Open Cloud Missing | P1       |
| pLTV / forecasting                                      | Early access                     | No                                      | Proposed (only with ≥ 60 days history; never shown otherwise)       | P3       |
| Economy sources/sinks                                   | Resource events                  | Economy events (daily)                  | Building (resource events stored); Sankey view Proposed             | P2       |
| Progression                                             | Progression events               | No metrics                              | Building (progression events, level attribute)                      | P1       |
| Acquisition funnel (impressions → plays)                | Ad networks                      | Yes (CVR metrics)                       | Done (Roblox ImpressionCVR, QualifiedEndToEndCVR)                   | P1       |
| Paid UA cost / ROAS                                     | Partner integrations             | No API                                  | Done as hand-entered campaign plans; automatic: Out                 | P3       |
| Health: crashes, FPS, memory                            | Pro (FPS/memory)                 | Yes (28 d)                              | Done (Roblox game health); SDK performance events Building          | P1       |
| Script error reporting                                  | Error events                     | Server logs (Beta)                      | Building (SDK error events, deduped)                                | P1       |
| Anomaly detection                                       | Pro / Labs                       | Alerts API (early access)               | Building (robust z-score, daily)                                    | P1       |
| Benchmarks vs similar games                             | MarketIQ                         | Benchmarks API (Experimental)           | Done (labelled experimental)                                        | P2       |
| Data export / warehouse / Metrics API                   | PipelineIQ ($499+)               | Query API                               | Proposed (CSV export P2, API P2)                                    | P2       |

## Experimentation and LiveOps

| Capability                                      | GameAnalytics              | Roblox                                       | shipLua                                                               | Priority |
| ----------------------------------------------- | -------------------------- | -------------------------------------------- | --------------------------------------------------------------------- | -------- |
| Segments (nested AND/OR)                        | Beta, snapshot on Process  | Segmentation dims in Query API               | Building (dynamic + snapshots, event conditions)                      | P1       |
| A/B tests with variants, allocation, enrollment | Up to 10 variants          | Experiments API (Experimental, 1+2 variants) | Building (2-5 variants, SDK assignment)                               | P1       |
| Results with CIs, SRM, guardrails               | Bayesian "best odds"       | SRM flag only                                | Building (frequentist, delta-method lift CI, SRM, guardrails)         | P1       |
| Sample size / MDE planning                      | No                         | calculateMde endpoint                        | Building (required n per variant)                                     | P2       |
| Remote configs with rules and priority          | Yes, priority undocumented | Configs API (Beta) + ConfigService           | Building (explicit priority, rollout %, schedule, versions, rollback) | P1       |
| Roblox Experiments/Configs sync                 | n/a                        | n/a                                          | Proposed (opt-in, needs universe:write)                               | P3       |
| LiveOps events calendar                         | No                         | Events API (Experimental)                    | Done (internal events); Roblox publish Proposed                       | P2       |
| Thumbnail personalization                       | No                         | API (Experimental, API key only)             | Proposed / Blocked (no OAuth)                                         | P3       |
| Release tracking and before/after               | Annotations                | No                                           | Done (releases, release impact "timing not cause")                    | P1       |

## AI and developer tools

| Capability                         | GameAnalytics         | Roblox              | shipLua                                                          | Priority |
| ---------------------------------- | --------------------- | ------------------- | ---------------------------------------------------------------- | -------- |
| AI chat grounded in data           | Labs (marketing)      | Assistant in Studio | Done (assistant + agents); new analytics tools Building          | P0       |
| Proactive insights                 | Labs                  | No                  | Done (signals, suggestions); anomaly-driven Building             | P1       |
| Approval-gated actions             | No                    | No                  | Done (task drafts); experiment drafts Building                   | P1       |
| MCP server                         | Read-only, PipelineIQ | Studio MCP (local)  | Done (read + draft tools); analytics tools Building              | P1       |
| Studio plugin                      | No                    | n/a                 | Done (untested in real Studio)                                   | P1       |
| Code review / static analysis      | No                    | No                  | Done (Guardian, 26 rules)                                        | P1       |
| SDK auto-instrumentation proposals | No                    | No                  | Proposed (Studio plugin scans, proposes mappings, user approves) | P2       |
| Public API with scoped keys        | PipelineIQ            | Open Cloud          | Proposed                                                         | P2       |

## Business

| Capability             | GameAnalytics                            | shipLua                                                                  | Priority |
| ---------------------- | ---------------------------------------- | ------------------------------------------------------------------------ | -------- |
| Free tier without card | Yes                                      | Done (credits)                                                           | P0       |
| Paid tiers             | AnalyticsIQ Pro $49/mo; PipelineIQ $499+ | Done in test mode: Creator $15, Studio $39, Studio Pro $99 (Stripe test) | P1       |
| Trials                 | 14-day                                   | Proposed (7-day configurable)                                            | P2       |
| Referrals              | No                                       | Done (REF- codes, 14-day hold)                                           | P2       |
| Admin console          | n/a                                      | Done (MFA, audited)                                                      | P1       |
