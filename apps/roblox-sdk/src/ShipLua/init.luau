--!strict
-- ShipLua analytics SDK for Roblox game servers.
--
--   local ShipLua = require(game.ServerScriptService.ShipLua)
--   ShipLua.Init({ Endpoint = "https://api.example.com", Build = "1.0.0" })
--   ShipLua:TrackDesign(player, "Quest:Complete:Dragon")
--
-- The ingest key is read from the experience's Secrets store (name "ShipLuaIngestKey").
-- Nothing here ever yields or errors in gameplay code: events go into a bounded queue that a
-- background thread sends. See README.md for every call and its limits.

local RunService = game:GetService("RunService")
if RunService:IsClient() then
	error("ShipLua runs on the server only: require it from a Script in ServerScriptService, never a LocalScript.", 2)
end

local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")

local Config = require(script.Config)
local Events = require(script.Events)
local Queue = require(script.Queue)
local Transport = require(script.Transport)
local Session = require(script.Session)
local Monetization = require(script.Monetization)
local Performance = require(script.Performance)
local Errors = require(script.Errors)
local Remote = require(script.Remote)
local Shutdown = require(script.Shutdown)
local Feedback = require(script.Feedback)

local ShipLua = {}
ShipLua.VERSION = Config.SDK_VERSION

type State = {
	config: Config.Config?,
	-- A Secret from HttpService:GetSecret, or the raw key string (discouraged).
	authorization: any,
	-- nil until decided; false in Studio unless the key is a test key or debug is on.
	sending: boolean?,
	devMode: boolean,
	running: boolean,
	lastFlushAt: number,
	transport: Transport.Transport?,
	remote: Remote.Remote?,
	rejected: number,
	warnedReasons: { [string]: boolean },
	warnedCount: number,
	notedStudioSkip: boolean,
}

local state: State = {
	config = nil,
	authorization = nil,
	sending = nil,
	devMode = RunService:IsStudio(),
	running = false,
	lastFlushAt = os.clock(),
	transport = nil,
	remote = nil,
	rejected = 0,
	warnedReasons = {},
	warnedCount = 0,
	notedStudioSkip = false,
}

local function log(level: "debug" | "warn" | "error", message: string)
	if level == "debug" then
		if state.config and state.config.debug then
			print("[ShipLua] " .. message)
		end
	else
		warn("[ShipLua] " .. message)
	end
end

-- Refused calls warn in Studio or with debug on; live servers warn about the first 10 reasons.
local function reject(reason: string)
	state.rejected += 1
	if state.warnedReasons[reason] or state.warnedCount >= (if state.devMode then 200 else 10) then
		return
	end
	state.warnedReasons[reason] = true
	state.warnedCount += 1
	warn("[ShipLua] Not tracked: " .. reason)
end

local function userIdOf(player: any): (string?, string?)
	local id: number
	if typeof(player) == "Instance" and player:IsA("Player") then
		id = player.UserId
	elseif type(player) == "number" then
		id = player
	else
		return nil, "expected a Player or a UserId"
	end
	if id <= 0 or id % 1 ~= 0 then
		return nil, "players with a UserId of 0 or less (Studio test players) are not tracked"
	end
	return string.format("%d", id), nil
end

local function firstUserIdOf(player: any): string?
	return (userIdOf(player))
end

local function guid(): string
	return HttpService:GenerateGUID(false)
end

local function nowMs(): number
	return DateTime.now().UnixTimestampMillis
end

local queue = Queue.new(2000)

local session: Session.Session
local feedbackInbox: Feedback.Inbox

local tracker = Events.new({
	enqueue = function(event)
		queue:push(event)
	end,
	userIdOf = userIdOf,
	sessionIdOf = function(userId)
		return session:sessionIdOf(userId)
	end,
	guid = guid,
	nowMs = nowMs,
	reject = reject,
})

