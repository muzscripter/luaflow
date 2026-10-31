-- Changes to the open place proposed by an assistant or by funnel setup. Every change gets a
-- diff before it is applied; a batch (one assistant reply) is applied as one undo step, and if
-- any change in it fails, everything already changed is put back and nothing is recorded.
local ChangeHistoryService = game:GetService("ChangeHistoryService")
local ScriptEditorService = game:GetService("ScriptEditorService")

local Changes = {}

export type Change = {
	op: string,
	path: string?,
	find: string?,
	replace: string?,
	source: string?,
	anchor: string?,
	text: string?,
	parentPath: string?,
	name: string?,
	className: string?,
	property: string?,
	value: any,
}

export type DiffLine = { kind: string, text: string }

export type Preview = { title: string, lines: { DiffLine }, error: string? }

local SCRIPT_CLASSES = { Script = true, LocalScript = true, ModuleScript = true }
local SAFE_CLASSES = {
	Folder = true,
	Configuration = true,
	RemoteEvent = true,
	RemoteFunction = true,
	UnreliableRemoteEvent = true,
	BindableEvent = true,
	BindableFunction = true,
	StringValue = true,
	IntValue = true,
	NumberValue = true,
	BoolValue = true,
	ObjectValue = true,
}
local ROBUX_WORDS = {
	"PromptProductPurchase",
	"PromptGamePassPurchase",
	"PromptPurchase",
	"PromptBundlePurchase",
	"PromptPremiumPurchase",
	"ProcessReceipt",
	"MarketplaceService",
}

-- "ServerScriptService.Combat" → the instance, or nil. Names that contain dots are not supported.
function Changes.resolve(path: string?): Instance?
	if type(path) ~= "string" or path == "" then
		return nil
	end
	local parts = string.split(path, ".")
	local first = parts[1]
	local found, current = pcall(function()
		return game:GetService(first)
	end)
	local node: Instance? = if found and current then current else game:FindFirstChild(first)
	for index = 2, #parts do
		if not node then
			return nil
		end
		node = node:FindFirstChild(parts[index])
	end
	return node
end

function Changes.readSource(target: Instance): string
	local read, current = pcall(function()
		return ScriptEditorService:GetEditorSource(target :: any)
	end)
	if read and type(current) == "string" then
		return current
	end
	return (target :: any).Source
end

local function count(text: string, needle: string): (number, number?)
	if needle == "" then
		return 0, nil
	end
	local total, first, from = 0, nil, 1
	while true do
		local at = string.find(text, needle, from, true)
		if not at then
			break
		end
		total += 1
		first = first or at
		from = at + #needle
		if total > 1 then
			break
		end
	end
	return total, first
end

