--!strict
-- Options for ShipLua.init: defaults and validation. Pure Luau, no Roblox services.

local Config = {}

Config.SDK_NAME = "shiplua-roblox"
Config.SDK_VERSION = "0.1.0"
-- Filled in when the SDK is downloaded from your ShipLua site; otherwise pass `endpoint`.
Config.DEFAULT_ENDPOINT = "__SHIPLUA_API_BASE__"
Config.SECRET_NAME = "shiplua_ingest_key"
Config.KEY_PREFIX = "slk_"
Config.TEST_KEY_PREFIX = "slk_test_"

export type Options = {
	endpoint: string?,
	key: string?,
	build: string?,
	debug: boolean?,
	maxQueueSize: number?,
	flushSeconds: number?,
	autoTrackSessions: boolean?,
	autoTrackGamePasses: boolean?,
	trackPerformance: boolean?,
	trackErrors: boolean?,
	remoteConfig: boolean?,
	shutdownBudgetSeconds: number?,
}

export type Config = {
	endpoint: string,
	key: string?,
	build: string?,
	debug: boolean,
	maxQueueSize: number,
	flushSeconds: number,
	autoTrackSessions: boolean,
	autoTrackGamePasses: boolean,
	trackPerformance: boolean,
	trackErrors: boolean,
	remoteConfig: boolean,
	shutdownBudgetSeconds: number,
}

type Rule = { kind: "string" | "boolean" | "number", min: number?, max: number?, default: any }

local RULES: { [string]: Rule } = {
	endpoint = { kind = "string", default = Config.DEFAULT_ENDPOINT },
	key = { kind = "string", default = nil },
	build = { kind = "string", min = 1, max = 40, default = nil },
	debug = { kind = "boolean", default = false },
	maxQueueSize = { kind = "number", min = 100, max = 10000, default = 2000 },
	flushSeconds = { kind = "number", min = 5, max = 300, default = 10 },
	autoTrackSessions = { kind = "boolean", default = true },
	autoTrackGamePasses = { kind = "boolean", default = true },
	trackPerformance = { kind = "boolean", default = false },
	trackErrors = { kind = "boolean", default = false },
	remoteConfig = { kind = "boolean", default = true },
	shutdownBudgetSeconds = { kind = "number", min = 1, max = 20, default = 15 },
}

local function checkValue(name: string, rule: Rule, value: any): string?
	if type(value) ~= rule.kind then
		return `option "{name}" must be a {rule.kind}`
	end
	if rule.kind == "number" then
		if value ~= value or value % 1 ~= 0 then
			return `option "{name}" must be a whole number`
		end
		if (rule.min and value < rule.min) or (rule.max and value > rule.max) then
			return `option "{name}" must be between {rule.min} and {rule.max}`
		end
	elseif rule.kind == "string" and rule.min then
		local length = utf8.len(value) or #value
		if length < (rule.min :: number) or length > (rule.max :: number) then
			return `option "{name}" must be {rule.min} to {rule.max} characters`
		end
	end
	return nil
end

-- Returns the resolved config, or nil and a message for the developer.
function Config.resolve(options: any): (Config?, string?)
	if options ~= nil and type(options) ~= "table" then
		return nil, "ShipLua.init expects a table of options"
	end
	local given: { [any]: any } = options or {}
	for name in given do
		if type(name) ~= "string" or RULES[name] == nil then
			return nil, `unknown option "{tostring(name)}"`
		end
	end
	local out: { [string]: any } = {}
	for name, rule in RULES do
		local value = given[name]
		if value == nil then
			out[name] = rule.default
		else
			local problem = checkValue(name, rule, value)
			if problem then
				return nil, problem
			end
			out[name] = value
		end
	end
	local endpoint = string.gsub(out.endpoint :: string, "/+$", "")
	if endpoint == Config.DEFAULT_ENDPOINT then
		return nil, 'pass endpoint = "https://<your ShipLua API host>" (or download the SDK from your ShipLua site)'
	end
	if string.match(endpoint, "^https://[%w%.%-]+[:%d]*[%w%-%._~/]*$") == nil then
		return nil, 'option "endpoint" must be an https:// URL without query, e.g. "https://api.example.com"'
	end
	out.endpoint = endpoint
	if out.key ~= nil and string.sub(out.key, 1, #Config.KEY_PREFIX) ~= Config.KEY_PREFIX then
		return nil, `option "key" must start with {Config.KEY_PREFIX}`
	end
	return (out :: any) :: Config, nil
end

function Config.isTestKey(key: string?): boolean
	return key ~= nil and string.sub(key, 1, #Config.TEST_KEY_PREFIX) == Config.TEST_KEY_PREFIX
end

return Config
