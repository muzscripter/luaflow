--!strict
-- Remote configs and experiment variants per player, from POST /v1/ingest/resolve.
-- Joining players are resolved in batches of at most 50 after a short debounce and cached for the
-- session. Every refreshSeconds one player is re-resolved as a probe; when the returned version
-- changed, everyone in the server is re-resolved. Reads never yield and fall back to the server
-- defaults, then to the game's own fallback, so a ShipLua outage never changes gameplay.

local Remote = {}
Remote.__index = Remote

Remote.MAX_BATCH = 50
Remote.DEBOUNCE_SECONDS = 1
Remote.MIN_REFRESH = 30
Remote.MAX_REFRESH = 3600

export type Deps = {
	-- POSTs JSON and returns the HTTP status (0 when there was no answer) and the decoded body.
	post: (path: string, payload: any) -> (number, any),
	build: string?,
	userIdOf: (player: any) -> string?,
	presentUserIds: () -> { string },
	trackExposure: (userId: string, experimentKey: string, variant: string) -> (),
	delay: (seconds: number, callback: () -> ()) -> (),
	log: (level: "debug" | "warn" | "error", message: string) -> (),
}

type PlayerValues = { configs: { [string]: any }, experiments: { [string]: string } }

type State = {
	deps: Deps,
	players: { [string]: PlayerValues },
	settled: { [string]: boolean },
	exposed: { [string]: { [string]: boolean } },
	defaults: { [string]: any },
	version: string?,
	refreshSeconds: number,
	pending: { string },
	scheduled: boolean,
	stopped: boolean,
}

export type Remote = typeof(setmetatable({} :: State, Remote))

function Remote.new(deps: Deps): Remote
	return setmetatable({
		deps = deps,
		players = {},
		settled = {},
		exposed = {},
		defaults = {},
		version = nil,
		refreshSeconds = 300,
		pending = {},
		scheduled = false,
		stopped = false,
	}, Remote)
end

local function stringMap(value: any): { [string]: string }
	local out = {}
	if type(value) == "table" then
		for key, item in value do
			if type(key) == "string" and type(item) == "string" then
				out[key] = item
			end
		end
	end
	return out
end

local function anyMap(value: any): { [string]: any }
	local out = {}
	if type(value) == "table" then
		for key, item in value do
			if type(key) == "string" then
				out[key] = item
			end
		end
	end
	return out
end

-- Players in the server right now, as a set of UserId strings (a fresh table per call).
local function presentSet(self: Remote): { [string]: boolean }
	local set = {}
	for _, id in self.deps.presentUserIds() do
		set[id] = true
	end
	return set
end

-- Applies a ResolveResult. Returns false when the body is not one.
function Remote.apply(self: Remote, result: any, requested: { string }): boolean
	if type(result) ~= "table" or type(result.version) ~= "string" then
		return false
	end
	self.version = result.version
	if type(result.refreshSeconds) == "number" then
		self.refreshSeconds = math.clamp(math.floor(result.refreshSeconds), Remote.MIN_REFRESH, Remote.MAX_REFRESH)
	end
	self.defaults = anyMap(result.defaults)
	local players = if type(result.players) == "table" then result.players else {}
	local present = presentSet(self)
	for _, userId in requested do
		local values = players[userId]
		if not present[userId] then
			continue -- left while the request was in flight
		end
		self.players[userId] = {
			configs = anyMap(if type(values) == "table" then values.configs else nil),
			experiments = stringMap(if type(values) == "table" then values.experiments else nil),
		}
		self.settled[userId] = true
	end
	return true
end

-- Resolves up to 50 players now (yields for the HTTP call). Returns true on success.
function Remote.resolve(self: Remote, userIds: { string }): boolean
	if #userIds == 0 then
		return true
	end
	local payload: { [string]: any } = { userIds = userIds }
	if self.deps.build then
		payload.build = self.deps.build
	end
	local status, body = self.deps.post("/v1/ingest/resolve", payload)
	if status >= 200 and status < 300 and self:apply(body, userIds) then
		return true
	end
	-- Failed: those players run on defaults until the next refresh tries again.
	local present = presentSet(self)
	for _, userId in userIds do
		if present[userId] then
			self.settled[userId] = true
		end
	end
	self.deps.log("debug", `ShipLua: remote config request failed (HTTP {status}); using defaults`)
	return false