-- The new text for one script edit, or nil and why.
function Changes.editedSource(change: Change, current: string): (string?, string?)
	if change.op == "set_source" then
		return change.source or "", nil
	elseif change.op == "prepend" then
		return (change.text or "") .. "\n" .. current, nil
	elseif change.op == "edit_script" then
		local matches, at = count(current, change.find or "")
		if matches ~= 1 or not at then
			return nil, if matches == 0 then "The code to replace is not in the script any more." else "The code to replace appears more than once."
		end
		return string.sub(current, 1, at - 1) .. (change.replace or "") .. string.sub(current, at + #(change.find or "")), nil
	elseif change.op == "insert_after" then
		local matches, at = count(current, change.anchor or "")
		if matches ~= 1 or not at then
			return nil, if matches == 0 then "The line to add after is not in the script any more." else "The line to add after appears more than once."
		end
		local lineEnd = string.find(current, "\n", at + #(change.anchor or ""), true)
		if not lineEnd then
			return current .. "\n" .. (change.text or ""), nil
		end
		return string.sub(current, 1, lineEnd) .. (change.text or "") .. "\n" .. string.sub(current, lineEnd + 1), nil
	end
	return nil, "Not a script edit."
end

-- Unchanged lines at the start and end are folded; the rest shows as removed and added.
function Changes.diff(before: string, after: string): { DiffLine }
	local a = if before == "" then {} else string.split(before, "\n")
	local b = string.split(after, "\n")
	local start = 1
	while start <= #a and start <= #b and a[start] == b[start] do
		start += 1
	end
	local endA, endB = #a, #b
	while endA >= start and endB >= start and a[endA] == b[endB] do
		endA -= 1
		endB -= 1
	end
	local lines: { DiffLine } = {}
	local from = math.max(1, start - 2)
	if from > 1 then
		table.insert(lines, { kind = "@", text = "line " .. from })
	end
	for index = from, start - 1 do
		table.insert(lines, { kind = " ", text = a[index] })
	end
	for index = start, endA do
		table.insert(lines, { kind = "-", text = a[index] })
	end
	for index = start, endB do
		table.insert(lines, { kind = "+", text = b[index] })
	end
	for index = endA + 1, math.min(#a, endA + 2) do
		table.insert(lines, { kind = " ", text = a[index] })
	end
	-- Long rewrites stay readable in a narrow panel.
	if #lines > 80 then
		local cut = {}
		for index = 1, 80 do
			cut[index] = lines[index]
		end
		table.insert(cut, { kind = "@", text = "… " .. (#lines - 80) .. " more lines" })
		return cut
	end
	return lines
end

-- Full names the batch creates, so later changes may put things inside them.
function Changes.created(changes: { Change }): { [string]: boolean }
	local pending: { [string]: boolean } = {}
	for _, change in changes do
		if (change.op == "create_script" or change.op == "create_instance") and change.parentPath and change.name then
			pending[change.parentPath .. "." .. change.name] = true
		end
	end
	return pending
end

function Changes.isScriptEdit(change: Change): boolean
	return change.op == "edit_script" or change.op == "set_source" or change.op == "insert_after" or change.op == "prepend"
end

local function hasRobuxWord(text: any): boolean
	if type(text) ~= "string" then
		return false
	end
	for _, word in ROBUX_WORDS do
		if string.find(text, word, 1, true) then
			return true
		end
	end
	return false
end

-- Code that touches purchases always waits for the person, in every approval mode. That
-- includes what a change replaces or removes: rewriting or deleting a receipt handler counts,
-- even when the new text never mentions purchases.
function Changes.touchesRobux(change: Change): boolean
	for _, text in { change.find, change.replace, change.source, change.text } do
		if hasRobuxWord(text) then
			return true
		end
	end
	local removes = change.op == "delete_instance"
	if not (removes or Changes.isScriptEdit(change)) then
		return false
	end
	local target = Changes.resolve(change.path)
	if not target then
		return false
	end
	local function purchaseScript(node: Instance): boolean
		return SCRIPT_CLASSES[node.ClassName] ~= nil and hasRobuxWord(Changes.readSource(node))
	end
	if purchaseScript(target) then
		return true
	end
	if removes then
		for _, node in target:GetDescendants() do
			if purchaseScript(node) then
				return true
			end
		end
	end
	return false
end

-- What one change would do, as a title and a diff, without changing anything. `pending` holds
-- the full names that earlier changes in the same batch create.
function Changes.preview(change: Change, pending: { [string]: boolean }?): Preview
	local function exists(path: string?): boolean
		return (pending ~= nil and path ~= nil and pending[path] == true) or Changes.resolve(path) ~= nil
	end
	if Changes.isScriptEdit(change) then
		local target = Changes.resolve(change.path)
		if not target or not SCRIPT_CLASSES[target.ClassName] then
			return { title = "Edit " .. tostring(change.path), lines = {}, error = "That script is not in the place." }
		end
		local current = Changes.readSource(target)
		local after, problem = Changes.editedSource(change, current)
		if not after then
			return { title = "Edit " .. tostring(change.path), lines = {}, error = problem }
		end
		return { title = "Edit " .. tostring(change.path), lines = Changes.diff(current, after) }
	elseif change.op == "create_script" then
		local title = "New " .. tostring(change.className) .. " " .. tostring(change.parentPath) .. "." .. tostring(change.name)
		if not exists(change.parentPath) then
			return { title = title, lines = {}, error = "The folder to put it in is not in the place." }
		end
		local parent = Changes.resolve(change.parentPath)
		if parent and parent:FindFirstChild(change.name or "") then
			return { title = title, lines = {}, error = "There is already something with that name there." }
		end
		if not SCRIPT_CLASSES[change.className or ""] then
			return { title = title, lines = {}, error = "Not a script class." }
		end
		return { title = title, lines = Changes.diff("", change.source or "") }
	elseif change.op == "create_instance" then
		local title = "New " .. tostring(change.className) .. " " .. tostring(change.parentPath) .. "." .. tostring(change.name)
		if not SAFE_CLASSES[change.className or ""] then
			return { title = title, lines = {}, error = "shipLua only creates folders, remotes and values this way." }
		end
		return { title = title, lines = {}, error = if exists(change.parentPath) then nil else "The parent is not in the place." }
	elseif change.op == "set_property" then
		local target = Changes.resolve(change.path)
		local title = "Set " .. tostring(change.path) .. "." .. tostring(change.property)
		if not target then
			return { title = title, lines = {}, error = "That instance is not in the place." }
		end
		local read, old = pcall(function()
			return (target :: any)[change.property]
		end)
		return {
			title = title,
			lines = { { kind = "-", text = if read then tostring(old) else "?" }, { kind = "+", text = tostring(change.value) } },
			error = if read then nil else "That property cannot be read.",
		}
	elseif change.op == "delete_instance" then
		local target = Changes.resolve(change.path)
		return { title = "Delete " .. tostring(change.path), lines = {}, error = if target then nil else "That instance is not in the place." }
	end
	return { title = tostring(change.op), lines = {}, error = "Unknown change." }
end

-- Plain words for what Studio said when an edit was refused.
function Changes.explain(problem: any): string
	local text = tostring(problem)
	local lower = string.lower(text)
	if string.find(lower, "inject", 1, true) or string.find(lower, "permission", 1, true) or string.find(lower, "not allowed", 1, true) then
		return "Studio blocked the edit. Allow script changes for shipLua: Plugins tab › Manage Plugins › shipLua › turn on Script Injection, then try again."
	end
	if string.find(lower, "draft", 1, true) or string.find(lower, "locked", 1, true) or string.find(lower, "collaborat", 1, true) then
		return "Someone else is editing this script, or it has drafts that are not committed (Team Create). Commit your drafts in the Drafts window or ask your collaborator, then try again."
	end
	return "Studio refused the change: " .. string.sub(text, 1, 200)
end

type Undo = () -> ()

-- Writes one script edit through the editor, recomputed from the text Studio hands over, so an
-- edit never lands on text other than what was checked. Returns the text it replaced.
local function writeSource(target: Instance, change: Change): string?
	local replaced: string? = nil
	ScriptEditorService:UpdateSourceAsync(target :: any, function(old: string): string?
		local after = Changes.editedSource(change, old)
		if after then
			replaced = old
		end
		return after
	end)
	return replaced
end

local function restoreSource(target: Instance, source: string)
	ScriptEditorService:UpdateSourceAsync(target :: any, function(): string?
		return source
	end)
end

-- Applies every change or none. Returns ok, a sentence for the person, and how many applied.
function Changes.applyBatch(summary: string, changes: { Change }): (boolean, string, number)
	-- Check everything first, so a bad change stops the batch before anything is touched.
	local pending = Changes.created(changes)
	for index, change in changes do
		local preview = Changes.preview(change, pending)
		if preview.error then
			return false, "Change " .. index .. " (" .. preview.title .. "): " .. preview.error .. " Nothing was changed.", 0
		end
	end
	local recording = ChangeHistoryService:TryBeginRecording("shipLua", "shipLua: " .. string.sub(summary, 1, 80))
	if not recording then
		return false, "Studio is busy (a test is running, or another plugin is changing the place). Stop it and try again. Nothing was changed.", 0
	end
	local undo: { Undo } = {}
	local applied = 0
	local ok, problem = pcall(function()
		for _, change in changes do
			if Changes.isScriptEdit(change) then
				local target = Changes.resolve(change.path) :: Instance
				local before = writeSource(target, change)
				if not before then
					error("The script changed while the edit was applied: " .. tostring(change.path))
				end
				local original: string = before
				table.insert(undo, function()
					restoreSource(target, original)
				end)
			elseif change.op == "create_script" then
				local created: any = Instance.new(change.className :: string)
				created.Name = change.name
				created.Source = change.source or ""
				created.Parent = Changes.resolve(change.parentPath)
				table.insert(undo, function()
					created:Destroy()
				end)
			elseif change.op == "create_instance" then
				local created = Instance.new(change.className :: string)
				created.Name = change.name :: string
				created.Parent = Changes.resolve(change.parentPath)
				table.insert(undo, function()
					created:Destroy()
				end)
			elseif change.op == "set_property" then
				local target = Changes.resolve(change.path) :: any
				local old = target[change.property]
				target[change.property] = change.value
				table.insert(undo, function()
					target[change.property] = old
				end)
			elseif change.op == "delete_instance" then
				local target = Changes.resolve(change.path) :: Instance
				local parent = target.Parent
				target.Parent = nil
				table.insert(undo, function()
					target.Parent = parent
				end)
			end
			applied += 1
		end
	end)
	if not ok then
		for index = #undo, 1, -1 do
			pcall(undo[index])
		end
		ChangeHistoryService:FinishRecording(recording, Enum.FinishRecordingOperation.Cancel)
		return false, Changes.explain(problem) .. " Everything in this change was put back.", 0
	end
	ChangeHistoryService:FinishRecording(recording, Enum.FinishRecordingOperation.Commit)
	return true, "Applied " .. applied .. (if applied == 1 then " change" else " changes") .. ". Ctrl+Z undoes all of it.", applied
end

return Changes
