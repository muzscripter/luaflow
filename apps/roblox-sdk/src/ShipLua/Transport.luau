--!strict
-- Sends queued events to POST {endpoint}/v1/ingest/events in batches of at most 200 events and
-- 256 KB. Retries network errors, 5xx and 429 with exponential backoff and jitter (2 s to 60 s),
-- honours IngestResult.retryAfter, and never retries any other 4xx. A token bucket keeps one
-- game server near one request every 5 seconds. Pure Luau: HTTP comes in through deps.request.

local Transport = {}
Transport.__index = Transport

Transport.MAX_EVENTS = 200
-- Player feedback items per batch (INGEST_MAX_FEEDBACK); queue items with kind = "feedback".
Transport.MAX_FEEDBACK = 20
Transport.MAX_BYTES = 256 * 1024
Transport.BACKOFF_MIN = 2
Transport.BACKOFF_MAX = 60
Transport.BUCKET_SIZE = 3
Transport.REFILL_SECONDS = 5

-- status 0 means the request never got an HTTP answer (network, HttpService disabled, ...).
export type Response = { status: number, body: string?, headers: { [string]: string }?, error: string? }

export type Deps = {
	-- Sends JSON with the Authorization header; must not error.
	request: (method: string, path: string, body: string?) -> Response,
	encode: (value: any) -> string,
	decode: (text: string) -> any,
	now: () -> number,
	random: () -> number,
	log: (level: "debug" | "warn" | "error", message: string) -> (),
}

type Queue = {
	take: (self: any, count: number) -> { any },
	putBack: (self: any, events: { any }) -> (),
	size: (self: any) -> number,
}

export type Outcome = "sent" | "empty" | "waiting" | "retry" | "dropped" | "disabled"

type State = {
	deps: Deps,
	failures: number,
	nextAttemptAt: number,
	tokens: number,
	refilledAt: number,
	disabled: boolean,
	sentEvents: number,
	lastStatus: number?,
}

export type Transport = typeof(setmetatable({} :: State, Transport))

function Transport.new(deps: Deps): Transport
	return setmetatable({
		deps = deps,
		failures = 0,
		nextAttemptAt = 0,
		tokens = Transport.BUCKET_SIZE,
		refilledAt = deps.now(),
		disabled = false,
		sentEvents = 0,
		lastStatus = nil,
	}, Transport)
end

-- Seconds to wait after `failures` failed attempts in a row: 2, 4, 8, ... capped at 60, +/-25%.
function Transport.backoffSeconds(failures: number, random: number): number
	local base = math.min(Transport.BACKOFF_MAX, Transport.BACKOFF_MIN * 2 ^ math.max(0, failures - 1))
	local jittered = base * (0.75 + 0.5 * random)
	return math.clamp(jittered, Transport.BACKOFF_MIN, Transport.BACKOFF_MAX)
end

local function header(response: Response, name: string): string?
	if response.headers == nil then
		return nil
	end
	for key, value in response.headers :: { [string]: string } do
		if string.lower(key) == name then
			return value
		end
	end
	return nil
end