session = Session.new({
	players = Players :: any,
	userIdOf = firstUserIdOf,
	onStart = function(player)
		if state.config == nil or state.config.autoTrackSessions then
			tracker:sessionStart(player)
		end
	end,
	onEnd = function(player, seconds)
		if state.config == nil or state.config.autoTrackSessions then
			tracker:sessionEnd(player, seconds)
		end
		local userId = firstUserIdOf(player)
		if userId then
			feedbackInbox:forget(userId)
		end
	end,
	guid = guid,
	now = os.clock,
	countryOf = function(player)
		local LocalizationService = game:GetService("LocalizationService")
		local ok, code = pcall(function()
			return LocalizationService:GetCountryRegionForPlayerAsync(player)
		end)
		return if ok and type(code) == "string" then code else nil
	end,
	spawn = function(callback)
		task.spawn(callback)
	end,
	delay = function(seconds, callback)
		task.delay(seconds, callback)
	end,
})

local monetization = Monetization.new({
	gamePassFinished = game:GetService("MarketplaceService").PromptGamePassPurchaseFinished :: any,
	gamePassPrice = function(gamePassId)
		local MarketplaceService = game:GetService("MarketplaceService")
		local ok, info = pcall(function()
			return MarketplaceService:GetProductInfoAsync(gamePassId, Enum.InfoType.GamePass)
		end)
		if ok and type(info) == "table" and type(info.PriceInRobux) == "number" then
			return info.PriceInRobux
		end
		return nil
	end,
	trackPurchase = function(player, itemType, itemId, robux, properties, id)
		return tracker:purchase(player, itemType, itemId, robux, properties, id)
	end,
	spawn = function(callback)
		task.spawn(callback)
	end,
	reject = reject,
})

-- ───────────── HTTP ─────────────

local warnedHttp = false

local function request(method: string, path: string, body: string?): Transport.Response
	local config = state.config :: Config.Config
	local headers: { [string]: any } = { Accept = "application/json", Authorization = state.authorization }
	local options: { [string]: any } = { Url = config.endpoint .. path, Method = method, Headers = headers }
	if body then
		headers["Content-Type"] = "application/json"
		options.Body = body
	end
	local ok, result = pcall(function()
		return HttpService:RequestAsync(options :: any)
	end)
	if not ok then
		local message = tostring(result)
		if not warnedHttp and string.find(string.lower(message), "not enabled", 1, true) then
			warnedHttp = true
			log("warn", "HTTP requests are off. Turn on Experience Settings > Security > Allow HTTP Requests.")
		end
		return { status = 0, error = message }
	end
	local response = result :: any
	return { status = response.StatusCode, body = response.Body, headers = response.Headers }
end

local function decode(text: string): any
	return HttpService:JSONDecode(text)
end

local function postJson(path: string, payload: any): (number, any)
	local response = request("POST", path, HttpService:JSONEncode(payload))
	local body = nil
	if response.body and response.body ~= "" then
		local ok, decoded = pcall(decode, response.body)
		body = if ok then decoded else nil
	end
	return response.status, body
end

-- Queue items are events, or feedback wrapped as { kind = "feedback", item = ... }.
local function makeBatch(items: { any }): any
	local config = state.config :: Config.Config
	local players: { [string]: any } = {}
	local hasPlayers = false
	local events = {}
	local feedback = {}
	for _, entry in items do
		if entry.kind == "feedback" then
			table.insert(feedback, entry.item)
		else
			table.insert(events, entry)
		end
		local id = entry.userId
		if id and players[id] == nil then
			local context = session:contextOf(id)
			if context then
				players[id] = { platform = context.platform, country = context.country }
				hasPlayers = true
			end
		end
	end
	return {
		sdk = { name = Config.SDK_NAME, version = Config.SDK_VERSION },
		server = {
			placeId = string.format("%d", game.PlaceId),
			placeVersion = game.PlaceVersion,
			build = config.build,
			jobId = if game.JobId ~= "" then game.JobId else nil,
		},
		players = if hasPlayers then players else nil,
		events = events,
		feedback = if #feedback > 0 then feedback else nil,
	}
end

-- ───────────── Startup ─────────────

local function loadAuthorization(config: Config.Config): (any, boolean)
	local ok, secret = pcall(function()
		return HttpService:GetSecret(Config.SECRET_NAME)
	end)
	if ok and secret ~= nil then
		if config.key then
			log("warn", `Both the "{Config.SECRET_NAME}" secret and init key were given; using the secret.`)
		end
		return (secret :: any):AddPrefix("Bearer "), true
	end
	if config.key then
		log(
			"warn",
			`Using the key passed to ShipLua.Init. Anyone with edit access to this place can read it: store it as the "{Config.SECRET_NAME}" secret instead (Creator Hub > your experience > Secrets).`
		)
		return "Bearer " .. config.key, false
	end
	return nil, false
