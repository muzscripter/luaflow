-- Read-only views of the open place for the person's AI tool: instances, properties, script
-- source, search, the Output log, and starting or stopping a Run test. Nothing here edits the
-- place; edits go through Changes after approval.
local LogService = game:GetService("LogService")
local RunService = game:GetService("RunService")

local Changes = require(script.Parent.Changes)

local PlaceTools = {}

local SERVICES = {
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
	"TextChatService",
}
local MAX_CHILDREN = 200
local COMMON_PROPERTIES = {
	"Name",
	"ClassName",
	"Archivable",
	"Enabled",
	"Disabled",
	"RunContext",
	"Value",
	"Position",
	"Size",
	"CFrame",
	"Anchored",
	"CanCollide",
	"Transparency",
	"Color",
	"Material",
	"Text",
	"Visible",
	"MaxPlayers",
	"PrimaryPart",
}

local function must(path: string?): Instance
	local target = Changes.resolve(path)
	if not target then
		error("Nothing at " .. tostring(path) .. " in the open place.")
	end
	return target
end

local function describe(item: Instance, depth: number): { [string]: any }
	local entry: { [string]: any } = { name = item.Name, className = item.ClassName, childCount = #item:GetChildren() }
	if depth > 1 then
		local children = {}
		for index, child in item:GetChildren() do
			if index > MAX_CHILDREN then
				break
			end
			table.insert(children, describe(child, depth - 1))
		end
		entry.children = children
	end
	return entry
end

function PlaceTools.listInstances(args: { [string]: any }): any
	local depth = math.clamp(tonumber(args.depth) or 1, 1, 3)
	if type(args.path) ~= "string" or args.path == "" then
		local services = {}
		for _, name in SERVICES do
			local found, service = pcall(function()
				return game:GetService(name)
			end)
			if found and service then
				table.insert(services, describe(service, depth))
			end
		end
		return { path = "game", children = services }
	end
	local target = must(args.path)
	local entry = describe(target, depth + 1)
	entry.path = target:GetFullName()
	return entry
end

function PlaceTools.getProperties(args: { [string]: any }): any
	local target = must(args.path)
	local properties: { [string]: any } = {}
	for _, name in COMMON_PROPERTIES do
		local read, value = pcall(function()
			return (target :: any)[name]
		end)
		if read and value ~= nil then
			properties[name] = if typeof(value) == "Instance" then value:GetFullName() else tostring(value)
		end
	end
	local attributes = {}
	for key, value in target:GetAttributes() do
		attributes[key] = tostring(value)
	end
	return { path = target:GetFullName(), properties = properties, attributes = attributes }
end

function PlaceTools.readSource(args: { [string]: any }): any
	local target = must(args.path)
	if not target:IsA("LuaSourceContainer") then
		error(target:GetFullName() .. " is a " .. target.ClassName .. ", not a script.")
	end
	local lines = string.split(Changes.readSource(target), "\n")
	local first = math.max(1, tonumber(args.startLine) or 1)
	local last = math.min(#lines, tonumber(args.endLine) or #lines, first + 1999)
	local out = {}
	for index = first, last do
		table.insert(out, index .. "\t" .. lines[index])
	end
	return {
		path = target:GetFullName(),
		className = target.ClassName,
		lineCount = #lines,
		startLine = first,
		endLine = last,
		source = table.concat(out, "\n"),
	}
end

function PlaceTools.find(args: { [string]: any }): any
	local query = string.lower(tostring(args.query or ""))
	if query == "" then
		error("query is empty.")
	end
	local limit = math.clamp(tonumber(args.limit) or 50, 1, 200)
	local matches = {}
	for _, name in SERVICES do
		local found, service = pcall(function()
			return game:GetService(name)
		end)
		if found and service then
			for _, item in service:GetDescendants() do
				if #matches >= limit then
					return { matches = matches, truncated = true }
				end
				if args["in"] == "names" then
					if string.find(string.lower(item.Name), query, 1, true) then
						table.insert(matches, { path = item:GetFullName(), className = item.ClassName })
					end
				elseif item:IsA("LuaSourceContainer") then
					local read, source = pcall(Changes.readSource, item)
					if read then
						for number, line in string.split(source, "\n") do
							if string.find(string.lower(line), query, 1, true) then
								table.insert(matches, { path = item:GetFullName(), line = number, text = string.sub(line, 1, 200) })
								if #matches >= limit then
									break
								end
							end
						end
					end
				end
			end
		end
	end
	return { matches = matches, truncated = false }
end

local MESSAGE_KINDS = {
	[Enum.MessageType.MessageOutput] = "output",
	[Enum.MessageType.MessageInfo] = "info",
	[Enum.MessageType.MessageWarning] = "warning",
	[Enum.MessageType.MessageError] = "error",
}

function PlaceTools.logs(args: { [string]: any }): any
	local limit = math.clamp(tonumber(args.limit) or 100, 1, 500)
	local history = LogService:GetLogHistory()
	local out = {}
	for index = math.max(1, #history - limit + 1), #history do
		local entry = history[index]
		table.insert(out, { kind = MESSAGE_KINDS[entry.messageType] or "output", text = string.sub(entry.message, 1, 500) })
	end
	return { lines = out }
end

-- A server-only Run test (no player). Play with a character is started by the person.
function PlaceTools.playtest(args: { [string]: any }): any
	if args.action == "stop" then
		local stopped = pcall(function()
			RunService:Stop()
		end)
		return { ok = stopped, message = if stopped then "Stopped the test." else "No test was running." }
	end
	if RunService:IsRunning() then
		return { ok = false, message = "A test is already running." }
	end
	local started, problem = pcall(function()
		RunService:Run()
	end)
	return { ok = started, message = if started then "Started a Run test. Read get_output_log in a few seconds." else "Studio did not start the test: " .. tostring(problem) }
end

return PlaceTools
