# GameAnalytics competitor research (for shipLua)

Researched 2026-10-27 from public marketing pages and docs.gameanalytics.com, read through a summarising fetch tool. I did not sign in to the GameAnalytics web tool. Anything about in-app screens that the public docs do not describe is marked **[not verified]**. Claims that come only from marketing pages are marked **[marketing]**.

Note: the task calls the product shipLua. The repo's CLAUDE.md calls it LuaFlow. Both names mean the same product here.

## 0. Sources and fetch status

| URL                                                                                                                                                             | Result                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| https://www.gameanalytics.com/                                                                                                                                  | OK                                                                                                                  |
| https://www.gameanalytics.com/ai-labs                                                                                                                           | OK (marketing only)                                                                                                 |
| https://www.gameanalytics.com/segmentiq                                                                                                                         | OK (marketing)                                                                                                      |
| https://www.gameanalytics.com/integrations                                                                                                                      | OK                                                                                                                  |
| https://www.gameanalytics.com/pricing                                                                                                                           | OK. The feature-table columns had no labels in the extracted text, so the column-to-plan mapping below is inferred. |
| https://www.gameanalytics.com/use-cases/roblox                                                                                                                  | OK (marketing; one testimonial is lorem ipsum)                                                                      |
| https://www.gameanalytics.com/product-updates                                                                                                                   | OK (2026 items only)                                                                                                |
| https://www.gameanalytics.com/blog/gameanalytics-h1-update-new-product-improvements                                                                             | OK (updated 2025-03-17)                                                                                             |
| https://docs.gameanalytics.com/ and about 45 sub-pages (cited inline)                                                                                           | OK                                                                                                                  |
| https://tool.gameanalytics.com/signup                                                                                                                           | **Failed** (client error; it is a JS app)                                                                           |
| https://feedback.gameanalytics.com/web-tool/p/usability-decreased-drastically                                                                                   | **Redirected** to /feedback; not followed                                                                           |
| `curl` to docs.gameanalytics.com/llms.txt                                                                                                                       | **Blocked** by the sandbox egress proxy                                                                             |
| https://docs.gameanalytics.com/features/game-overview/overview, /features/account-management, /features/organization-management/create-and-manage-organizations | Legacy URLs. They returned the docs landing page with no specific content.                                          |
| Documentation MCP `https://mcp.docs.gameanalytics.com`                                                                                                          | Noted only. Not connected, as instructed.                                                                           |

Docs base used below: `D = https://docs.gameanalytics.com`.

---

## 1. Product map

Status legend: **GA** = generally available on Free. **Pro** = needs a paid tier. **Beta**, **Labs/Early access**, **In development/Prototype** = GameAnalytics' own labels.

### AnalyticsIQ (core analytics), `D/products-and-features/analytics-iq/overview`

| Feature                                                                 | Status                                                                                                                                                                                        | Notes / source                                                        |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Realtime (last 24 h, live events feed of last 50)                       | GA. The 7d-vs-prev-7d compare and the 15-day view are Pro.                                                                                                                                    | `D/products-and-features/analytics-iq/realtime/overview`              |
| Predefined dashboards (8)                                               | GA                                                                                                                                                                                            | `D/.../dashboards/overview`                                           |
| Custom dashboards + widgets                                             | GA. Sharing across all games is Pro.                                                                                                                                                          | same                                                                  |
| Dashboard publishing (embeds)                                           | GA (Admin roles only)                                                                                                                                                                         | `D/.../dashboards/publish-dashboards`                                 |
| Explore / Query Builder                                                 | GA                                                                                                                                                                                            | `D/.../analytics-iq/explore`                                          |
| Funnels (any-order)                                                     | GA                                                                                                                                                                                            | `D/.../analytics-iq/funnels`                                          |
| Cohorts, Retention, Engagement Matrix                                   | GA. **Custom retention triggers are Pro** (per the IQ Pro page; the retention page itself does not say so).                                                                                   | `D/.../engagement-tools/*`, `D/products-and-features/iq-pro-features` |
| Distributions                                                           | **Pro**                                                                                                                                                                                       | IQ Pro page and pricing                                               |
| Health: errors                                                          | GA                                                                                                                                                                                            | `D/.../analytics-iq/health`                                           |
| Health: FPS / memory / boot time                                        | **Pro** (pricing table)                                                                                                                                                                       | pricing                                                               |
| Hourly granularity, Portfolio view (up to 20 titles), Scheduled reports | **Pro**                                                                                                                                                                                       | IQ Pro page                                                           |
| Compare Games (portfolio)                                               | Released 2026-06-17. Tier not stated (Portfolio view is Pro).                                                                                                                                 | product-updates                                                       |
| Monetization incl. webshop                                              | GA                                                                                                                                                                                            | overview                                                              |
| pLTV (IAP only, power-curve fit)                                        | **Labs**                                                                                                                                                                                      | `D/.../monetization/pltv`                                             |
| Anomaly detection                                                       | **Labs + Pro** (needs 30 days of data; 14-day Pro trial CTA for Free users)                                                                                                                   | `D/.../analytics-iq/anomaly-detection`                                |
| AI Agent (natural-language Q&A)                                         | **Early Access (Labs)**, available on all plans with message caps (Free 3/user/day or 6/org; AIQ Pro 15/30; PipelineIQ 40/100). The IQ Pro page also lists it as a Pro item, which conflicts. | `D/.../ai-agent/overview`, pricing                                    |
| AI Chatbot                                                              | **Beta** (2026-05-20), free via AI Labs                                                                                                                                                       | product-updates                                                       |
| Resource Center (docs, support, onboarding guides in-app)               | Released 2026-10-07                                                                                                                                                                           | product-updates                                                       |