end

-- Asks the API which environment the key belongs to. Returns "LIVE", "TEST" or nil.
local function ping(): string?
	local response = request("GET", "/v1/ingest/ping", nil)
	if response.status == 401 or response.status == 403 then
		log("error", `The ingest key was refused (HTTP {response.status}). Check the "{Config.SECRET_NAME}" secret.`)
		return "REFUSED"
	end
	if response.status < 200 or response.status >= 300 or response.body == nil then
		return nil
	end
	local ok, body = pcall(decode, response.body :: string)
	if ok and type(body) == "table" and type(body.environment) == "string" then
		return body.environment
	end
	return nil
end

local function decideSending(config: Config.Config, fromSecret: boolean): boolean
	local environment = ping()
	if environment == "REFUSED" then
		return false
	end
	if environment then
		log("debug", `Key environment: {environment}`)
	end
	if not RunService:IsStudio() then
		return true
	end
	if config.debug or (not fromSecret and Config.isTestKey(config.key)) or environment == "TEST" then
		return true
	end
	log("debug", "Studio with a live key: events are checked but not sent. Use a test key or debug = true.")
	return false
end

local function flushLoop(config: Config.Config)
	local transport = state.transport :: Transport.Transport
	while state.running do
		task.wait(1)
		local size = queue:size()
		if size > 0 and (size >= Transport.MAX_EVENTS or os.clock() - state.lastFlushAt >= config.flushSeconds) then
			local outcome = transport:flush(queue, makeBatch)
			if outcome == "sent" or outcome == "dropped" then
				state.lastFlushAt = os.clock()
			elseif outcome == "disabled" then
				queue:take(queue:size())
				state.running = false
			end
		end
	end
end

local function scrubPlayers(text: string): string
	for _, player in Players:GetPlayers() do
		for _, value in { player.Name, player.DisplayName, tostring(player.UserId) } do
			if #value >= 3 then
				text = string.gsub(text, (string.gsub(value, "%p", "%%%0")), "<player>")
			end
		end
	end
	return text
end

feedbackInbox = Feedback.new({
	enqueue = function(item)
		queue:push({ kind = "feedback", category = "feedback", userId = item.userId, item = item })
	end,
	userIdOf = userIdOf,
	sessionIdOf = function(userId)
		return session:sessionIdOf(userId)
	end,
	scrub = scrubPlayers,
	guid = guid,
	nowMs = nowMs,
	clock = os.clock,
	checkProperties = Events.checkProperties,
	trimText = Events.trimText,
})

local function startOptional(config: Config.Config)
	if config.trackPerformance then
		local Stats = game:GetService("Stats")
		task.spawn(Performance.run, {
			fps = function()
				return workspace:GetRealPhysicsFPS()
			end,
			memoryMb = function()
				return Stats:GetTotalMemoryUsageMb()
			end,
			playerCount = function()
				return #Players:GetPlayers()
			end,
			track = function(name, value, properties)
				return tracker:performance(name, value, properties)
			end,
		}, task.wait, function()
			return state.running
		end)
	end
	if config.trackErrors then
		local errors = Errors.new({
			now = os.clock,
			scrub = scrubPlayers,
			track = function(name, message, properties)
				return tracker:error(nil, name, message, properties)
			end,
		})
		game:GetService("ScriptContext").Error:Connect(function(message, _stack, source)
			pcall(function()
				local scriptName = if typeof(source) == "Instance" then source:GetFullName() else nil
				errors:report(message, scriptName)
			end)
		end)
	end
end

