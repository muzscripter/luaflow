-- Reads the scripts (and the remotes, for the inventory) out of the open place.
-- Nothing is changed in the place.
local HttpService = game:GetService("HttpService")

local Snapshot = {}

local CONTAINERS = {
	"Workspace",
	"ReplicatedFirst",
	"ReplicatedStorage",
	"ServerScriptService",
	"ServerStorage",
	"StarterGui",
	"StarterPack",
	"StarterPlayer",
	"Lighting",
	"SoundService",
	"Teams",
	"Chat",
	"TextChatService",
}

local REMOTES = {
	RemoteEvent = true,
	RemoteFunction = true,
	UnreliableRemoteEvent = true,
	BindableEvent = true,
}

export type Result = {
	json: string?,
	scriptCount: number,
	byPath: { [string]: LuaSourceContainer },
	error: string?,
}

local function isEnabled(instance: Instance): boolean
	local ok, enabled = pcall(function()
		return (instance :: any).Enabled
	end)
	if ok and type(enabled) == "boolean" then
		return enabled
	end
	return true
end

local function runContext(instance: Instance): number?
	local ok, value = pcall(function()
		return (instance :: any).RunContext.Value
	end)
	if ok and type(value) == "number" then
		return value
	end
	return nil
end

function Snapshot.collect(): Result
	local scripts = {}
	local instances = {}
	local byPath: { [string]: LuaSourceContainer } = {}
	for _, name in CONTAINERS do
		local found, service = pcall(function()
			return game:GetService(name)
		end)
		if found and service then
			for _, item in service:GetDescendants() do
				if item:IsA("LuaSourceContainer") and (item:IsA("Script") or item:IsA("ModuleScript")) then
					local path = item:GetFullName()
					local readOk, source = pcall(function()
						return (item :: any).Source
					end)
					if readOk and type(source) == "string" then
						local entry: { [string]: any } = {
							path = path,
							className = item.ClassName,
							source = source,
						}
						if item.ClassName ~= "ModuleScript" then
							entry.disabled = not isEnabled(item)
						end
						if item.ClassName == "Script" then
							entry.runContext = runContext(item)
						end
						table.insert(scripts, entry)
						byPath[path] = item :: LuaSourceContainer
					end
				elseif REMOTES[item.ClassName] then
					table.insert(instances, { path = item:GetFullName(), className = item.ClassName })
				end
			end
		end
	end
	if #scripts == 0 then
		return { json = nil, scriptCount = 0, byPath = byPath, error = "This place has no scripts to check." }
	end
	local placeName = game.Name
	local encoded, json = pcall(function()
		return HttpService:JSONEncode({
			placeName = string.sub(placeName, 1, 100),
			scripts = scripts,
			instances = instances,
		})
	end)
	if not encoded then
		return { json = nil, scriptCount = #scripts, byPath = byPath, error = "A script contains text that could not be packaged. " .. tostring(json) }
	end
	return { json = json, scriptCount = #scripts, byPath = byPath, error = nil }
end

return Snapshot
