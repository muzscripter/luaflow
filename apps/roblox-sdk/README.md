# shipLua SDK for Roblox

Server-side Luau module that sends gameplay analytics to shipLua and reads remote configs and
experiment variants. It runs on game servers only. Calls never yield or error in gameplay code:
events go into a bounded queue, and a background thread sends them in batches.

Version 0.2.0. The wire format is `IngestBatchSchema` and `ResolveRequestSchema` in
`packages/contracts`.

## Install

Pick one. In every case the module must end up as `ServerScriptService.ShipLua` (or anywhere
server-only, such as `ServerStorage`), never in `ReplicatedStorage`.

- **Model file**: run `pnpm --filter @luaflow/roblox-sdk build`, then drag
  `apps/roblox-sdk/dist/ShipLua.rbxmx` into `ServerScriptService` in Studio. The Toolbox model
  will be the same file once it is published.
- **Rojo**: map `apps/roblox-sdk/src/shipLua` into `ServerScriptService`. `init.luau` becomes the
  `shipLua` ModuleScript and the other files become its children:

  ```json
  { "ServerScriptService": { "ShipLua": { "$path": "apps/roblox-sdk/src/shipLua" } } }
  ```

- **Wally** (once the package is published to the Wally index; until then use Rojo or the
  model): add it to `[server-dependencies]` in your `wally.toml`, run `wally install`, and map
  `ServerPackages` into `ServerScriptService` in your Rojo project:

  ```toml
  [server-dependencies]
  shipLua = "shiplua/shiplua@0.2.0"
  ```

  ```lua
  local ShipLua = require(game:GetService("ServerScriptService").ServerPackages.shipLua)
  ```

  This folder carries its own `wally.toml` and `default.project.json`, so `wally publish` can
  run from here.

- **Copy**: create a ModuleScript `shipLua` with the contents of `init.luau`, then one child
  ModuleScript per other file (`Config`, `Events`, `Queue`, `Transport`, `Session`,
  `Monetization`, `Performance`, `Errors`, `Remote`, `Shutdown`).

Then turn on **Experience Settings > Security > Allow HTTP Requests**.

## Put the ingest key in Secrets

The key (`slk_...`, created under Analytics > SDK in shipLua) decides the experience and the
environment (LIVE or TEST). Keep it out of scripts: anyone who can edit the place can read a
script.

1. Open the Creator Hub, choose the experience, then **Secrets > Create Secret**.
2. Name: `ShipLuaIngestKey`. Secret: the key. Domain: your shipLua API host only, for example
   `api.example.com` (avoid `*`).
3. For Studio testing, add a **local secret** with the same name under **File > Experience
   Settings > Security > Local Secrets**, ideally with a TEST key. Live secrets are not available
   in Studio.

shipLua reads the secret with `HttpService:GetSecret("ShipLuaIngestKey")` and only ever puts it
in the `Authorization` header (`secret:AddPrefix("Bearer ")`). A Secret cannot be printed and
cannot go in a request body, so the SDK never sees the raw value.

If no secret is found, `ShipLua.Init({ Key = "slk_..." })` works too, with a warning on every
server start. Use it only for a quick test.

## Quick start

A `Script` in `ServerScriptService`:

```lua
local Players = game:GetService("Players")
local ShipLua = require(game.ServerScriptService.ShipLua)

ShipLua.Init({ Endpoint = "https://api.example.com", Build = "1.4.2" })

Players.PlayerAdded:Connect(function(player)
	ShipLua:TrackFunnelStep(player, "Onboarding", 1, "Joined")
	local coins = ShipLua:GetConfig(player, "StartingCoins", 100)
	ShipLua:TrackResource(player, "Source", "Coins", coins, "Reward", "Starter")
end)
```

Sessions (join to leave), game pass purchases and the player's country are tracked
automatically. `init` errors on invalid options so mistakes show up in Studio. Call it once, from
one script; tracking calls made earlier are queued.

### Studio and test keys

