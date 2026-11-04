--!strict
-- Jump to the exact line a proposed change touches and select it in the script editor, so the
-- person sees what an Agent or a fix suggestion wants to change before pressing Allow or Apply.
-- Read-only: it opens and selects, it never edits.

local ScriptEditorService = game:GetService("ScriptEditorService")
local Changes = require(script.Parent.Changes)

local Highlight = {}

-- The 1-based line where `needle` starts in `source`, and how many lines it spans; nil when absent.
function Highlight.lineOf(source: string, needle: string?): (number?, number)
	if not needle or needle == "" then
		return nil, 1
	end
	local at = string.find(source, needle, 1, true)
	if not at then
		return nil, 1
	end
	local _, before = string.gsub(string.sub(source, 1, at - 1), "\n", "\n")
	local _, inside = string.gsub(needle, "\n", "\n")
	return before + 1, inside + 1
end

local function lineLength(source: string, line: number): number
	local index = 0
	for text in string.gmatch(source .. "\n", "([^\n]*)\n") do
		index += 1
		if index == line then
			return #text
		end
	end
	return 0
end

-- Open `target` at `line` and select `span` lines. Falls back to plugin:OpenScript, then to
-- selecting the script in Explorer, so a click always does something visible.
function Highlight.show(plugin: Plugin, target: Instance, line: number, span: number?)
	local first = math.max(1, math.floor(line))
	local last = first + math.max(1, span or 1) - 1
	local selected = pcall(function()
		ScriptEditorService:OpenScriptDocumentAsync(target :: any)
		local doc = ScriptEditorService:FindScriptDocument(target :: any)
		if not doc then
			error("no document")
		end
		local source = Changes.readSource(target)
		-- Cursor at the end of the last line, anchor at the start of the first: the lines show selected.
		doc:RequestSetSelectionAsync(last, lineLength(source, last) + 1, first, 1)
	end)
	if selected then
		return
	end
	local opened = pcall(function()
		plugin:OpenScript(target :: any, first)
	end)
	if not opened then
		game:GetService("Selection"):Set({ target })
	end
end

-- For an Agent's proposed edit: find the code it replaces (or the line it adds after) and show it.
-- Returns why it could not, or nil.
function Highlight.showChange(plugin: Plugin, change: Changes.Change): string?
	local target = Changes.resolve(change.path)
	if not target or not target:IsA("LuaSourceContainer") then
		return "That script is not in the place."
	end
	local source = Changes.readSource(target)
	local line, span = Highlight.lineOf(source, change.find or change.anchor)
	task.spawn(Highlight.show, plugin, target, line or 1, span)
	return nil
end

-- The first script edit in a list of changes, if any, for a "Show line" button.
function Highlight.firstEdit(changes: { Changes.Change }): Changes.Change?
	for _, change in changes do
		if change.path and (change.op == "edit_script" or change.op == "insert_after" or change.op == "prepend" or change.op == "set_source") then
			return change
		end
	end
	return nil
end

return Highlight