local function startRemote(config: Config.Config)
	local remote = Remote.new({
		post = postJson,
		build = config.build,
		userIdOf = firstUserIdOf,
		presentUserIds = function()
			local ids = {}
			for _, player in Players:GetPlayers() do
				local userId = firstUserIdOf(player)
				if userId then
					table.insert(ids, userId)
				end
			end
			return ids
		end,
		trackExposure = function(userId, experimentKey, variant)
			tracker:exposure(tonumber(userId), experimentKey, variant)
		end,
		delay = function(seconds, callback)
			task.delay(seconds, callback)
		end,
		log = log,
	})
	state.remote = remote
	Players.PlayerAdded:Connect(function(player)
		remote:playerAdded(player)
	end)
	Players.PlayerRemoving:Connect(function(player)
		remote:playerRemoved(player)
	end)
	for _, player in Players:GetPlayers() do
		remote:playerAdded(player)
	end
	remote:startRefreshing()
end

-- Calls are still checked (and warn in Studio), but events that will never be sent are let go.
local function discardQueued()
	task.spawn(function()
		while true do
			queue:take(queue:size())
			task.wait(5)
		end
	end)
end

local function checkSelf(self: any, method: string)
	if self ~= ShipLua then
		error(`Call ShipLua:{method}(...) with a colon`, 3)
	end
end

-- ───────────── Public API ─────────────

-- Starts ShipLua. Call once, from one server Script. Errors on invalid options.
function ShipLua.Init(options: Config.Options?)
	if state.config then
		log("warn", "ShipLua.Init was called more than once; the first options stay in use.")
		return
	end
	local config, problem = Config.resolve(options)
	if config == nil then
		error("[ShipLua] " .. tostring(problem), 2)
	end
	local resolved = config :: Config.Config
	state.config = resolved
	state.devMode = RunService:IsStudio() or resolved.debug
	queue.capacity = resolved.maxQueueSize

	local authorization, fromSecret = loadAuthorization(resolved)
	session:bind()
	if resolved.autoTrackGamePasses then
		monetization:bind()
	end
	if authorization == nil then
		log("warn", `No ingest key: add the "{Config.SECRET_NAME}" secret (Creator Hub > your experience > Secrets). Nothing will be sent.`)
		state.sending = false
		discardQueued()
		return
	end
	state.authorization = authorization
	state.transport = Transport.new({
		request = request,
		encode = function(value)
			return HttpService:JSONEncode(value)
		end,
		decode = decode,
		now = os.clock,
		random = math.random,
		log = log,
	})
	state.running = true
	game:BindToClose(function()
		local transport = state.transport :: Transport.Transport
		local left = Shutdown.run({
			now = os.clock,
			wait = task.wait,
			finishSessions = function()
				session:finishAll()
			end,
			flush = function()
				if not state.sending then
					return "disabled"
				end
				return transport:flush(queue, makeBatch, true)
			end,
			queueSize = function()
				return queue:size()
			end,
			budgetSeconds = resolved.shutdownBudgetSeconds,
		})
		state.running = false
		if left > 0 and state.sending then
			log("debug", `{left} events were still queued at shutdown`)
		end
	end)
	task.spawn(function()
		state.sending = decideSending(resolved, fromSecret)
		if not state.sending then
			state.running = false
			discardQueued()
			return
		end
		startOptional(resolved)
		if resolved.remoteConfig then
			startRemote(resolved)
		end
		flushLoop(resolved)
	end)
end

function ShipLua.TrackDesign(self: any, player: Player?, name: string, value: number?, properties: Events.Properties?): boolean
	checkSelf(self, "TrackDesign")
	return tracker:design(player, name, value, properties)
end

function ShipLua.TrackProgression(
	self: any,
	player: Player,
	status: string,
	p1: string,
	p2: string?,
	p3: string?,
	score: number?,
	properties: Events.Properties?
): boolean
	checkSelf(self, "TrackProgression")
	return tracker:progression(player, status, p1, p2, p3, score, properties)
end

function ShipLua.TrackResource(
	self: any,
	player: Player?,
	flow: string,
	currency: string,
	amount: number,
	itemType: string,
	itemId: string,
	properties: Events.Properties?
): boolean
	checkSelf(self, "TrackResource")
	return tracker:resource(player, flow, currency, amount, itemType, itemId, properties)
end

function ShipLua.TrackPurchase(
	self: any,
	player: Player | number,
	itemType: string,
	itemId: string,
	robux: number,
	properties: Events.Properties?
): boolean
	checkSelf(self, "TrackPurchase")
	return tracker:purchase(player, itemType, itemId, robux, properties)
