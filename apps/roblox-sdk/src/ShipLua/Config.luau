--!strict
-- Options for ShipLua.Init: defaults and validation. Pure Luau, no Roblox services.
-- Options are documented in PascalCase (Endpoint, Build, Debug); camelCase is accepted too.

local Config = {}

Config.SDK_NAME = "shiplua-roblox"
Config.SDK_VERSION = "0.1.0"
-- Filled in when the SDK is downloaded from your ShipLua site; otherwise pass `Endpoint`.
Config.DEFAULT_ENDPOINT = "__SHIPLUA_API_BASE__"
Config.SECRET_NAME = "shiplua_ingest_key"
Config.KEY_PREFIX = "slk_"
Config.TEST_KEY_PREFIX = "slk_test_"

export type Options = {
	Endpoint: string?,
	Key: string?,
	Build: string?,
	Debug: boolean?,
	MaxQueueSize: number?,
	FlushSeconds: number?,
	AutoTrackSessions: boolean?,
	AutoTrackGamePasses: boolean?,
	TrackPerformance: boolean?,
	TrackErrors: boolean?,
	RemoteConfig: boolean?,
	ShutdownBudgetSeconds: number?,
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

-- "MaxQueueSize" and "maxQueueSize" both mean the internal maxQueueSize.
function Config.internalName(name: any): string?
	if type(name) ~= "string" or #name == 0 then
		return nil
	end
	return string.lower(string.sub(name, 1, 1)) .. string.sub(name, 2)
end

function Config.publicName(internal: string): string
	return string.upper(string.sub(internal, 1, 1)) .. string.sub(internal, 2)
end

local function checkValue(internal: string, rule: Rule, value: any): string?
	local name = Config.publicName(internal)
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
		return nil, "ShipLua.Init expects a table of options"
	end
	local given: { [any]: any } = {}
	for name, value in options or {} do
		local internal = Config.internalName(name)
		if internal == nil or RULES[internal] == nil then
			return nil, `unknown option "{tostring(name)}"`
		end
		if given[internal] ~= nil then
			return nil, `option "{Config.publicName(internal)}" was given twice`
		end
		given[internal] = value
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
		return nil, 'pass Endpoint = "https://<your ShipLua API host>" (or download the SDK from your ShipLua site)'
	end
	if string.match(endpoint, "^https://[%w%.%-]+[:%d]*[%w%-%._~/]*$") == nil then
		return nil, 'option "Endpoint" must be an https:// URL without query, e.g. "https://api.example.com"'
	end
	out.endpoint = endpoint
	if out.key ~= nil and string.sub(out.key, 1, #Config.KEY_PREFIX) ~= Config.KEY_PREFIX then
		return nil, `option "Key" must start with {Config.KEY_PREFIX}`
	end
	return (out :: any) :: Config, nil
end

function Config.isTestKey(key: string?): boolean
	return key ~= nil and string.sub(key, 1, #Config.TEST_KEY_PREFIX) == Config.TEST_KEY_PREFIX
end

return Config
