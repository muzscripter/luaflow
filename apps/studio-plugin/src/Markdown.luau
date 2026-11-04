-- Turns the Markdown in AI replies into what Studio can draw: RichText for paragraphs, headings,
-- lists and inline styles, plus separate pieces for tables and code blocks. Ported from Claudio's
-- Markdown.luau (alyssagithub/claudio, used with its owner's permission), without Vide.
-- Pure string work: no instances, so it can be checked on its own.
local Markdown = {}

export type Segment = {
	kind: "text" | "code" | "table",
	text: string,
	language: string?,
	rows: { { string } }?,
}

local MONO = 'font family="rbxasset://fonts/families/RobotoMono.json"'
local BARE_URL = "https?://[^%s<>\"'`]+"

function Markdown.escape(text: string): string
	return (string.gsub(string.gsub(string.gsub(text, "&", "&amp;"), "<", "&lt;"), ">", "&gt;"))
end

local function trimmedUrl(url: string): string
	return (string.gsub(url, "[%.,;:!%?%)%]%*_]+$", ""))
end

-- Bold, italics, strike-through and links; text must already be escaped.
function Markdown.inline(text: string): string
	local held: { string } = {}
	local function hold(rich: string): string
		table.insert(held, rich)
		return "\3" .. #held .. "\3"
	end
	local marked = string.gsub(text, "%[([^%]]-)%]%([^%)]-%)", function(label: string)
		return hold("<u>" .. label .. "</u>")
	end)
	marked = string.gsub(marked, BARE_URL, function(url: string)
		local kept = trimmedUrl(url)
		return hold("<u>" .. kept .. "</u>") .. string.sub(url, #kept + 1)
	end)
	marked = string.gsub(marked, "%*%*%*(.-)%*%*%*", "<b><i>%1</i></b>")
	marked = string.gsub(marked, "%*%*(.-)%*%*", "<b>%1</b>")
	marked = string.gsub(marked, "%f[%w_]__(.-)__%f[^%w_]", "<b>%1</b>")
	marked = string.gsub(marked, "%*([^%*\n]-)%*", "<i>%1</i>")
	marked = string.gsub(marked, "~~(.-)~~", "<s>%1</s>")
	return (string.gsub(marked, "\3(%d+)\3", function(index: string)
		return held[tonumber(index) :: number]
	end))
end

-- Inline code first (its insides stay as written), then the other inline styles.
function Markdown.coded(text: string): string
	local spans: { string } = {}
	local heldText = string.gsub(text, "`(.-)`", function(body: string)
		table.insert(spans, body)
		return "\2" .. #spans .. "\2"
	end)
	return (string.gsub(Markdown.inline(heldText), "\2(%d+)\2", function(index: string)
		return "<" .. MONO .. ">" .. spans[tonumber(index) :: number] .. "</font>"
	end))
end

-- Source numbers such as [1] or [2, 3] in a quieter colour, so the sentence reads first.
local function citations(text: string, dim: string?): string
	if not dim then
		return text
	end
	return (string.gsub(text, "%[(%d[%d,%s]*)%]", function(numbers: string)
		return '<font color="#' .. dim .. '">[' .. numbers .. "]</font>"
	end))
end

-- One block of plain Markdown (no tables or code fences) as RichText.
-- `size` is the body text size (headings get bigger), `dim` a hex colour for source numbers.
function Markdown.rich(text: string, size: number?, dim: string?): string
	local lines: { string } = {}
	for _, line in string.split(Markdown.escape(text), "\n") do
		if string.match(line, "^%s*[-*_][-*_%s]*$") and #(string.gsub(line, "%s", "")) >= 3 then
			table.insert(lines, "────────────")
			continue
		end
		local hashes, heading = string.match(line, "^(#+)%s+(.*)$")
		if hashes and heading then
			local raised = if #hashes == 1 then 4 elseif #hashes == 2 then 2 else 0
			local body = Markdown.coded(heading)
			if raised > 0 and size then
				line = '<font size="' .. (size + raised) .. '"><b>' .. body .. "</b></font>"
			else
				line = "<b>" .. body .. "</b>"
			end
			table.insert(lines, line)
			continue
		end
		line = string.gsub(line, "^(%s*)[%*%-]%s+%[([ xX])%]%s+", function(indent: string, mark: string)
			return indent .. (if mark == " " then "☐" else "☑") .. " "
		end)
		line = string.gsub(line, "^(%s*)[%*%-%+]%s+", "%1• ")
		line = string.gsub(line, "^&gt;%s?(.*)$", "▎ <i>%1</i>")
		table.insert(lines, citations(Markdown.coded(line), dim))
	end
	-- Runs of blank lines collapse to one, and the block loses blank edges.
	local joined = table.concat(lines, "\n")
	joined = string.gsub(joined, "\n%s*\n[%s\n]*", "\n\n")
	return (string.gsub(string.gsub(joined, "^%s+", ""), "%s+$", ""))
end

-- A table cell as RichText.
function Markdown.cell(text: string, dim: string?): string
	return citations(Markdown.coded(Markdown.escape(text)), dim)
end

local function isTableRow(line: string): boolean
	return string.match(line, "^%s*|.*|%s*$") ~= nil
end

local function isDivider(line: string): boolean
	return string.match(line, "^%s*|[%s:%-|]+|%s*$") ~= nil and string.find(line, "-", 1, true) ~= nil
end

local function cells(line: string): { string }
	local found = {}
	local inner = string.gsub(string.gsub(line, "^%s*|", ""), "|%s*$", "")
	for cell in string.gmatch(inner .. "|", "(.-)|") do
		table.insert(found, (string.gsub(string.gsub(cell, "^%s+", ""), "%s+$", "")))
	end
	return found
end

local function addTables(text: string, into: { Segment })
	local lines = string.split(text, "\n")
	local plain: { string } = {}
	local function flush()
		local joined = table.concat(plain, "\n")
		if string.match(joined, "%S") then
			table.insert(into, { kind = "text", text = (string.gsub(string.gsub(joined, "^%s+", ""), "%s+$", "")) })
		end
		plain = {}
	end
	local index = 1
	while index <= #lines do
		local line = lines[index]
		local nextLine = lines[index + 1]
		if not (isTableRow(line) and nextLine and isDivider(nextLine)) then
			table.insert(plain, line)
			index += 1
			continue
		end
		flush()
		local rows = { cells(line) }
		index += 2
		while index <= #lines and isTableRow(lines[index]) do
			table.insert(rows, cells(lines[index]))
			index += 1
		end
		table.insert(into, { kind = "table", text = "", rows = rows })
	end
	flush()
end

-- Splits a reply into text, table and code pieces, in order.
function Markdown.split(text: string): { Segment }
	local segments: { Segment } = {}
	local position = 1
	local search = 1
	while true do
		local fenceStart, fenceEnd, language, body = string.find(text, "```([%w_%-]*)\n?(.-)```", search)
		if not fenceStart or not fenceEnd or type(body) ~= "string" then
			break
		end
		local before = string.match(string.sub(text, 1, fenceStart - 1), "[^\n]*$") or ""
		if not string.match(before, "^[ \t]*$") then
			search = fenceStart + 3
			continue
		end
		addTables(string.sub(text, position, fenceStart - 1), segments)
		table.insert(segments, {
			kind = "code",
			text = (string.gsub(body, "%s+$", "")),
			language = if type(language) == "string" and language ~= "" then language else nil,
		})
		position = fenceEnd + 1
		search = position
	end
	addTables(string.sub(text, position), segments)
	return segments
end

return Markdown
