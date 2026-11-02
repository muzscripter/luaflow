-- Finds the shipLua analytics SDK in the open place, and builds the changes that install or
-- update it from the shipLua site: a ModuleScript ShipLua with one child per module, the same
-- tree Rojo builds. They are applied only after the person approves them. The ingest key is
-- never added here.
local HttpService = game:GetService("HttpService")

local Sdk = {}

local CONTAINERS = { "ServerScriptService", "ServerStorage", "ReplicatedStorage" }

export type Files = { version: string, files: { [string]: string } }

local function versionOf(module: Instance): string?
	local config = module:FindFirstChild("Config")
	if not config or not config:IsA("ModuleScript") then
		return nil
	end
	local source = (config :: any).Source
	return if type(source) == "string" then string.match(source, 'SDK_VERSION%s*=%s*"([^"]+)"') else nil
end

-- The SDK module and its version, searching the usual places (and Wally's Packages folders).
function Sdk.find(): (Instance?, string?)
	for _, name in CONTAINERS do
		local found, service = pcall(function()
			return game:GetService(name)
		end)
		if found and service then
			for _, item in service:GetDescendants() do
				if item:IsA("ModuleScript") and string.lower(item.Name) == "shiplua" then
					local version = versionOf(item)
					if version then
						return item, version
					end
				end
			end
		end
	end
	return nil, nil
end

-- True when the SDK in the place still has the address placeholder: it was added from a
-- download that did not fill in the server address, so Init has nowhere to send events.
function Sdk.needsAddress(): boolean
	local module = Sdk.find()
	local config = module and module:FindFirstChild("Config")
	if not config or not config:IsA("ModuleScript") then
		return false
	end
	local source = (config :: any).Source
	-- Built in two parts, so filling in the plugin's own address never touches this text.
	local placeholder = "__SHIPLUA_" .. "API_BASE__"
	return type(source) == "string" and string.find(source, placeholder, 1, true) ~= nil
end

function Sdk.fetch(siteBase: string): (Files?, string?)
	local sent, result = pcall(function()
		return HttpService:RequestAsync({
			Url = string.gsub(siteBase, "/+$", "") .. "/sdk/shiplua-sdk.json",
			Method = "GET",
			Headers = { Accept = "application/json" },
		})
	end)
	if not sent or result.StatusCode ~= 200 then
		return nil, "The SDK could not be downloaded from shipLua. Check your connection and try again."
	end
	local parsed, value = pcall(function()
		return HttpService:JSONDecode(result.Body)
	end)
	if not parsed or type(value) ~= "table" or type(value.files) ~= "table" then
		return nil, "The SDK download was not in the expected format."
	end
	return value :: Files, nil
end

local function moduleName(file: string): string?
	return string.match(file, "^ShipLua/(%a+)%.luau$")
end

-- What installing or updating will do, one line per module.
function Sdk.describe(files: Files): { string }
	local existing = Sdk.find()
	local lines = {}
	table.insert(lines, if existing then "Update " .. existing:GetFullName() .. " to " .. files.version else "Add ServerScriptService.ShipLua (shipLua SDK " .. files.version .. ")")
	for file in files.files do
		local name = moduleName(file)
		if name and name ~= "init" then
			local child = existing and existing:FindFirstChild(name)
			table.insert(lines, (if child then "  update " else "  add ") .. name)
		end
	end
	table.sort(lines)
	return lines
end

-- The changes that install or update the SDK, for Changes.applyBatch (one undo step).
function Sdk.changes(files: Files): { { [string]: any } }
	local existing = Sdk.find()
	local root = if existing then existing:GetFullName() else "ServerScriptService.ShipLua"
	local changes = {}
	local init = files.files["ShipLua/init.luau"] or ""
	if existing then
		table.insert(changes, { op = "set_source", path = root, source = init })
	else
		table.insert(changes, { op = "create_script", parentPath = "ServerScriptService", name = "ShipLua", className = "ModuleScript", source = init })
	end
	local names = {}
	for file in files.files do
		local name = moduleName(file)
		if name and name ~= "init" then
			table.insert(names, name)
		end
	end
	table.sort(names)
	for _, name in names do
		local source = files.files["ShipLua/" .. name .. ".luau"]
		if existing and existing:FindFirstChild(name) then
			table.insert(changes, { op = "set_source", path = root .. "." .. name, source = source })
		else
			table.insert(changes, { op = "create_script", parentPath = root, name = name, className = "ModuleScript", source = source })
		end
	end
	return changes
end

return Sdk
