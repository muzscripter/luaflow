# 06 — Roblox and Claude integration capability matrix

Status: verified against official documentation on **2026-10-26**. Every row cites its source page.
Re-verify before building on any row marked Beta or Experimental; Roblox labels change.

Legend:

- **Verified**: read on the official page on the date above.
- **Unverified**: implied or inferred, not confirmed. Do not build production features on it.
- **Unsupported**: no documented, supported path. LuaFlow must not fake it.

LuaFlow policy that follows from this matrix:

1. LuaFlow never uses `.ROBLOSECURITY` cookie authentication. Roblox marks it "not recommended / do not use in production", and the product spec forbids collecting session cookies. Any endpoint that lists Cookie as its only auth method is **Unsupported** for LuaFlow, whatever it returns.
2. Every Roblox adapter declares the exact scopes it needs. Capability discovery (below) compares those with what the connection actually grants and records the result. A feature whose scope is missing shows as "not available on this connection", never as empty data.
3. Beta endpoints are allowed behind adapters with contract tests and a kill switch. Experimental endpoints are not used in the MVP.

## 1. Roblox authentication

| Capability | Status | Details | Source |
|---|---|---|---|
| OAuth 2.0 authorization code flow | Verified, **Beta** | `GET https://apis.roblox.com/oauth/v1/authorize`, `POST .../oauth/v1/token`. Roblox labels OAuth 2.0 a beta feature that may change. | [OAuth 2.0 reference](https://create.roblox.com/docs/cloud/auth/oauth2-reference) |
| PKCE | Verified | `code_challenge` + `code_challenge_method`; the page names `S256`. Usable by confidential clients too. LuaFlow always sends PKCE S256. | same |
| `state` / `nonce` | Verified | Both optional per Roblox. LuaFlow always sends both and validates both. | same |
| OIDC identity | Verified | Scopes `openid` and `profile` (`profile` requires `openid`). Discovery at `https://apis.roblox.com/oauth/.well-known/openid-configuration`, JWKS at `https://apis.roblox.com/oauth/v1/certs`, userinfo at `/oauth/v1/userinfo`. `sub` is the stable user id; usernames and display names change. | [OAuth 2.0 reference](https://create.roblox.com/docs/cloud/auth/oauth2-reference), [registration](https://create.roblox.com/docs/cloud/auth/oauth2-registration) |
| Token lifetimes | Verified | Auth code 1 minute single use; access token 15 minutes; refresh token 90 days and **single use** (each refresh returns a new refresh token). ID token lifetime not stated. | OAuth 2.0 reference |
| Token revoke / introspect / resources | Verified | `POST /oauth/v1/token/revoke` (takes a refresh token), `/token/introspect` (stateless, can report a revoked token as valid), `/token/resources` (stateful list of granted resources; use this for capability discovery). | OAuth 2.0 reference |
| Client authentication | Verified | HTTP Basic or `client_id`/`client_secret` in body. The docs only show confidential clients. LuaFlow is a confidential client (secret held server-side only). | OAuth 2.0 reference |
| App limits | Verified | New apps are private, limited to **10 unique users** until review. Review needs a ≤1 minute public demo video and scope justification. All scopes must fall under one app category. Roblox does not approve scopes for planned future features. Up to 10 redirect URLs, ≤256 chars. Registering requires an ID-verified account. | [OAuth 2.0 registration](https://create.roblox.com/docs/cloud/auth/oauth2-registration), [overview](https://create.roblox.com/docs/cloud/auth/oauth2-overview) |
| Scope changes | Verified | Adding scopes requires users to reauthorize; old tokens stay limited to old scopes. | registration |
| API keys | Verified | User-owned keys, sent as `x-api-key`. Optional CIDR IP allow-list and expiry. Some scopes can be restricted per experience, not all. **Keys auto-expire after 60 days unused.** States: disabled, expired, auto-expired, revoked (group), moderated. | [Manage API keys](https://create.roblox.com/docs/cloud/auth/api-keys) |
| API key introspection | Verified (path relative) | `POST api-keys/v1/introspect` with the key in the body returns name, scopes, enabled/expired status, expiry, IP usability. Exact host to confirm on first implementation (expected `apis.roblox.com`). | Manage API keys |

Consequences for LuaFlow:

- Roblox OAuth is the preferred connection method, but its 10-user cap before review means **the MVP must also support scoped API keys**, and the product cannot reach paying customers on OAuth alone until the app passes review. That review is a launch-critical, non-engineering task (owner: muz).
- Refresh tokens are single use. A refresh must be serialized per connection (row lock or Redis lock) or two workers will burn the token and lose the connection.
- API keys auto-expire after 60 days without use. Scheduled audits keep keys alive, but the UI must show "expiring/expired" states from introspection and never show stale data as current.
- LuaFlow asks users to restrict keys to the specific experience and, where they can, to LuaFlow's egress IPs. Production workers need static egress IPs for this.

## 2. Roblox data sources (read-only MVP)

All base URLs `https://apis.roblox.com` unless noted.

| LuaFlow need | Endpoint | Scope | Auth | Status | Source |
|---|---|---|---|---|---|
| Universe (experience) info | `GET /cloud/v2/universes/{universe_id}` | none listed | API key, OAuth | Verified, Stable | [Universes](https://create.roblox.com/docs/cloud/reference/features/universes) |
| Place info | `GET /cloud/v2/universes/{universe_id}/places/{place_id}` | none listed | API key, OAuth | Verified, Stable | [Places](https://create.roblox.com/docs/cloud/reference/features/places) |
| List places of a universe | `GET develop.roblox.com/v1/universes/{universeId}/places` | none listed | not stated | Experimental, auth unclear | Places |
| List the user's experiences | `games.roblox.com /v2/users/{userId}/games`, `develop /v1/user/universes` | — | Cookie only | **Unsupported** | Universes |
| Discover which universes a connection can reach | `POST /oauth/v1/token/resources` (OAuth) | — | OAuth | Verified | OAuth 2.0 reference |
| Developer products: list | `GET /developer-products/v2/universes/{universeId}/developer-products/creator` | `developer-product:read` | API key, OAuth | Verified, **Beta** | [Developer products](https://create.roblox.com/docs/cloud/reference/features/developer-products) |
| Developer product: get | `GET .../developer-products/{productId}/creator` | `developer-product:read` | API key, OAuth | Verified, Beta | same |
| Developer product fields | `productId, name, description, iconImageAssetId, universeId, isForSale, storePageEnabled, priceInformation, isImmutable, createdTimestamp, updatedTimestamp, isManagedPricingEnabled`. `priceInformation` is typed `any`; parse defensively and store raw for audit. | | | Verified | same |
| Game passes: list | `GET /game-passes/v1/universes/{universeId}/game-passes/creator` | `game-pass:read` | API key, OAuth | Verified, Beta | [Game passes](https://create.roblox.com/docs/cloud/reference/features/game-passes) |
| Game pass: get | `GET .../game-passes/{gamePassId}/creator` | `game-pass:read` | API key, OAuth | Verified, Beta | same |
| Write products / passes / prices | `POST`/`PATCH` on the above | `developer-product:write`, `game-pass:write` | API key, OAuth | Verified, Beta | **Out of MVP scope.** Never requested by the MVP. Later only behind explicit human approval. |
| Analytics metrics | `POST /analytics-query-api/v1/universes/{universeId}/metrics`, poll `GET .../operations/metrics/{operationId}` | `universe.analytics:read` | API key, OAuth | Verified, **Beta** | [Analytics](https://create.roblox.com/docs/cloud/reference/features/analytics), [guide](https://create.roblox.com/docs/cloud/guides/analytics) |
| Analytics dimension values | `POST .../dimension-values`, poll `.../operations/dimension-values/{operationId}` | `universe.analytics:read` | API key, OAuth | Verified, Beta | same |
| Analytics semantics | `startTime` inclusive, `endTime` exclusive, UTC buckets. 4 years of history for standard metrics, 28 days for performance. Long queries return `202` with an operation to poll. Data points carry `Valid`, `Projected` or `NotStatisticallySignificant`. 429 code 3000 = data point budget exceeded. | | | Verified | guide |
| Metrics available | Retention: `ForwardD1/D7/D30Retention`, `Daily/WeeklyCohortRetention`, `DauMauStickiness`. Engagement: `DailyActiveUsers`, `MonthlyActiveUsers`, `AveragePlayTimeMinutesPerDAU`, `AverageSessionLengthMinutes`, `TotalPlayTimeHours`, `Visits`. Monetization: `DailyRevenue`, `AverageRevenuePerUser`, `AverageRevenuePerPayingUser`, `PayingUsers`, `PayingUsersCVR`, `ItemMonetizationRevenue` (dimensions `ProductKey`, `ProductType`). Acquisition and performance metrics also exist. | | | Verified | [Supported metrics](https://create.roblox.com/docs/cloud/guides/analytics/metrics) |
| Per-product revenue | Only via `ItemMonetizationRevenue` broken down by `ProductKey`/`ProductType`. The mapping from `ProductKey` to a developer product id is **Unverified**; confirm with real data before showing per-product revenue. | | | Partly verified | Supported metrics |
| Sales report download | `economy.roblox.com /v2/sales/sales-report-download` | — | Cookie | **Unsupported** | Universes |
| Place version history | `/place-version-history-api/v1/{placeId}/history` | `universe.place:read` | API key, Cookie | Experimental | Places. Not used in MVP. |
| Read instance tree / script source | `GET /cloud/v2/universes/{u}/places/{p}/instances/{instance_id}` and `:listChildren` | `universe.place.instance:read` | **API key only** | Beta | Places. Response ≤500,000 bytes. Whether Script `Source` is returned is **Unverified** (the update docs mention writing `source`). Spike required before the source-audit feature depends on it. |
| Download a place file | none | — | — | **Unsupported** | Places. Only upload (publish) is documented. |
| Luau execution in a place | `POST /cloud/v2/universes/{u}/places/{p}[/versions/{v}]/luau-execution-session-tasks` | `universe.place.luau-execution-session:write` | API key | Verified, Stable | [Luau execution](https://create.roblox.com/docs/cloud/reference/features/luau-execution). 5 tasks/min, 5 min timeout, 10 concurrent per place. Data model changes are not persisted, but a script can call `SavePlaceAsync`. That makes this a **write-class capability** in LuaFlow's policy engine even when used for reading. Not in MVP. |
| Universe secrets | `/cloud/v2/universes/{u}/secrets` | `universe.secret:*` | API key, OAuth | Beta | Never requested. |
| Webhooks (subscriptions, refunds, right-to-erasure) | Inbound to LuaFlow | — | `roblox-signature: t=<ts>,v1=<sig>`; HMAC-SHA256 of `t + "." + rawBody`, Base64. Docs suggest ≤10 min freshness; sample uses 300 s. | Verified | [Webhook notifications](https://create.roblox.com/docs/cloud/webhooks/webhook-notifications). LuaFlow uses a 300 s window plus a nonce store. Right-to-erasure events matter for GDPR compliance in later phases. |

### Source code access for Guardian audits

There is no documented API to download a place's scripts in bulk. MVP Guardian therefore works from three sources, in this order:

1. **Configuration audits** (verified APIs): product and pass configuration, for-sale state, managed pricing flags, duplicate names, missing icons, products that exist but never appear in `ItemMonetizationRevenue`.
2. **Uploaded source**: a Rojo project or `.rbxlx` file uploaded by the user, parsed server-side in a sandboxed worker. This works today and needs no Roblox scope.
3. **Studio companion (post-MVP)**: Roblox Studio MCP on the user's machine, reached through the Tauri companion.

The Open Cloud instance API is a candidate fourth source after a spike confirms it returns script source.

### Competitor and public data

- Public pricing of other experiences: the only documented listing endpoints are Cookie-only (`games.roblox.com`). **Unsupported** for LuaFlow. Economy benchmarking in the MVP is limited to the customer's own experiences.
- Roblox offers `Benchmarks` in the analytics guides (`/cloud/guides/analytics/benchmarks`). Not yet read in detail; **Unverified** whether it exposes genre benchmarks through the API. Spike in Phase 5.
- Competitor revenue, retention or conversion: never available. The UI must say so rather than estimate.

## 3. Roblox Studio MCP

| Item | Status | Details | Source |
|---|---|---|---|
| Server | Verified | Built into Roblox Studio. Enabled in Studio: Assistant → … → Manage MCP Servers → Enable Studio as MCP server. | [Studio MCP](https://create.roblox.com/docs/studio/mcp) |
| Transport | Verified | **stdio only**, local process (`mcp.bat` on Windows, `StudioMCP` inside the app on macOS). Studio must be open. | same |
| Tools | Verified | Scripts: `script_read`, `multi_edit`, `script_search` (10 results), `script_grep` (50 matches). Data model: `search_game_tree`, `inspect_instance`, `subagent`. Luau: `execute_luau`. Playtest: `get_studio_state`, `start_stop_play`, `get_console_output`, `screen_capture`. Input: `character_navigation`, `user_keyboard_input`, `user_mouse_input`. Assets: `generate_*`, `search_asset`, `insert_asset`, `upload_image`, `store_image`, `wait_job_finished`. Docs: `http_get`, `skill`. Sessions: `list_roblox_studios`. Every call takes `studio_id`. | same |
| Security | Verified | Roblox warns that MCP clients can read and modify content in open places. No other access controls are documented. | same |

Consequences: the cloud backend can never reach Studio MCP directly. The Tauri companion runs the stdio client locally, holds a per-device credential, receives signed, policy-approved tool requests from the backend over an outbound connection, and enforces a local allow-list (read tools by default; `multi_edit`, `execute_luau`, `insert_asset`, input tools only with an approved, scoped request). Tool output is untrusted input. This is Phase 7+, not MVP.

## 4. Claude (Anthropic)

| Capability | Status | Details | Source |
|---|---|---|---|
| Messages API, TypeScript SDK | Verified | `@anthropic-ai/sdk` (1.3.0 on npm today). Default model `claude-opus-5-5`; `claude-sonnet-5-5` and `claude-haiku-5-5` for cheaper sub-tasks when chosen by policy. | Anthropic SDK reference (claude-api skill, cached 2026-10-06) |
| Adaptive thinking and effort | Verified | `thinking: {type: "adaptive"}`; `output_config.effort` (`low`..`max`; default `medium` on Opus 5.5). `budget_tokens` and disabling thinking return 400 on Opus 5.5. | same |
| Tool use | Verified | Client tools with JSON schema and `strict: true`. Forced `tool_choice` (`any`/`tool`) returns 400 on Opus 5.5 / Sonnet 5.5; use `auto` + instructions. Parallel tool calls on by default. | same |
| Structured outputs | Verified | `output_config: {format: ...}`, `client.messages.parse()`. Used for plans, findings and recommendations so outputs are schema-validated. | same |
| Refusal handling | Verified | `stop_reason: "refusal"` with `stop_details`; server-side `fallbacks` (beta). Agent runner must handle it as a terminal step state. | same |
| Prompt caching | Verified | Prefix caching with `cache_control`; stable system prompt + tool list first. | same |
| Task budgets | Verified, Beta | `output_config.task_budget` with beta `task-budgets-2026-03-13`; advisory. LuaFlow also enforces hard budgets itself. | same |
| MCP connector (API-side) | Verified, Beta | `mcp_servers` + `mcp_toolset` with beta `mcp-client-2025-11-20`. **Not used**: it lets the model call remote MCP tools without passing through LuaFlow's policy engine. | same |
| Claude Agent SDK | Verified | `@anthropic-ai/claude-agent-sdk` (0.3.310). Claude Code as a library: built-in file/bash tools, hooks, permissions, MCP, sessions. Third-party products must use API-key auth, not claude.ai login. | [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk) |
| Managed Agents | Verified, Beta | Anthropic-hosted loop and sandbox. Not chosen for MVP (see ADR-0006). | claude-api skill |

Decision (ADR-0006): server-side agent runs use the **Messages API with a LuaFlow-owned step loop**. Every tool call the model proposes is a request that the LuaFlow policy engine evaluates before anything runs. The Agent SDK is reserved for the future desktop companion, where its file tools operate on an isolated working copy and its permission hooks call back into the same policy engine.

## 5. Billing (Stripe)

Stripe is the billing provider. Webhooks verified with the official `stripe` SDK (`stripe.webhooks.constructEvent` against the raw body and signing secret), events de-duplicated by event id. Detailed verification happens when billing is built (Phase 6); no Stripe calls exist before then.

## 6. Open spikes (must close before the dependent feature ships)

| Spike | Blocks | Phase |
|---|---|---|
| Does the instance API return Script `Source`? With which scope and size limits? | Cloud source audits without uploads | 4 |
| `ProductKey` → developer product id / game pass id mapping in `ItemMonetizationRevenue` | Per-product revenue, Economy | 5 |
| Exact host for `api-keys/v1/introspect` and its response schema | API-key capability discovery | 2 |
| `token/resources` response shape for universe-scoped grants | OAuth capability discovery | 2 |
| Analytics benchmarks API availability | Genre comparison | 5 |
| Roblox OAuth app review timeline and category choice | Onboarding beyond 10 users | before beta launch |