In Studio nothing is sent unless the key is a TEST key or you pass `Debug = true`. With a raw key
the SDK checks the `slk_test_` prefix. With a secret it asks `GET /v1/ingest/ping` which
environment the key belongs to. Calls are still validated, and problems are printed as warnings,
so Studio is the place to fix event names. Studio test players with negative UserIds (Local
Server tests) are not tracked.

## Options

| Option                  | Default    | Notes                                                               |
| ----------------------- | ---------- | ------------------------------------------------------------------- |
| `Endpoint`              | (required) | `https://` URL of the shipLua API. Filled in for site downloads.    |
| `Key`                   | none       | Fallback when the `ShipLuaIngestKey` secret is missing.             |
| `Build`                 | none       | Your build label, 1 to 40 characters. Used by experiment targeting. |
| `Debug`                 | `false`    | Prints what the SDK does; sends from Studio even with a LIVE key.   |
| `MaxQueueSize`          | `2000`     | 100 to 10000 events held in memory.                                 |
| `FlushSeconds`          | `10`       | 5 to 300. A full batch (200 events) goes out sooner.                |
| `AutoTrackSessions`     | `true`     | `session_start` / `session_end` per player.                         |
| `AutoTrackGamePasses`   | `true`     | Purchases from `PromptGamePassPurchaseFinished`.                    |
| `TrackPerformance`      | `false`    | Server FPS and memory, once a minute.                               |
| `TrackErrors`           | `false`    | Server script errors from `ScriptContext.Error`.                    |
| `RemoteConfig`          | `true`     | Resolve configs and experiments for joining players.                |
| `ShutdownBudgetSeconds` | `15`       | 1 to 20 seconds to send the queue on `BindToClose`.                 |

Unknown options are refused.

## API

Use a colon: `ShipLua:TrackDesign(...)`. Every `Track*` call returns `true` when the event was
queued and `false` (with a warning in Studio) when it was refused. `player` is a `Player`; the
purchase helpers also take a UserId.

### Names and properties

Event names are `Part:Part:Part`: 1 to 5 parts of 1 to 48 letters, digits, `_`, `-`, `.` or
spaces, 160 characters in all. Properties are a flat table of at most 20 keys in
PascalCase such as `ItemId` (snake_case also works; 40 characters at most), with strings of up to 200 characters, finite numbers
or booleans. No nested tables. These are the same rules the API applies.

Keep names low-cardinality: `Quest:Complete:Dragon`, not `Quest:Complete:<timestamp>`. Put
varying details in properties or `value`.

### Design events

```lua
ShipLua:TrackDesign(player, "Quest:Complete:Dragon")
ShipLua:TrackDesign(player, "Settings:Music:Off", nil, { from_menu = true })
ShipLua:TrackDesign(nil, "Server:MapLoaded", 4.2) -- no player
```

### Progression

`status` is `"Start"`, `"Complete"` or `"Fail"`, then up to three levels, then an optional score.

```lua
ShipLua:TrackProgression(player, "Start", "World1", "Level3")
ShipLua:TrackProgression(player, "Complete", "World1", "Level3", nil, score)
ShipLua:TrackProgression(player, "Fail", "Tutorial", nil, nil, nil, { reason = "fell" })
```

### Resources (soft currency)

`flow` is `"Source"` (gained) or `"Sink"` (spent); `amount` is positive. The name becomes
`Flow:Currency:ItemType:ItemId`.

```lua
ShipLua:TrackResource(player, "Source", "Coins", 100, "Reward", "DailyLogin")
ShipLua:TrackResource(player, "Sink", "Coins", 250, "Shop", "IronSword")
```

### Purchases (Robux)

Game passes bought through `MarketplaceService:PromptGamePassPurchase` are tracked automatically,
with the price read once per pass via `GetProductInfoAsync`.

Developer products: call `TrackDeveloperProduct` from your own receipt handler. shipLua never sets
`ProcessReceipt`, so it cannot interfere with granting. The event id comes from `PurchaseId`, so
a receipt Roblox delivers twice counts once.

