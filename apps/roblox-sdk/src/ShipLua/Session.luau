--!strict
-- One session per player per server, join to leave: session_start on PlayerAdded and
-- session_end (value = seconds played) on PlayerRemoving. Also keeps the per-player context
-- sent with each batch. Platform is only knowable on the client, so it stays "unknown" unless the
-- game passes it in with ShipLua:SetPlayerContext.

local Session = {}
Session.__index = Session

Session.PLATFORMS = table.freeze({ "desktop", "mobile", "tablet", "console", "vr", "unknown" })
-- Context is kept this long after a player leaves, so their last events still carry it.
local CONTEXT_GRACE_SECONDS = 120

export type Context = { platform: string, country: string? }

type Signal = { Connect: (self: any, callback: (...any) -> ()) -> any }

export type Deps = {
	players: { PlayerAdded: Signal, PlayerRemoving: Signal, GetPlayers: (self: any) -> { any } },
	-- Player -> UserId string, or nil for players that cannot be tracked (Studio test players).
	userIdOf: (player: any) -> string?,
	onStart: (player: any) -> (),
	onEnd: (player: any, seconds: number) -> (),
	guid: () -> string,
	now: () -> number,
	-- Yields; returns an ISO country code or nil.
	countryOf: (player: any) -> string?,
	spawn: (callback: () -> ()) -> (),
	delay: (seconds: number, callback: () -> ()) -> (),
}

type Open = { id: string, startedAt: number }

export type Session = typeof(setmetatable(
	{} :: {
		deps: Deps,
		open: { [string]: Open },
		contexts: { [string]: Context },
		connections: { any },
	},
	Session
))

function Session.new(deps: Deps): Session
	return setmetatable({ deps = deps, open = {}, contexts = {}, connections = {} }, Session)
end

function Session.start(self: Session, player: any)
	local userId = self.deps.userIdOf(player)
	if userId == nil or self.open[userId] then
		return
	end
	self.open[userId] = { id = self.deps.guid(), startedAt = self.deps.now() }
	self.contexts[userId] = self.contexts[userId] or { platform = "unknown" }
	self.deps.onStart(player)
	self.deps.spawn(function()
		local country = self.deps.countryOf(player)
		local context = self.contexts[userId]
		if context and country and string.match(country, "^[A-Z][A-Z]$") and country ~= "XX" then
			context.country = country
		end
	end)
end

function Session.finish(self: Session, player: any)
	local userId = self.deps.userIdOf(player)
	if userId == nil then
		return
	end
	local open = self.open[userId]
	if open == nil then
		return
	end
	self.deps.onEnd(player, self.deps.now() - open.startedAt)
	self.open[userId] = nil
	self.deps.delay(CONTEXT_GRACE_SECONDS, function()
		if self.open[userId] == nil then
			self.contexts[userId] = nil
		end
	end)
end

function Session.bind(self: Session)
	table.insert(self.connections, self.deps.players.PlayerAdded:Connect(function(player)
		self:start(player)
	end))
	table.insert(self.connections, self.deps.players.PlayerRemoving:Connect(function(player)
		self:finish(player)
	end))
	for _, player in self.deps.players:GetPlayers() do
		self:start(player)
	end
end

-- Ends every open session (server shutdown).
function Session.finishAll(self: Session)
	for _, player in self.deps.players:GetPlayers() do
		self:finish(player)
	end
end

function Session.sessionIdOf(self: Session, userId: string): string?
	local open = self.open[userId]
	return if open then open.id else nil
end

function Session.contextOf(self: Session, userId: string): Context?
	return self.contexts[userId]
end

-- Returns an error message when the context is not valid.
function Session.setContext(self: Session, player: any, context: any): string?
	local userId = self.deps.userIdOf(player)
	if userId == nil then
		return "SetPlayerContext needs a player in this server with a positive UserId"
	end
	if type(context) ~= "table" then
		return "SetPlayerContext expects a table like { Platform = \"mobile\" }"
	end
	-- Documented as Platform/Country; lower-case field names are accepted too.
	local given: { [string]: any } = {}
	for key, value in context do
		local name = if key == "Platform" or key == "platform"
			then "platform"
			elseif key == "Country" or key == "country" then "country"
			else nil
		if name == nil then
			return `SetPlayerContext: unknown field "{tostring(key)}"`
		end
		given[name] = value
	end
	context = given
	if context.platform ~= nil and table.find(Session.PLATFORMS, context.platform) == nil then
		return `SetPlayerContext: Platform must be one of {table.concat(Session.PLATFORMS, ", ")}`
	end
	if context.country ~= nil and (type(context.country) ~= "string" or string.match(context.country, "^[A-Z][A-Z]$") == nil) then
		return "SetPlayerContext: Country must be a two-letter ISO code such as \"US\""
	end
	local current: Context = self.contexts[userId] or { platform = "unknown" }
	current.platform = context.platform or current.platform
	current.country = context.country or current.country
	self.contexts[userId] = current
	return nil
end

return Session