### SegmentIQ (LiveOps), `D/products-and-features/segment-iq/segment-iq-overview`

| Feature                                                                              | Status                                                                | Notes                                                     |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------- | --------------------------------------------------------- |
| Segments (builder)                                                                   | **"In beta"** on the marketing page. Pricing lists it in all columns. | `D/.../segment-iq/segmentation`                           |
| A/B testing                                                                          | GA (all columns on pricing)                                           | `D/.../ab-testing/*`                                      |
| Remote configs (string or "Enhanced" JSON)                                           | GA                                                                    | `D/.../remote-configs/*`                                  |
| User Analysis: strict-order funnels, path analysis, user lookup, metric distribution | **SegmentIQ Pro**                                                     | IQ Pro page; `D/.../user-analysis/overview-and-use-cases` |

### PipelineIQ (data infrastructure), `D/products-and-features/pipeline-iq/pipeliniq-overview`

All items are **PipelineIQ Pro** (quote-based, "from $499/mo").

| Feature                                                                                                                      | Notes                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Data Warehouse (dedicated BigQuery project per org; access via a Google group)                                               | BigQuery usage is billed at $6.25/TiB. Event tables keep up to 30 days; checkpoint datasets up to 1 year. |
| Data Export (JSON or Parquet to the customer's S3/GCS, at least every 15 min)                                                | `D/.../data-export/overview-and-use-cases`                                                                |
| Metrics API (pre-aggregated KPIs; new data checked hourly)                                                                   | Spec page not fetched                                                                                     |
| Organization API (`organization.gameanalytics.com`, `x-api-key`; list/add studios and games, invite users, change access)    | `D/.../organization-api/overview`                                                                         |
| Game Data Sharing between orgs                                                                                               |                                                                                                           |
| Custom Event Fields (+50)                                                                                                    | High-cardinality payloads, analysed only in the Pipeline                                                  |
| Hosted MCP server (`https://mcp.gameanalytics.com`, OAuth, **read-only**, needs MCP Access or PipelineIQ Pro, otherwise 403) | `D/ai-tools/ga-mcp`                                                                                       |
| Self-hosted MCP (open source; uses a Metrics API key)                                                                        | `D/ai-tools/ga-mcp-self-hosted`                                                                           |

### MarketIQ (market intelligence), `D/products-and-features/marketIQ/marketIQ-overview`

| Feature                                                                                              | Status                                          |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Store Intelligence (downloads, rankings, category trends)                                            | GA / free                                       |
| Ad Insights (160+ networks, 148 countries), creative insights, app comparison, similar audience apps | **MarketIQ Pro** ($499/mo, 10 seats)            |
| Ad Insights API (Download / Creative data)                                                           | Invitation-only, $6k–$16k/yr                    |
| App Update Timeline                                                                                  | Released 2026-08-01                             |
| Roblox coverage                                                                                      | **None.** The overview says "mobile ecosystem". |

### AI Labs, https://www.gameanalytics.com/ai-labs (all **[marketing]**, no technical detail)

| Item                                                       | Status label                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| AI Labs program itself                                     | "beta program"; the page says it "isn't a waitlist"; "no costs attached" |
| Agentic Analyst (proactively explains metric changes)      | "Coming soon"; small invited group                                       |
| Unified API (game data + org management + Ad Insights)     | "In development"                                                         |
| Data Explorer (event-level analysis)                       | "In development"; **prototype** in hands-on sessions with studios        |
| GameAnalytics CLI (SDK setup, catches event/naming errors) | "In development"                                                         |
| MCP Server                                                 | Mentioned only in the meta description                                   |

### Pricing summary (https://www.gameanalytics.com/pricing)

- **Free**: $0, no card, **"no MAU cap"**. Includes dashboards, LiveOps (A/B, remote config, segments), Store Intelligence, and AI Agent (3 messages/day).
- **AnalyticsIQ Pro**: $49/mo, 14-day trial, 40% yearly discount.
- **PipelineIQ Pro**: from $499/mo, quote-based.
- **MarketIQ Pro**: $499/mo, 10 seats.
- **Startup program** (VC-backed studios): 3 months of PipelineIQ Pro free, then 50% off; $1 per 1k MAU above 2M.
- Compliance badges: ISO 27001, SOC 2 Type II, GDPR/ePrivacy, kidSAFE+ COPPA.
- Billing is managed under Organization Settings → Billing → Manage, with Invoices in the right pane (`D/settings-and-billing/billing-and-invoices`). Only Primary Owner and Owner can buy upgrades.

---

## 2. Workflow notes

### Signup and role selection (`D/getting-started/getting-started-guide/create-account`)

1. Open the web tool and choose "create account": Google sign-in or manual.
2. Manual: enter an email, then follow the emailed link to continue.
3. First form: **name, role, reason for signing up**. These are marketing-qualification questions; this "role" is not a permission role. The option lists are **[not verified]**.
4. "Create your Organization" is recommended but skippable. Users who were invited skip it.
5. Click Finish.

### Organization hierarchy, roles and invites (`D/getting-started/understanding-organizations-and-users`, `D/settings-and-billing/user-management`)

- **Organization → Studio → Game**. A Game is the data container, with its own `game_key` and `secret_key`. Docs advise creating separate Games for live, test and legacy builds. Users belong to the org and can be scoped to a Studio or Game, which is how external partners get limited access.
- Recommended order: create the org, invite users, create a studio, create the first game, then send events from the SDK. MarketIQ-only teams need only an org and users.
- **Roles**:
  - **Primary Owner**: billing, users at every level, upgrades, data sharing, event-collection status, org deletion. Changing it requires contacting support.
  - **Owner**: same as Primary Owner, except it cannot delete the org. Owner can be granted only at org level.
  - **Admin** (org, studio or game level): manages users only at studio or game level, adds or removes games and studios, assigns MarketIQ seats, configures PipelineIQ. No billing.
  - **Viewer**: can create and edit dashboards, Explore queries and funnels, and can see game keys. No user or settings changes.
- **Invite**: Settings → Users → Invite → email → role → Send. Up to 20 emails can go in one batch, each with its own role, via "Add to list". The level the invite is sent from (org, studio or game) sets the scope.
- **Remove**: ⋮ → Manage permissions → Remove.
- SSO is not documented.

### Game creation and keys

- The create-game form fields (name, platform, store URL, timezone?) are **[not verified]**. The docs only say each Game has a `game_key` and `secret_key`, and that Viewers can see them.
- Org-level URLs follow the pattern `tool.gameanalytics.com/organization/{orgId}/home/...` (seen in product-update links), for example `/home/portfolio/compare-games` and `/marketIQ/introduction`.

### SDK setup and "waiting for first event"

- Docs flow (`D/getting-started/plan-your-sdk-implementation`): install the SDK, configure keys, track events. The docs tell you to "check the Realtime view early".
- **Verification surface = Realtime → Live Events**. It shows the last 50 events, updates every few seconds, can be paused, filtered by event type, build or user ID (wildcards allowed), toggled between raw JSON and a table, exported and copied. Events appear about 30 s after sending. Realtime also has an **SDK Status** tab with per-SDK-version adoption.
- Roblox specifics: in Studio, events go **only to the sandbox API**. `setEnabledInfoLog(true)` and `setEnabledVerboseLog(true)` print what is sent (`.../game-engine-sdks/roblox/sdk-features`).
- Sandbox: `https://sandbox-api.gameanalytics.com`, with **public shared sandbox keys** published in the docs (`.../api/setup`).
- The **Game Overview** page became the default landing page when switching games (blog, March 2025). It shows SDK integration information and, on its Integration page, daily event and cardinality monitoring with **alerts when limits are breached** (`D/event-tracking-and-integrations/data-retention-and-limits/event-tracking-and-cardinality-limits`).
- A dedicated "waiting for your first event" screen is **[not verified]**. The public docs do not describe one.

### Navigation (org vs game sidebar)

- **Mostly [not verified]**. Evidence I found:
  - Org-level "home" holds the Portfolio (Compare Games, Portfolio view up to 20 titles) and the Resource Center (`/organization/0/home`).
  - Game-level pages are Game Overview, Realtime, Dashboards, Explore, Funnels, Cohorts/Retention/Matrix, Distributions, Health, Monetization/pLTV, Anomaly detection, SegmentIQ (A/B, Remote Configs, Segments, User Analysis), and Settings (General with a "Danger Zone", Users).
  - The game picker can sort by DAU.
  - Settings exist at org, studio and game level, each with its own Users page.
- A public feedback-board post titled "usability decreased drastically" suggests users disliked a navigation redesign. I could not read its content because of the redirect.

### Date pickers and compare

- Explore: date range is a query step. **"Enable Tabs → Compare"** shows up to 3 queries side by side.
- Cohorts and Retention: date picker with presets (last 7 days, last 30 days, custom). Retention allows up to 9 "days ahead" columns.
- Realtime: last 24 h on Free; 7 d vs previous 7 d and a 15-day view on Pro.
- "Compare selected date ranges with previous periods" was listed as **coming soon** in March 2025. Whether it shipped is not confirmed.
- Published embeds offer only Last 7 / Last 30 days and an "Include current day" toggle.
- **All metrics use UTC** days (`D/events-metrics-and-filtering/metrics`). No per-game timezone setting is documented.

### Empty states with explainer and preview

- Documented examples:
  - **Anomaly detection** shows Free users a "Try PRO for free for 14 days" button instead of the setup controls. Its **demo mode** lets them build widgets that are not saved (`D/.../anomaly-detection`).
  - **pLTV** shows "Curve generation unsuccessful" with Apply disabled when there is not enough revenue history.
  - **Cohorts** marks incomplete periods with a pulsating blue dot.
- The general pattern of explainer plus preview on empty pages is **[not verified]** from docs. It needs a look inside the app.

### A/B experiment creation (`D/.../ab-testing/how-to-create-and-manage-ab-tests`, `.../analyzing-ab-test-results`, `.../best-practices-and-faq`)

- **Fields**:
  - Version is chosen first: _Backward-compatible_ (string values up to 2,000 chars, any SDK) or _Enhanced_ (string or JSON up to 100k chars, minimum SDK versions apply).
  - **Name**, **target build**, **enrollment rate %**, optional filters (country, platform, acquisition channel) **or a segment**.
  - **New users only vs existing and new users**.
  - Optional **user cap** of 2k–1M (hard cap 1M).
  - **Variants**: up to 10, each with config key and value; even or custom allocation.
  - **Schedule**: start date, optional end date, or **auto-end when the goal metric reaches confidence**.
  - Start Test.
- **Rules**:
  - A user can be in **only one active experiment at a time**.
  - Players who are offline during their first session are not enrolled.
  - Variant keys **override Remote Config** values for enrolled users.
  - To test on your own device, call `configureUserId` with a new ID.
- **Lifecycle**: Pause enrollment (assigned users keep their variant), Stop (no new assignments; results are frozen at the stop point). A variant can be converted into a Remote Config from the results page.
- **Results view**:
  - Metric table: D1/D3/D7 retention, playtime, sessions, ad revenue, impressions, IAP revenue, ARPU, ARPPU, cumulative revenue, conversion, PUR, and custom metrics.
  - **Bayesian inference** for small samples, **bootstrapping** for larger ones.
  - Outputs **Best Odds** (probability to be best) and **Gain over Control** (shown as a % range).
  - Goal-metric distribution, plus a daily time series per variant.
  - The variant with the highest probability of being best is labelled **"Winner"**.
  - Thresholds and data delay are not documented.

### Segment builder (`D/products-and-features/segment-iq/segmentation`)

- **Conditions** are metrics with a comparator Above, Below or Matches. Available metrics: IAP revenue sum, IAP transaction count, ILRD revenue sum, ILRD impression count, session count, playtime sum, max daily playtime. Each condition can carry **up to 10 metric filters**.
- **Global filters**: country, device, platform, build, acquisition fields.
- **AND/OR groups nest up to 3 levels**, with 10 rows or groups at the root and 5 inside a group.
- **Time window**: one segment period for the whole segment (default 7 days). Duplicating a segment keeps the same day count, ending yesterday.
- A segment is a **snapshot** taken when you press **Process**; to refresh, you duplicate it. Membership is sampled at about 100k users.
- **Limit**: 20 active segments per project. Archived segments still work in A/B tests and Remote Configs.
- **Used in**: Distributions, saved Funnels, A/B targeting and Remote Config targeting.

### Remote config rules and priority (`D/.../remote-configs/how-to-create-remote-configs`, `.../advanced-usage`)

- **Create flow**:
  1. Type: backward-compatible string (up to 2,000 chars) or Enhanced JSON (auto-generated ID and version; each edit bumps the version).
  2. **Key** (16 chars on one page, 15 on another; the docs are inconsistent), value, description (up to 64 chars).
  3. Optional **targeting**: OS, platform, version, country, build, combined with AND/OR, or a segment.
  4. Optional **schedule**: start and/or end. A manual **Stop** button also exists.
  5. Save. Clients pick up the change on their next fetch.
- **Limits**: 50 configs total and 50 active. Stopped or expired configs count until deleted.
- **Priority**: several entries can share a key, and "the system will deliver the one that matches your targeting filters … or A/B test variant". **No documented precedence between two matching configs**, which is a real gap. An A/B variant always beats a Remote Config.
- Turning off or limiting event collection reverts configs to defaults and stops A/B tests (`D/event-tracking-and-integrations/event-collection-settings`).
- Collection API: `POST /remote_configs/v1/init?game_key=…&interval_seconds=…` with a `configs_hash` for conditional fetch. The server returns 201 with new configs, or 200 when the hash is unchanged.

### Dashboards (`D/.../dashboards/overview`)

- **8 predefined dashboards**: Overview, Engagement, Progression, Monetization (IAP), Ad Impressions (ILRD), Ad activity, Resource, Health.
- **Custom dashboards**: Create → name and description → **+ Widget**. A widget is an Explore query, so there is no separate widget builder → Done → Save → sharing settings.
- **Sharing**: this game only or all games (Pro); private or all workspace users.
- **Publish**: read-only embed with its own title and period, "Powered by GA" branding, Admin roles only.
- **Scheduled Reports** (Pro): email delivery daily, weekly or monthly.
- V3 dashboards added widget zoom and dashboard filters (March 2025).

### Explore, funnels, cohorts and other analysis tools

- **Explore**: pick a predefined metric or build one from an event category plus an aggregation (count, unique users or sessions, per-user means; sum or mean of amount). Filters are AND across types, OR within a type, with exclude; nesting is supported. **Group By** goes on the X axis and **Split** on the Y axis. Up to 1,000 values each, or 50 when both are used. Queries save as Views or as dashboard widgets. Results export to CSV with a choice of delimiter.
- **Funnels**: Standard (Design, Resource, Progression events) or Progression-only (adds Complete/Start and Fail/Complete ratios). Steps are **any-order** (strict order needs SegmentIQ Pro). Press Process, then filter. Output shows conversion, churn, biggest drop, per-step values; toggle between counts and %; CSV export.
- **Cohorts**: install period × return period grid (daily or weekly cohorts) over 40+ metrics, standard or cumulative (cumulative revenue = LTV). Heatmap shading, a totals or means footer, CSV export.
- **Retention**: custom **start trigger** (default First Session; can be any Resource, Progression, Design or Business event) and **return trigger**. The chart is titled "User Return Rate" when a custom start is used.
- **Engagement Matrix**: breadth (% of users who triggered the event) against frequency (count, unique users or mean per user), one point per event. Quadrants read as core, tried-but-not-adopted, and niche-but-sticky.
- **Distributions**: histogram of the % of users per bucket for playtime, revenue, ad count and similar.
- **Health**: errors per user, error users, FPS distribution (1-second samples; the "Experience" figure is the 30-day median), device and app memory %, boot time.

### Exports and API

- **Free**: CSV export from Explore, Funnels and Cohorts, and export of Realtime live events.
- **Pro**: Data Export (JSON or Parquet to S3/GCS, 15-min cadence), BigQuery warehouse, Metrics API, Organization API (`x-api-key`), and MCP.
- The hosted **MCP** server exposes these tools: `get_games`, `get_studios`, `get_dimensions`, `get_dimension_values`, `get_interval`, `get_supported_metrics`, `query_metric`, `query_retention`, `query_cumulative` (`D/ai-tools/ga-mcp`).
- The **Documentation MCP** at `https://mcp.docs.gameanalytics.com` needs no login (product update 2026-06-18). It is positioned as "let a coding agent instrument your SDK".

---

## 3. Event schema model

The source is the Collection API schema (`D/event-tracking-and-integrations/sdks-and-collection-api/api/event-types`) plus the per-type pages under `D/events-metrics-and-filtering/event-types/*`.

**Transport**:

- `POST https://api.gameanalytics.com/v2/<game_key>/events`. The body is a **JSON array** (always a list), optionally gzipped, up to 1 MB. 1–2 MB returns 413; anything larger closes the connection.
- `Authorization` header = base64(HMAC-SHA256(body, secret_key)). The docs are ambiguous about whether the HMAC covers the raw body or the gzipped bytes.
- Invalid events in a batch get a **400 while valid events in the same batch are still kept**. 401 means bad keys or HMAC. On 413, split and requeue. Do not resend after a 400.
- The SDK flushes every **8 s** on Roblox (the REST docs suggest about 20 s), and queues events offline with a capped cache.
- `POST /v2/<game_key>/init` returns `server_ts`, configs and any A/B assignment.

**Shared ("default annotation") fields on every event**:

- **Required**: `v`=2, `user_id`, `sdk_version` (regex, e.g. `rest api v2`), `os_version` (regex), `manufacturer` (≤64), `device` (≤64), `platform` (enum incl. `server`), `session_id` (lowercase UUID), `session_num` (≥1).
- **Optional**: `client_ts` (10–11-digit unix seconds), `custom_01..03` (≤32), `build` (≤32), `engine_version`, `connection_type`, and ad/device IDs.

**Categories (field `category`)**:

| Category               | Required fields                                                                                                                                                                                                     | Format rules                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`                 | (session start)                                                                                                                                                                                                     | none                                                                                                                                                                                     |
| `session_end`          | `length` (s, 0–172800)                                                                                                                                                                                              | none                                                                                                                                                                                     |
| `business`             | `event_id` = `itemType:itemId`, `amount` (int, **cents**), `currency` (`^[A-Z]{3}$`), `transaction_num` (≥0)                                                                                                        | `cart_type` ≤32 optional; `receipt_info{receipt, store: apple\|google_play\|unknown, signature}`. Each segment matches `[A-Za-z0-9 \-_.()!?]{1,64}`. Docs pages say item fields are ≤64. |
| `resource`             | `event_id` = `(Sink\|Source):currency:itemType:itemId`, `amount` (number)                                                                                                                                           | Currency is letters only, `[A-Za-z]{1,64}`. Currencies (≤50 in the API docs, 20 in SDK whitelists) and item types (≤20) **must be pre-declared** in the SDK.                             |
| `progression`          | `event_id` = `(Start\|Fail\|Complete):p01[:p02[:p03]]`                                                                                                                                                              | `attempt_num` and `score` (int) optional, meant for Fail/Complete. Tiers must be used in order.                                                                                          |
| `design`               | `event_id` = 1–5 colon-separated parts                                                                                                                                                                              | `value` (number) optional. Each part is ≤64 chars in the API (≤32 in the Roblox docs).                                                                                                   |
| `error`                | `severity` ∈ debug\|info\|warning\|error\|critical, `message` (≤8192)                                                                                                                                               | "Do not send more than 10 error events per game launch".                                                                                                                                 |
| `ads`                  | `ad_sdk_name` (lowercase, no spaces or underscores), `ad_placement` (≤64), `ad_type` ∈ video\|rewarded_video\|playable\|interstitial\|offer_wall\|banner, `ad_action` ∈ clicked\|show\|failed_show\|reward_received | Optional: `ad_fail_show_reason` enum, `ad_duration` (ms), `ad_first` (bool).                                                                                                             |
| `impression`           | Automatic, from mediation SDKs (ILRD)                                                                                                                                                                               | Schema not public on the pages read.                                                                                                                                                     |
| performance / sdk_init | Automatic (FPS, memory, boot time)                                                                                                                                                                                  | Schema not public.                                                                                                                                                                       |

**Cardinality and limits** (`.../event-tracking-and-cardinality-limits`, `.../custom-dimensions`):

- **Daily unique event-ID caps**: Design 15,000, Progression 8,000, Resource 4,000. Over the cap, IDs are stored as **`null`** in the UI and the Metrics API, but are kept intact in Export and Warehouse (since 2025-10-01).
- **500 events per active user per day**.
- **3 custom dimensions**: 20 whitelisted values in the SDK, 100 accepted by the server. Values persist across sessions.
- The Roblox docs warn that games sending too many unique dimension values **"will be blocked"**.

**Retention by data age** (`.../data-retention-practices`): full detail for about 1 month. Then features degrade progressively:

- Error stack traces disappear after 1 month.
- Performance and SDK-init data disappear after 1–3 months.
- Design and progression events disappear after 3–12 months.
- Resource item filters are lost after 3 months.
- Business events keep only totals after 12 months.

**Event collection controls** (Game Settings → General → Danger Zone, Owner roles only): collect all, collect session events only, disable collection, or **filter** (up to 4 filters on build, SDK version or category plus dimension, with `*` wildcards, case-sensitive). Dropped events are unrecoverable.

### Roblox SDK specifics (`.../game-engine-sdks/roblox`, `/event-tracking`, `/game-ops`, `/sdk-features`)

- **Install**: Toolbox model, Rojo from GitHub, or `wally install gameanalytics`. Requires HttpService to be enabled.
- **Init is server-only**: `GameAnalytics:initServer(gameKey, secretKey)`. **The secret key therefore lives in server scripts in the place file.**
- **Configure before init**: `configureBuild`, `configureAvailableCustomDimensions01-03`, `configureAvailableResourceCurrencies`, `configureAvailableResourceItemTypes`, `configureAvailableGamepasses`. Each list holds at most 20 values.
- **All event calls run on the server and take `Player.UserId` first**, e.g. `addDesignEvent(userId, {eventId, value})`. Clients must go through a RemoteEvent, which GA leaves to the developer.
- **Robux**:
  - `addBusinessEvent` takes `amount` in Robux. The SDK converts it to USD cents with `(Robux × 0.7) × 0.35` (a 30% platform cut, then a DevEx-style rate).
  - With `automaticSendBusinessEvents=true` (the default), the SDK listens to `PromptGamePassPurchaseFinished`.
  - Developer products need `GameAnalytics:ProcessReceiptCallback(info)` called inside the developer's own `ProcessReceipt`.
  - `cartType` allows 10 unique values.
- **Sessions**: one per player join to leave. Use `addGameAnalyticsTeleportData` before teleports so sessions survive place hops. `OnPlayerReadyEvent` and `isPlayerReady(userId)` signal when a player is ready.
- **Remote config and A/B**: `isRemoteConfigsReady(userId)` and `getRemoteConfigsValueAsString(userId, {key, defaultValue})` on the server. Clients get configs through the `GameAnalyticsRemoteConfigs` RemoteEvent in ReplicatedStorage.
- **Consent**: `setEnabledEventSubmission(false)`; remote configs still arrive.
- Studio sessions go to the sandbox.
- The Roblox SDK pages contain typos (`ReplicationStorage`, `StarerPlayerScripts`). This is a minor signal that the Roblox SDK is a lower priority for them.

---

## 4. Published metric definitions (`D/events-metrics-and-filtering/metrics`)

All metrics use **UTC days and hours**. Day-N metrics run from D1 to D90.

- **DAU**: unique users per (UTC) day.
- **WAU / MAU**: two variants each. Calendar (per calendar week or month) and rolling (last 7 or 30 days, reported daily).
- **New users**: unique users seen for the first time (first event) that day.
- **Retention**: % of users who installed on day X and **returned on exactly day X+N**. It is strict: other days are ignored. Default lines are D1–D7 and D14. In the Retention tool, custom start and return triggers produce a "User Return Rate".
- **DAU/MAU**: % of rolling-30-day users active today. This is stickiness, though GA does not use that word.
- **ARPDAU (legacy)**: IAP revenue / DAU, replaced by **ARPU**, which is IAP revenue divided by all active users in the period.
- **ARPPU**: IAP revenue / users who paid at least once in the period.
- **Conversion rate**: % of DAU who made a purchase that day. Related definitions:
  - **Paying users**: at least one business event.
  - **Converted**: became paying at any point since install.
  - **Converting**: became paying within the period.
- **Sessions**: separate counts of session starts and session ends.
- **Session length**: mean length per session_end.
- **Playtime per user**: mean of session_end length per user.
- **Cumulative playtime / revenue per user**: by day since install. Cumulative revenue is effectively LTV.
- **pLTV**: power-curve fit (a·x^b) to cumulative IAP revenue per user. The curve window is 7–28 days, it is editable, and it is a Labs feature.
- **"Unique" metrics** are flagged as more expensive and come with filter and option limits.

---

## 5. What to copy vs what to do differently for Roblox

**Copy**

1. **The event taxonomy** (design / business / resource / progression / error), the colon-hierarchical `event_id`, and the separate numeric `value` field. Developers already know it, and mirroring it makes migrating from GA nearly free. Publish strict regexes like theirs and return **per-event 400 errors while accepting the rest of the batch**.
2. **Pre-declared currencies and item types and published daily cardinality caps**, plus an in-product cardinality alert. Do **not** copy silently nulling IDs over the cap. Surface the event IDs that went over in the UI instead.
3. **Live Events as the integration check**: last N events, pause, filter by user or build, raw JSON view. Add an explicit "waiting for first event" state with a live poll, which GA does not appear to document.
4. **Predefined dashboards plus "a widget is a saved Explore query"**. This gives one query engine for everything, with Group By and Split and published value limits.
5. **Custom retention start and return triggers** and the **cohort grid with an in-progress marker**. These are cheap to build and well loved.
6. **A/B test design**: enrollment %, new vs existing users, segment targeting, variant keys that override remote config, Bayesian "probability to be best" with gain over control, and auto-stop at confidence.
7. **Remote config with string vs JSON, versioned edits, schedule plus manual stop, and `configs_hash` conditional fetch**.
8. **Role model** of Owner / Admin / Viewer, scopable to studio or game, with 20-at-once invites. Map it onto our `authorize()` actions. Roles stay human-only, per CLAUDE.md rule 2.
9. **Docs MCP plus a read-only data MCP**. Their tool list (`get_dimensions`, `query_metric`, `query_retention`, …) is a good minimal surface for our assistant package.

**Do differently for Roblox** 10. **Never put a secret key in the place file.** GA's Roblox SDK calls `initServer(gameKey, secretKey)` from server scripts. Use a per-experience ingest token that is scoped to write events only, can be rotated in our UI, and is ideally bound to the universe ID. Treat events as untrusted, since anyone with a copy of the place can replay them. 11. **Robux-native money**. GA turns Robux into USD cents with a fixed `0.7 × 0.35` formula, which is lossy and opaque. Store **Robux as the primary unit**, keep the developer product or game pass ID (as `itemId`), and show USD estimates as clearly labelled derived values. Reconcile against Roblox's own data (`developer-product:read`, `game-pass:read`, Analytics Query API) where possible. 12. **Roblox identity and session model**: the user ID is the Roblox `UserId`; sessions cross places through `TeleportService`; there is server-authoritative `ProcessReceipt`. Build the client-to-server RemoteEvent bridge ourselves, with rate limits, instead of leaving it to every developer. Also add **universe / place / server (JobId) / PlaceVersion** as first-class dimensions; GA has only `build` plus 3 custom dimensions. 13. **Join with Roblox's own analytics**. Combine SDK events with Analytics Query API metrics (ClientCrashRate15m by PlaceVersion, MemoryUsageAvg, ServerFrameRateAvg, PeakConcurrentPlayers). GA's Health relies only on its SDK. Respect Roblox's 28-day retention and the data-point status (`Valid | Projected | NotStatisticallySignificant`) in the UI. 14. **Per-experience timezone (or explicit UTC labelling) and a real compare-to-previous-period.** GA is UTC-only, and period compare was "coming soon" in 2025. The Roblox audience is heavily US/EU teens with evening peaks, so hourly data should not be paywalled the way GA paywalls it. 15. **Deterministic remote-config precedence.** GA does not document what happens when two targeted configs match the same key. Give rules an explicit priority order with a "which rule served this player" debugger. Also allow players in more than one experiment through mutually exclusive layers; GA's one-experiment-per-user rule slows small Roblox games down. 16. **Segments that refresh**. GA segments are point-in-time snapshots sampled at about 100k users, and are "in beta". Make them live or scheduled and usable as dashboard filters. Unlike GA, allow **event conditions** (e.g. "completed tutorial"). 17. **Human-approved LiveOps writes**. Any change to remote configs or experiments that affects production players should go through our approval flow and audit log (CLAUDE.md rules 6 and 8). GA's MCP is read-only; ours should be too, with write actions only through approvals. 18. **Pricing posture**. GA's Free tier has "no MAU cap" and includes A/B, remote config and segments; the paywall sits on raw data, hourly granularity, FPS/memory and anomaly detection. A Roblox competitor must match a generous free core. The gap to differentiate on is Roblox-specific health and economy, plus guardian/AI review, not basic dashboards.

**Honesty notes**

- AI Labs, the Agentic Analyst, the Unified API, Data Explorer, the CLI, and the Roblox solution page are marketing with no technical detail.
- The Roblox page includes a lorem-ipsum testimonial and an unverifiable claim of "thousands of Roblox creators".
- The pricing feature table's column-to-plan mapping was inferred.
- In-app screens (signup role options, game-creation form, sidebar layout, empty states) were not observed directly and need a signed-in walkthrough to confirm.