```lua
MarketplaceService.ProcessReceipt = function(receiptInfo)
	local granted = grantProduct(receiptInfo) -- your code
	if granted then
		ShipLua:TrackDeveloperProduct(receiptInfo)
		return Enum.ProductPurchaseDecision.PurchaseGranted
	end
	return Enum.ProductPurchaseDecision.NotProcessedYet
end
```

Anything else paid in Robux:

```lua
ShipLua:TrackPurchase(player, "GamePass", tostring(passId), 400)
```

`value` is the Robux price players paid, before the Roblox fee; it is not payout.

### Funnels

Steps are numbered from 1. The name becomes `Funnel:StepName`; build the funnel from those names
in the dashboard.

```lua
ShipLua:TrackFunnelStep(player, "Onboarding", 1, "Joined")
ShipLua:TrackFunnelStep(player, "Onboarding", 2, "PickedClass", { class = "mage" })
ShipLua:TrackFunnelStep(player, "Onboarding", 3, "FirstQuest")
```

### Errors and performance

```lua
ShipLua:TrackError(player, "Shop:Checkout", "inventory full") -- message trimmed to 200 characters
ShipLua:TrackPerformance("Server:LoadSeconds", 3.8)
```

With `TrackErrors = true`, server script errors are sent as `Server:ScriptError`: at most 10
distinct messages per server per minute, each message once per minute, trimmed to 200
characters, with player names and UserIds replaced by `<player>`, and no stack trace. With
`TrackPerformance = true`, `Server:FPS` (`workspace:GetRealPhysicsFPS`) and `Server:MemoryMb`
(`Stats:GetTotalMemoryUsageMb`) are sent once a minute without a player.

### Player context

Platform is only known on the client, so it is `"unknown"` until you pass it in, for example from
a RemoteEvent your client script fires once. Treat what the client sends as untrusted: only the
platform values below are accepted.

```lua
ShipLua:SetPlayerContext(player, { Platform = "mobile" })
-- "desktop" | "mobile" | "tablet" | "console" | "vr" | "unknown"
```

Country comes from `LocalizationService:GetCountryRegionForPlayerAsync` and is sent as a
two-letter code.

### Remote config and experiments

Joining players are resolved in batches of up to 50 after a one-second debounce and cached for
their session. Reads never yield. Before values arrive, or when shipLua cannot be reached, you get
the server default and then your fallback, so gameplay keeps working.

```lua
local coins = ShipLua:GetConfig(player, "StartingCoins", 100)

-- "Grid" when enrolled in that variant; "Control" (the default you pass) when not enrolled, the
-- test is off or shipLua is unreachable.
local variant = ShipLua:GetVariant(player, "ShopLayout", "Control")
if variant == "Grid" then
	showGridShop(player)
else
	showListShop(player)
end

-- Optional: wait up to 3 seconds for the player's values before choosing.
if ShipLua:WaitForConfig(player, 3) then
	-- values are in
end
```

### Example: two tutorials, 50/50

Create an experiment with key `Tutorial` and variants `Control` (50) and `Short` (50) in
shipLua (any split works, for example 90/10), then start it. Each player is assigned once and
keeps the same variant in every server and session, because assignment is a stable hash of the
experiment and the player.

```lua
local function startTutorial(player)
	-- "Control" is also what players get if the test is stopped or shipLua is unreachable.
	local variant = ShipLua:GetVariant(player, "Tutorial", "Control")
	if variant == "Short" then
		ShortTutorial.run(player) -- a different ScreenGui, steps, or script
	else
		ClassicTutorial.run(player)
	end
end
```

The variant decides anything server code controls: which UI to clone into `PlayerGui`, which
steps to run, a number such as reward size. Results compare day 1 retention (or the metric you
chose) between the groups, with confidence intervals and a sample-ratio check.

`GetVariant` logs an `exposure` event (name = experiment key, `properties.variant` = the variant)
the first time it is called for a player and experiment. Call it where the player actually sees
the difference, not on join. `GetConfig` logs the same exposure when the key is also an experiment
the player is enrolled in. Every `refreshSeconds` (sent by the API) the SDK checks whether configs
changed and re-resolves the players in the server when they did.