-- Encodes as many of `events` as fit in the limits. Returns the body and how many events it holds.
function Transport.encodeBatch(
	makeBatch: (events: { any }) -> any,
	events: { any },
	encode: (value: any) -> string,
	maxBytes: number
): (string?, number)
	local count = math.min(#events, Transport.MAX_EVENTS)
	local feedback = 0
	for index = 1, count do
		local item = events[index]
		if type(item) == "table" and item.kind == "feedback" then
			feedback += 1
			if feedback > Transport.MAX_FEEDBACK then
				count = index - 1
				break
			end
		end
	end
	while count > 0 do
		local slice = table.move(events, 1, count, 1, {})
		local body = encode(makeBatch(slice))
		if #body <= maxBytes then
			return body, count
		end
		count = math.floor(count / 2)
	end
	return nil, 0
end

function Transport.refill(self: Transport)
	local now = self.deps.now()
	local gained = (now - self.refilledAt) / Transport.REFILL_SECONDS
	if gained > 0 then
		self.tokens = math.min(Transport.BUCKET_SIZE, self.tokens + gained)
		self.refilledAt = now
	end
end

-- True when a request may go out now (not backing off, and the rate limit allows it).
function Transport.ready(self: Transport): boolean
	if self.disabled or self.deps.now() < self.nextAttemptAt then
		return false
	end
	self:refill()
	return self.tokens >= 1
end

function Transport.disable(self: Transport, message: string)
	if not self.disabled then
		self.disabled = true
		self.deps.log("error", message)
	end
end

local function waitFor(self: Transport, seconds: number)
	self.nextAttemptAt = math.max(self.nextAttemptAt, self.deps.now() + seconds)
end

local function retryLater(self: Transport, response: Response, hint: number?)
	self.failures += 1
	local delay = Transport.backoffSeconds(self.failures, self.deps.random())
	if hint and hint > 0 then
		delay = math.min(math.max(delay, hint), 300)
	end
	waitFor(self, delay)
	local reason = if response.status == 0 then (response.error or "no answer") else `HTTP {response.status}`
	self.deps.log("debug", `ShipLua: send failed ({reason}); retrying in {math.floor(delay)} s`)
end

-- Reads IngestResult; returns retryAfter seconds when the server asks for a pause.
local function readResult(self: Transport, body: string?, batch: { any }): number?
	if body == nil or body == "" then
		return nil
	end
	local ok, result = pcall(self.deps.decode, body)
	if not ok or type(result) ~= "table" then
		return nil
	end
	if type(result.rejected) == "table" then
		for _, rejection in result.rejected do
			if type(rejection) == "table" then
				local event = batch[(tonumber(rejection.index) or -1) + 1]
				local reason = tostring(rejection.reason)
				local name = if string.sub(reason, 1, 9) == "feedback:"
					then "player feedback"
					elseif type(event) == "table" then `{event.category} "{event.name}"`
					else "event"
				self.deps.log("warn", `ShipLua: the server refused {name}: {reason}`)
			end
		end
	end
	return if type(result.retryAfter) == "number" then result.retryAfter else nil
end

-- Sends one batch from the queue. `force` skips the rate limit (used on shutdown).
function Transport.flush(self: Transport, queue: Queue, makeBatch: (events: { any }) -> any, force: boolean?): Outcome
	if self.disabled then
		return "disabled"
	end
	if queue:size() == 0 then
		return "empty"
	end
	if not force and not self:ready() then
		return "waiting"
	end
	local pending = queue:take(Transport.MAX_EVENTS)
	local body, count = Transport.encodeBatch(makeBatch, pending, self.deps.encode, Transport.MAX_BYTES)
	if body == nil then
		self.deps.log("warn", "ShipLua: dropped an event that could not be encoded within 256 KB")
		queue:putBack(table.move(pending, 2, #pending, 1, {}))
		return "dropped"
	end
	local batch = table.move(pending, 1, count, 1, {})
	queue:putBack(table.move(pending, count + 1, #pending, 1, {}))
	self.tokens = math.max(0, self.tokens - 1)

	local response = self.deps.request("POST", "/v1/ingest/events", body)
	self.lastStatus = response.status
	local status = response.status
	if status >= 200 and status < 300 then
		self.failures = 0
		self.sentEvents += count
		local pause = readResult(self, response.body, batch)
		if pause and pause > 0 then
			waitFor(self, math.min(pause, 300))
		end
		return "sent"
	end
	if status == 0 or status == 429 or status >= 500 then
		queue:putBack(batch)
		local hint = tonumber(header(response, "retry-after") or "")
		if status == 429 and response.body then
			hint = readResult(self, response.body, {}) or hint
		end
		retryLater(self, response, hint)
		return "retry"
	end
	if status == 401 or status == 403 then
		self:disable(
			`ShipLua: the ingest key was refused (HTTP {status}). Check the "ShipLuaIngestKey" secret and that the key is not revoked. Sending stops for this server.`
		)
		return "disabled"
	end
	self.deps.log("warn", `ShipLua: the server refused a batch of {count} events (HTTP {status}); it will not be retried`)
	return "dropped"
end

return Transport