end

function ShipLua.TrackDeveloperProduct(self: any, receiptInfo: { [string]: any }): boolean
	checkSelf(self, "TrackDeveloperProduct")
	return monetization:trackDeveloperProduct(receiptInfo)
end

function ShipLua.TrackFunnelStep(
	self: any,
	player: Player,
	funnel: string,
	step: number,
	stepName: string,
	properties: Events.Properties?
): boolean
	checkSelf(self, "TrackFunnelStep")
	return tracker:funnel(player, funnel, step, stepName, properties)
end

function ShipLua.TrackError(self: any, player: Player?, name: string, message: string?, properties: Events.Properties?): boolean
	checkSelf(self, "TrackError")
	return tracker:error(player, name, if message then scrubPlayers(message) else nil, properties)
end

function ShipLua.TrackPerformance(self: any, name: string, value: number, properties: Events.Properties?): boolean
	checkSelf(self, "TrackPerformance")
	return tracker:performance(name, value, properties)
end

-- Sends what a player wrote in your feedback UI. Call it on the server, e.g. from a RemoteEvent
-- your feedback form fires. Returns true, or false and a short reason you can show the player.
-- Names and ids of players in the server are replaced with <player> before it is sent.
--   ShipLua:SubmitFeedback(player, text, { Category = "Bug", Rating = 4 })
function ShipLua.SubmitFeedback(self: any, player: Player, text: string, options: Feedback.Options?): (boolean, string?)
	checkSelf(self, "SubmitFeedback")
	local ok, reason = feedbackInbox:submit(player, text, options)
	if not ok then
		reject(`feedback: {reason}`)
	end
	return ok, reason
end

-- Platform: "desktop" | "mobile" | "tablet" | "console" | "vr" | "unknown" (from the client).
function ShipLua.SetPlayerContext(self: any, player: Player, context: { Platform: string?, Country: string? }): boolean
	checkSelf(self, "SetPlayerContext")
	local problem = session:setContext(player, context)
	if problem then
		reject(problem)
		return false
	end
	return true
end

function ShipLua.GetConfig(self: any, player: Player, key: string, fallback: any): any
	checkSelf(self, "GetConfig")
	local remote = state.remote
	return if remote then remote:get(player, key, fallback) else fallback
end

-- The player's variant, or `default` (nil when omitted) when the player is not enrolled, the test
-- is not running, or ShipLua has not answered yet. Never yields, so a game always has a value.
function ShipLua.GetVariant(self: any, player: Player, experimentKey: string, default: string?): string?
	checkSelf(self, "GetVariant")
	local remote = state.remote
	local variant = if remote then remote:variant(player, experimentKey) else nil
	if variant == nil then
		return default
	end
	return variant
end

function ShipLua.IsConfigReady(self: any, player: Player): boolean
	checkSelf(self, "IsConfigReady")
	local remote = state.remote
	return remote ~= nil and remote:isReady(player)
end

-- Yields until the player's configs arrived, at most `timeout` seconds (default 5).
function ShipLua.WaitForConfig(self: any, player: Player, timeout: number?): boolean
	checkSelf(self, "WaitForConfig")
	local deadline = os.clock() + (timeout or 5)
	while os.clock() < deadline do
		local remote = state.remote
		if remote and remote:isReady(player) then
			return true
		end
		if state.sending == false or (state.config and not state.config.remoteConfig) then
			return false
		end
		task.wait(0.1)
	end
	return false
end

-- Asks for the queue to go out soon (still rate-limited).
function ShipLua.Flush(self: any)
	checkSelf(self, "Flush")
	state.lastFlushAt = -math.huge
end

function ShipLua.GetStats(self: any): { [string]: any }
	checkSelf(self, "GetStats")
	local transport = state.transport
	return {
		queued = queue:size(),
		dropped = queue.dropped,
		rejected = state.rejected,
		sent = if transport then transport.sentEvents else 0,
		sending = state.sending == true,
		lastStatus = if transport then transport.lastStatus else nil,
	}
end

-- Lower-case alias kept for scripts written against the first preview.
ShipLua.init = ShipLua.Init

return table.freeze(ShipLua)
