--!strict
-- Builds and validates events with the same rules as the ingest API (EventNameSchema,
-- EventPropertiesSchema in @luaflow/contracts). Pure Luau: Roblox access comes in through deps.

local Events = {}

export type Properties = { [string]: string | number | boolean }

export type Event = {
	id: string,
	category: string,
	name: string,
	ts: number,
	userId: string?,
	sessionId: string?,
	value: number?,
	currency: string?,
	properties: Properties?,
}

export type Deps = {
	enqueue: (event: Event) -> (),
	-- Player or UserId -> UserId string; nil and a reason when it cannot be tracked.
	userIdOf: (player: any) -> (string?, string?),
	sessionIdOf: (userId: string) -> string?,
	guid: () -> string,
	nowMs: () -> number,
	-- Called with a reason whenever a call is refused.
	reject: (reason: string) -> (),
}

local Tracker = {}
Tracker.__index = Tracker

export type Tracker = typeof(setmetatable({} :: { deps: Deps }, Tracker))

Events.CATEGORIES = table.freeze({
	"session_start",
	"session_end",
	"design",
	"progression",
	"resource",
	"purchase",
	"error",
	"performance",
	"funnel",
	"exposure",
})

local MAX_NAME_LENGTH = 160
local MAX_PART_LENGTH = 48
local MAX_PARTS = 5
local MAX_PROPERTIES = 20
local MAX_TEXT = 200
local MAX_CURRENCY = 40

local function isFiniteNumber(value: any): boolean
	return type(value) == "number" and value == value and value ~= math.huge and value ~= -math.huge
end

-- "Part:Part", 1 to 5 parts of 1 to 48 letters, digits, `_`, `-`, `.` or spaces; 160 at most.
-- Mirrors /^[A-Za-z0-9_\-. ]{1,48}(:[A-Za-z0-9_\-. ]{1,48}){0,4}$/ and max(160).
function Events.checkName(name: any): string?
	if type(name) ~= "string" then
		return "event name must be a string"
	end
	if #name < 1 or #name > MAX_NAME_LENGTH then
		return `event name must be 1 to {MAX_NAME_LENGTH} characters`
	end
	local parts = string.split(name, ":")
	if #parts > MAX_PARTS then
		return `event name has more than {MAX_PARTS} parts: "{name}"`
	end
	for _, part in parts do
		if #part < 1 or #part > MAX_PART_LENGTH then
			return `each part of an event name must be 1 to {MAX_PART_LENGTH} characters: "{name}"`
		end
		if string.find(part, "[^%w_%-%. ]") then
			return `event names may only use letters, digits, "_", "-", "." and spaces: "{name}"`
		end
	end
	return nil
end

-- Length in characters (UTF-8 code points), nil when the bytes are not valid UTF-8.
local function textLength(value: string): number?
	return (utf8.len(value))
end

-- Flat bag of at most 20 keys (PascalCase like ItemId, or snake_case) with short strings,
-- finite numbers or booleans.
function Events.checkProperties(properties: any): string?
	if properties == nil then
		return nil
	end
	if type(properties) ~= "table" then
		return "properties must be a table"
	end
	local count = 0
	for key, value in properties do
		count += 1
		if count > MAX_PROPERTIES then
			return `at most {MAX_PROPERTIES} properties`
		end
		if type(key) ~= "string" or string.match(key, "^%a[%w_]*$") == nil or #key > 40 then
			return `property key "{tostring(key)}" must use letters, digits or _ (PascalCase like ItemId), starting with a letter, 40 characters at most`
		end
		local kind = type(value)
		if kind == "string" then
			local length = textLength(value)
			if length == nil or length > MAX_TEXT then
				return `property "{key}" must be valid text of {MAX_TEXT} characters at most`
			end
		elseif kind == "number" then
			if not isFiniteNumber(value) then
				return `property "{key}" must be a finite number`
			end
		elseif kind ~= "boolean" then
			return `property "{key}" must be a string, number or boolean (no tables)`
		end
	end
	return nil
end

-- Cuts text to at most `max` characters without splitting a UTF-8 sequence.
function Events.trimText(text: string, max: number): string
	if utf8.len(text) == nil then
		text = string.gsub(text, "[\128-\255]", "?")
	end
	if (utf8.len(text) :: number) <= max then
		return text
	end
	local cut = utf8.offset(text, max + 1)
	return string.sub(text, 1, (cut :: number) - 1)
end

function Events.new(deps: Deps): Tracker
	return setmetatable({ deps = deps }, Tracker)
end

type Fields = {
	category: string,
	name: string,
	player: any,
	needsPlayer: boolean?,
	value: number?,
	currency: string?,
	properties: any,
	id: string?,
}

-- The single place an event is checked and queued. Returns true when queued.
function Tracker.emit(self: Tracker, fields: Fields): boolean
	local deps = self.deps
	local problem = Events.checkName(fields.name) or Events.checkProperties(fields.properties)
	if problem == nil and fields.value ~= nil and not isFiniteNumber(fields.value) then
		problem = "value must be a finite number"
	end
	if problem == nil and fields.currency ~= nil then
		local currency = fields.currency :: string
		if type(currency) ~= "string" or #currency < 1 or #currency > MAX_CURRENCY then
			problem = `currency must be 1 to {MAX_CURRENCY} characters`
		end
	end
	local userId: string? = nil
	if problem == nil and fields.player ~= nil then
		local reason
		userId, reason = deps.userIdOf(fields.player)
		problem = reason
	end
	if problem == nil and fields.needsPlayer and userId == nil then
		problem = `{fields.category} events need a player`
	end
	if problem then
		deps.reject(`{fields.category} "{tostring(fields.name)}": {problem}`)
		return false
	end
	local properties = fields.properties
	if properties ~= nil and next(properties) == nil then
		properties = nil
	end
	deps.enqueue({
		id = fields.id or deps.guid(),
		category = fields.category,
		name = fields.name,
		ts = deps.nowMs(),
		userId = userId,
		sessionId = if userId then deps.sessionIdOf(userId) else nil,
		value = fields.value,
		currency = fields.currency,
		properties = properties,
	})
	return true
