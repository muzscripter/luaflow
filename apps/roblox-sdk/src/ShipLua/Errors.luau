--!strict
-- Optional ScriptContext.Error reporting for server scripts. Sends at most 10 distinct errors per
-- server per minute, each message once per minute, trimmed to 200 characters, with player names
-- replaced and no stack trace.

local Errors = {}
Errors.__index = Errors

Errors.MAX_PER_WINDOW = 10
Errors.WINDOW_SECONDS = 60
Errors.MAX_MESSAGE = 200

export type Deps = {
	now: () -> number,
	-- Replaces anything that names a player (names, display names) in the text.
	scrub: (text: string) -> string,
	track: (name: string, message: string, properties: any) -> boolean,
}

export type Errors = typeof(setmetatable(
	{} :: { deps: Deps, windowStart: number, seen: { [string]: boolean }, sent: number, suppressed: number },
	Errors
))

function Errors.new(deps: Deps): Errors
	return setmetatable({ deps = deps, windowStart = deps.now(), seen = {}, sent = 0, suppressed = 0 }, Errors)
end

local function trim(text: string, max: number): string
	if utf8.len(text) == nil then
		text = string.gsub(text, "[\128-\255]", "?")
	end
	if (utf8.len(text) :: number) <= max then
		return text
	end
	return string.sub(text, 1, (utf8.offset(text, max + 1) :: number) - 1)
end

-- Handles one ScriptContext.Error. Returns true when it was sent.
function Errors.report(self: Errors, message: any, scriptName: string?): boolean
	if type(message) ~= "string" or message == "" then
		return false
	end
	local now = self.deps.now()
	if now - self.windowStart >= Errors.WINDOW_SECONDS then
		self.windowStart = now
		self.seen = {}
		self.sent = 0
	end
	local text = trim(self.deps.scrub(message), Errors.MAX_MESSAGE)
	if self.seen[text] or self.sent >= Errors.MAX_PER_WINDOW then
		self.suppressed += 1
		return false
	end
	self.seen[text] = true
	self.sent += 1
	local properties = nil
	if scriptName and scriptName ~= "" then
		properties = { script = trim(self.deps.scrub(scriptName), Errors.MAX_MESSAGE) }
	end
	return self.deps.track("Server:ScriptError", text, properties)
end

return Errors