end

function Remote.flushPending(self: Remote)
	self.scheduled = false
	while #self.pending > 0 do
		local batch = table.move(self.pending, 1, math.min(Remote.MAX_BATCH, #self.pending), 1, {})
		self.pending = table.move(self.pending, #batch + 1, #self.pending, 1, {})
		self:resolve(batch)
	end
end

-- Queues a player for resolution after a short debounce.
function Remote.request(self: Remote, userId: string)
	if table.find(self.pending, userId) then
		return
	end
	table.insert(self.pending, userId)
	if not self.scheduled then
		self.scheduled = true
		self.deps.delay(Remote.DEBOUNCE_SECONDS, function()
			self:flushPending()
		end)
	end
end

function Remote.playerAdded(self: Remote, player: any)
	local userId = self.deps.userIdOf(player)
	if userId then
		self:request(userId)
	end
end

function Remote.playerRemoved(self: Remote, player: any)
	local userId = self.deps.userIdOf(player)
	if userId then
		self.players[userId] = nil
		self.settled[userId] = nil
		self.exposed[userId] = nil
	end
end

-- One refresh: retry players without values, then probe for a new version.
function Remote.refresh(self: Remote)
	local present = self.deps.presentUserIds()
	if #present == 0 then
		return
	end
	local missing = {}
	for _, userId in present do
		if self.players[userId] == nil then
			table.insert(missing, userId)
		end
	end
	for index = 1, #missing, Remote.MAX_BATCH do
		self:resolve(table.move(missing, index, math.min(index + Remote.MAX_BATCH - 1, #missing), 1, {}))
	end
	local before = self.version
	local probe = present[1]
	if not self:resolve({ probe }) or self.version == before then
		return
	end
	local others = {}
	for _, userId in present do
		if userId ~= probe then
			table.insert(others, userId)
		end
	end
	for index = 1, #others, Remote.MAX_BATCH do
		self:resolve(table.move(others, index, math.min(index + Remote.MAX_BATCH - 1, #others), 1, {}))
	end
end

function Remote.startRefreshing(self: Remote)
	local function tick()
		if self.stopped then
			return
		end
		self:refresh()
		self.deps.delay(self.refreshSeconds, tick)
	end
	self.deps.delay(self.refreshSeconds, tick)
end

function Remote.stop(self: Remote)
	self.stopped = true
end

-- True once the player's values arrived (or the request failed and defaults apply).
function Remote.isReady(self: Remote, player: any): boolean
	local userId = self.deps.userIdOf(player)
	return userId ~= nil and self.settled[userId] == true
end

local function expose(self: Remote, userId: string, experimentKey: string, variant: string)
	local seen = self.exposed[userId]
	if seen == nil then
		seen = {}
		self.exposed[userId] = seen
	end
	if not (seen :: { [string]: boolean })[experimentKey] then
		(seen :: { [string]: boolean })[experimentKey] = true
		self.deps.trackExposure(userId, experimentKey, variant)
	end
end

-- Player value, then server default, then the game's fallback. Logs an exposure when the key is
-- also a running experiment the player is enrolled in.
function Remote.get(self: Remote, player: any, key: string, fallback: any): any
	local userId = self.deps.userIdOf(player)
	local values = if userId then self.players[userId] else nil
	if values and values.configs[key] ~= nil then
		local variant = values.experiments[key]
		if variant then
			expose(self, userId :: string, key, variant)
		end
		return values.configs[key]
	end
	if self.defaults[key] ~= nil then
		return self.defaults[key]
	end
	return fallback
end

-- The player's variant key for an experiment, or nil when not enrolled (show the control).
function Remote.variant(self: Remote, player: any, experimentKey: string): string?
	local userId = self.deps.userIdOf(player)
	local values = if userId then self.players[userId] else nil
	local variant = if values then values.experiments[experimentKey] else nil
	if variant then
		expose(self, userId :: string, experimentKey, variant)
	end
	return variant
end

return Remote