end

local function joinParts(...: string?): string
	local parts = {}
	for index = 1, select("#", ...) do
		local part = select(index, ...)
		if part ~= nil then
			table.insert(parts, tostring(part))
		end
	end
	return table.concat(parts, ":")
end

local function oneOf(value: any, allowed: { string }): boolean
	return table.find(allowed, value) ~= nil
end

function Tracker.design(self: Tracker, player: any, name: string, value: number?, properties: Properties?): boolean
	return self:emit({ category = "design", name = name, player = player, value = value, properties = properties })
end

-- status: "Start" | "Complete" | "Fail"; up to three levels, e.g. ("Complete", "World1", "Level3").
function Tracker.progression(
	self: Tracker,
	player: any,
	status: string,
	p1: string,
	p2: string?,
	p3: string?,
	score: number?,
	properties: Properties?
): boolean
	if not oneOf(status, { "Start", "Complete", "Fail" }) then
		self.deps.reject(`progression: status must be "Start", "Complete" or "Fail", got "{tostring(status)}"`)
		return false
	end
	if p1 == nil or (p3 ~= nil and p2 == nil) then
		self.deps.reject("progression: give the levels in order, starting with the first")
		return false
	end
	return self:emit({
		category = "progression",
		name = joinParts(status, p1, p2, p3),
		player = player,
		needsPlayer = true,
		value = score,
		properties = properties,
	})
end

-- flow: "Source" (gained) | "Sink" (spent); name becomes "Flow:Currency:ItemType:ItemId".
function Tracker.resource(
	self: Tracker,
	player: any,
	flow: string,
	currency: string,
	amount: number,
	itemType: string,
	itemId: string,
	properties: Properties?
): boolean
	if not oneOf(flow, { "Source", "Sink" }) then
		self.deps.reject(`resource: flow must be "Source" or "Sink", got "{tostring(flow)}"`)
		return false
	end
	if not isFiniteNumber(amount) or amount <= 0 then
		self.deps.reject("resource: amount must be a positive number")
		return false
	end
	return self:emit({
		category = "resource",
		name = joinParts(flow, currency, itemType, itemId),
		player = player,
		value = amount,
		currency = currency,
		properties = properties,
	})
end

-- A Robux purchase. name is "ItemType:ItemId", e.g. "GamePass:123" or "DeveloperProduct:456".
function Tracker.purchase(
	self: Tracker,
	player: any,
	itemType: string,
	itemId: string,
	robux: number,
	properties: Properties?,
	id: string?
): boolean
	if not isFiniteNumber(robux) or robux < 0 then
		self.deps.reject("purchase: robux must be zero or more")
		return false
	end
	return self:emit({
		category = "purchase",
		name = joinParts(itemType, itemId),
		player = player,
		needsPlayer = true,
		value = robux,
		currency = "Robux",
		properties = properties,
		id = id,
	})
end

-- name like "Shop:Checkout"; message is trimmed to 200 characters and sent as a property.
function Tracker.error(self: Tracker, player: any, name: string, message: string?, properties: Properties?): boolean
	local props: { [string]: any } = {}
	if properties then
		for key, value in properties do
			props[key] = value
		end
	end
	if type(message) == "string" and message ~= "" then
		props.message = Events.trimText(message, MAX_TEXT)
	end
	return self:emit({ category = "error", name = name, player = player, properties = props })
end

-- Server-wide measurement (no player), e.g. ("Server:FPS", 58.2).
function Tracker.performance(self: Tracker, name: string, value: number, properties: Properties?): boolean
	return self:emit({ category = "performance", name = name, value = value, properties = properties })
end

-- One step of a funnel: name "Funnel:StepName", value = step number (1, 2, ...).
function Tracker.funnel(
	self: Tracker,
	player: any,
	funnel: string,
	step: number,
	stepName: string,
	properties: Properties?
): boolean
	if not isFiniteNumber(step) or step < 1 or step % 1 ~= 0 then
		self.deps.reject("funnel: step must be a whole number starting at 1")
		return false
	end
	return self:emit({
		category = "funnel",
		name = joinParts(funnel, stepName),
		player = player,
		needsPlayer = true,
		value = step,
		properties = properties,
	})
end

function Tracker.exposure(self: Tracker, player: any, experimentKey: string, variant: string): boolean
	return self:emit({
		category = "exposure",
		name = experimentKey,
		player = player,
		needsPlayer = true,
		properties = { variant = Events.trimText(variant, MAX_TEXT) },
	})
end

function Tracker.sessionStart(self: Tracker, player: any): boolean
	return self:emit({ category = "session_start", name = "Session", player = player, needsPlayer = true })
end

function Tracker.sessionEnd(self: Tracker, player: any, seconds: number): boolean
	return self:emit({
		category = "session_end",
		name = "Session",
		player = player,
		needsPlayer = true,
		value = math.max(0, math.floor(seconds)),
	})
end

return Events
