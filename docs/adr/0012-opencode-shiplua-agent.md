# shipLua agent based on OpenCode

Status: proposed; design-only PR for item 3, before implementation.

## Decision and upstream

Use OpenCode's existing agent runtime, terminal UI, tools, permissions and session
engine. Brand the product **shipLua**. Do not extend #122's custom agent loop into
a second agent runtime. Keep its working bridge, MCP tools and billing meter.

The requested `github.com/sst/opencode` now redirects to
[`anomalyco/opencode`](https://github.com/anomalyco/opencode). Initial inspection
used commit `28a3974efc7a764e0317f205e21bfffca8b08e10`; its CLI package declares
version `2.2.0`, MIT, and builds with Bun. This is a source candidate, not an
approved production release. Pin the reviewed release/commit and artifact hashes
in the implementation; never download or execute `latest` at runtime. Preserve
OpenCode's MIT notice (copied to `third_party/licenses/opencode-MIT.txt`) and
transitive notices in every distributed artifact and `shiplua --licenses`.

## Runtime and integrations

`shiplua` starts the branded OpenCode TUI; `shiplua chat` remains an alias.
Dispatch `shiplua bridge` and `shiplua mcp` before launching OpenCode. Existing
Codex, Claude Code and Cursor configurations continue to use `shiplua mcp`.
Keep SDK/funnel setup and update commands. Make the Windows download/run flow
from item 1 install versioned artifacts for this runtime.

Generate an isolated shipLua OpenCode profile, with a default shipLua credits
provider and preconfigured local MCP server (`shiplua mcp`). Upstream supports
`OPENCODE_CONFIG_CONTENT`; validate the generated configuration against the pinned
upstream schema. Use the existing server MCP tools for funnels/stats and local
bridge tools for Studio. OpenCode handles Luau file edits in Rojo/Argon projects;
bridge tools handle live Studio changes. Preserve existing diff approval, undo,
purchase-code approvals, and the rule against claiming an unapplied change.
Default session sharing to disabled; preserve explicit permission prompts.

The TUI shows the configured plan/model, plan/progress, tool calls, file/Studio
diffs and actual credits per completed turn. Badge providers as **shipLua credits**
or **Own key**. Implement `/model`, `/keys`, `/sessions`, `/resume`, `/usage` by
adapting OpenCode's existing commands; do not build another loop. Own keys stay
in the local credential store and go directly to the selected provider. Never
sync keys, provider credentials, device tokens, bridge codes or environment dumps.

## Authentication and metered provider

Use a device authorization flow: print a verification link and short user code;
never auto-open a browser. Poll with a separate high-entropy device secret.
Approval requires a signed-in browser session, explicit confirmation of device
and studio, CSRF protection, a short expiry, bounded polling and single-use
exchange. Store hashed device credentials server-side and persisted session tokens
in the OS credential store (permission-restricted fallback). Revoke independently
from browser sessions. Reuse the existing signup/auth routes.

The default provider targets a new compatible endpoint on the shipLua API. It
authenticates the device, derives studio membership/plan server-side, validates
the requested model/tools and reserves credits before forwarding to a fixed
provider origin. Provider API keys stay on the server. Use the existing token
rate table and credit settlement; release unused holds on errors/cancellation.
Settle streaming calls from provider-reported usage even if the client disconnects;
use idempotency keys to prevent replay charges. No successful unmetered fallback.
At zero credits, offer upgrade or an own-key provider; other tools keep working.

## One session model across three clients

The plugin becomes another client of the same OpenCode runtime through the
authenticated local bridge; retain its current working assistant during migration.
It displays the same session/tool events and approvals, rather than running a
parallel custom agent. An authenticated, loopback-only adapter validates the bridge
code and rejects browser-origin calls. Never expose a local agent server publicly.

Persist sessions locally and sync permission-filtered transcript/tool/status events
to shipLua under a stable session id. Use monotonic sequence numbers, idempotent
uploads and optimistic ownership leases: only one client executes a session at a
time. Other clients subscribe live and may request a handoff/resume. On reconnect,
fetch from the last acknowledged event, not by replaying tool execution. Keep raw
provider payloads and credentials out of synced events; preserve source redaction,
tenant isolation, member permissions, deletion and plan history limits.

Item 4 consumes this model: dashboard/plugin list Studios with game/thumbnail,
MCP tools and CLI devices with linked game/idle, activity/last-active, resume and
disconnect/revoke. Presence expiry is not token revocation. A resume cannot grant
broader permissions or silently move a local execution onto a different device.

## Implementation and verification

The next item-3 PR contains the pinned runtime integration, compatible metered
provider, device login, session sync and plugin adapter. Add contract/integration
tests for login expiry/denial/replay, tenant isolation, revoked devices, provider
stream failure and exactly-once settlement, own-key isolation, profile/license
packaging, and session handoff/offline recovery. Smoke-test real Rojo/Argon Luau
edits and Studio diffs, every slash command, `bridge`, `mcp`, and Windows upgrades.
Do not present mocks or an untested proxy as the finished agent.

Pricing, auth and billing copy requires **Thierry's sign-off** before merge.
This design PR changes no routes, runtime behavior, authentication or signup.