### Player feedback

Build your own feedback form in the game (a TextBox, maybe a star rating), send the text to the
server with a RemoteEvent, and pass it on. It shows up in the game's **Player feedback** page under
"From your game", where your team marks notes reviewed or archives them.

```lua
local SendFeedback = game.ReplicatedStorage.SendFeedback -- a RemoteEvent

SendFeedback.OnServerEvent:Connect(function(player, text, rating)
	local ok, reason = ShipLua:SubmitFeedback(player, text, {
		Category = "Bug", -- your own label: "Idea", "Shop", "Level 3" (letters, digits, spaces, _ - .)
		Rating = rating, -- optional, a whole number from 1 to 5
		Properties = { Zone = "Lobby" }, -- optional, same rules as event properties
	})
	-- When ok is false, reason is a short message you can show the player.
end)
```

- Text is trimmed and cut to 1000 characters. Names, display names and UserIds of players in the
  server are replaced with `<player>` before it is sent.
- One player can send a note every 30 seconds and 5 per visit; the API also keeps at most 10 per
  player per day. Notes from a test key are kept and tagged **Test**.
- Feedback is deleted 30 days after it arrives. Change it on the feedback page (7 to 365 days).
- Roblox requires you to filter text that other players can see. This note only goes to your team,
  but never show one player's feedback to another without `TextService` filtering.

### Other calls

```lua
ShipLua:Flush()              -- send soon (still rate-limited)
print(ShipLua:GetStats())    -- { queued, dropped, rejected, sent, sending, lastStatus }
```

## Limits and behaviour

- Batches: at most 200 events and 256 KB per request to `POST /v1/ingest/events`. Roblox cannot
  gzip request bodies, so batches stay small.
- Rate: about one request every 5 seconds per server (bursts of 3), well under the Roblox limit
  of 500 HTTP requests per minute per server.
- Retries: network errors, 5xx and 429 retry with exponential backoff and jitter from 2 to 60
  seconds, and the server's `retryAfter` is honoured. Other 4xx are not retried. A refused key
  (401/403) stops sending for that server.
- Queue: 2000 events by default. When it is full, the oldest design, progression, resource,
  funnel, error or performance event is dropped first; sessions, purchases, exposures and
  feedback are kept. A batch carries at most 20 feedback notes.
  Drops are counted in `GetStats().dropped`.
- Shutdown: `game:BindToClose` ends open sessions and sends the queue for up to 15 seconds
  (`ShutdownBudgetSeconds`, at most 20).
- Timestamps are the game server's clock; the API clamps them to between 7 days ago and 5 minutes
  ahead.

## Privacy

- The SDK sends the Roblox UserId as a string. shipLua pseudonymizes it on ingest and never
  stores it as sent; `game.JobId` is hashed too.
- Do not put personal data in names or properties: no usernames, display names, chat text, email
  addresses or anything a player typed. Properties are stored as sent. The one place for a
  player's own words is `SubmitFeedback`, which is kept only for the feedback retention period.
- Many Roblox players are children. Collect only what you need to improve the game, keep
  properties about gameplay, and follow Roblox's terms and the privacy laws that apply to you
  (for example COPPA and GDPR-K).
- The SDK never reads Roblox cookies or passwords and sends nothing from the client.

## Development

```bash
pnpm --filter @luaflow/roblox-sdk build      # dist/ShipLua.rbxmx + apps/web/lib/generated/shiplua-sdk.json
pnpm --filter @luaflow/roblox-sdk test       # vitest; also runs the Luau specs when lune is installed
pnpm --filter @luaflow/roblox-sdk test:luau  # lune run tests/run.luau
```

The modules other than `init.luau` take their Roblox services as arguments, so the Luau specs in
`tests/` run them under [Lune](https://github.com/lune-org/lune) with fakes. `typecheck` runs
`luau-analyze` on those modules when it is installed (`LUAU_ANALYZE=/path/to/luau-analyze`).
`tests/fixtures/*.json` hold valid and invalid names and properties that both the Luau validator
and the zod schemas must agree on.
