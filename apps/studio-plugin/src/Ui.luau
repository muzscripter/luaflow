-- Builds the panel out of plain instances. Colours come from the Studio theme (light or dark,
-- like Studio's own panels and the Claudio plugin muz picked as the reference), so the panel
-- looks native; shipLua's blue stays only as the small mark in the header. When the Studio
-- theme changes, Ui.C is refilled and the panel draws itself again (Ui.onThemeChanged).
local TweenService = game:GetService("TweenService")

local Ui = {}

local function rgb(hex: number): Color3
	return Color3.fromRGB(bit32.rshift(hex, 16), bit32.band(bit32.rshift(hex, 8), 0xFF), bit32.band(hex, 0xFF))
end

local function channel(value: number): number
	return if value <= 0.03928 then value / 12.92 else ((value + 0.055) / 1.055) ^ 2.4
end

local function luminance(colour: Color3): number
	return 0.2126 * channel(colour.R) + 0.7152 * channel(colour.G) + 0.0722 * channel(colour.B)
end

local function contrast(a: Color3, b: Color3): number
	local x, y = luminance(a), luminance(b)
	return (math.max(x, y) + 0.05) / (math.min(x, y) + 0.05)
end

-- Studio's dimmed text can be too faint to read; blend it toward the main text until it
-- reaches 4.5:1 against the panel.
local function readable(dim: Color3, full: Color3, back: Color3): Color3
	for step = 0, 20 do
		local blended = dim:Lerp(full, step / 20)
		if contrast(blended, back) >= 4.5 then
			return blended
		end
	end
	return full
end

-- shipLua's brand blue, kept for the header mark only.
Ui.BRAND = rgb(0x2F5BFF)

Ui.C = {} :: { [string]: Color3 }
local C = Ui.C

-- Fills Ui.C from the current Studio theme. Callers read Ui.C.* while drawing, so a redraw
-- after this picks the new colours up.
function Ui.refreshTheme()
	local ok, theme = pcall(function()
		return (settings().Studio :: any).Theme
	end)
	-- Looked up by name inside pcall: a colour this Studio doesn't know falls back instead of
	-- breaking the plugin.
	local function get(name: string, fallback: number, hover: boolean?): Color3
		if not ok or not theme then
			return rgb(fallback)
		end
		local got, value = pcall(function()
			local color = (Enum.StudioStyleGuideColor :: any)[name]
			local modifier = if hover then Enum.StudioStyleGuideModifier.Hover else Enum.StudioStyleGuideModifier.Default
			return theme:GetColor(color, modifier)
		end)
		return if got and typeof(value) == "Color3" then value else rgb(fallback)
	end
	C.bg = get("MainBackground", 0x2E2E2E)
	C.surface = get("Titlebar", 0x353535)
	C.surface2 = get("Button", 0x3C3C3C)
	C.surface3 = get("Button", 0x454545, true)
	C.input = get("InputFieldBackground", 0x252525)
	C.code = get("ScriptBackground", 0x252525)
	C.line = get("Border", 0x222222)
	C.lineStrong = get("ButtonBorder", 0x3F3F3F)
	C.fg = get("MainText", 0xEAEAEA)
	C.fg3 = get("DimmedText", 0x858585)
	C.fg2 = readable(C.fg3, C.fg, C.surface)
	C.brand = get("DialogMainButton", 0x0077D6)
	C.brandHover = get("DialogMainButton", 0x1A8BE3, true)
	C.onBrand = get("DialogMainButtonText", 0xFFFFFF)
	C.accent = get("LinkText", 0x35B5FF)
	C.danger = get("ErrorText", 0xFF4444)
	local dark = luminance(C.bg) < 0.5
	-- Green and coral read on both themes; DESIGN.md has no yellow.
	C.ok = if dark then rgb(0x62C776) else rgb(0x188038)
	C.warn = if dark then rgb(0xEB9F86) else rgb(0xB4532A)
end
Ui.refreshTheme()

-- Calls `redraw` after the Studio theme changes (light/dark), with Ui.C already refilled.
function Ui.onThemeChanged(redraw: () -> ()): RBXScriptConnection?
	local ok, connection = pcall(function()
		return (settings().Studio :: any).ThemeChanged:Connect(function()
			Ui.refreshTheme()
			redraw()
		end)
	end)
	return if ok then connection else nil
end

Ui.SEVERITY_COLORS = {
	CRITICAL = rgb(0xE5625E),
	HIGH = rgb(0xDC8A5A),
	MEDIUM = rgb(0xCFA64E),
	LOW = rgb(0x8394BD),
	INFO = rgb(0x71717A),
}

local order = 0
local function nextOrder(): number
	order += 1
	return order
end

local function corner(instance: Instance, radius: number)
	local round = Instance.new("UICorner")
	round.CornerRadius = UDim.new(0, radius)
	round.Parent = instance
end

local function padding(instance: Instance, x: number, y: number)
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, x)
	pad.PaddingRight = UDim.new(0, x)
	pad.PaddingTop = UDim.new(0, y)
	pad.PaddingBottom = UDim.new(0, y)
	pad.Parent = instance
end

-- A soft outline glow: a thin stroke in the accent colour, mostly transparent.
function Ui.glow(instance: GuiObject, color: Color3?, transparency: number?)
	local stroke = Instance.new("UIStroke")
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	stroke.Color = color or C.brand
	stroke.Transparency = transparency or 0.55
	stroke.Thickness = 1
	stroke.Parent = instance
	return stroke
end

function Ui.clear(container: Instance)
	for _, child in container:GetChildren() do
		if not child:IsA("UIListLayout") and not child:IsA("UIPadding") then
			child:Destroy()
		end
	end
end

function Ui.list(parent: Instance, gap: number?): Frame
	local frame = Instance.new("Frame")
	frame.BackgroundTransparency = 1
	frame.Size = UDim2.new(1, 0, 0, 0)
	frame.AutomaticSize = Enum.AutomaticSize.Y
	frame.LayoutOrder = nextOrder()
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, gap or 6)
	layout.Parent = frame
	frame.Parent = parent
	return frame
end

function Ui.row(parent: Instance): Frame
	local frame = Instance.new("Frame")
	frame.BackgroundTransparency = 1
	frame.Size = UDim2.new(1, 0, 0, 0)
	frame.AutomaticSize = Enum.AutomaticSize.Y
	frame.LayoutOrder = nextOrder()
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, 6)
	layout.Wraps = true
	layout.Parent = frame
	frame.Parent = parent
	return frame
end

export type TextOptions = {
	size: number?,
	bold: boolean?,
	color: Color3?,
	mono: boolean?,
	dim: boolean?,
}

function Ui.text(parent: Instance, text: string, options: TextOptions?): TextLabel
	local opts: TextOptions = options or {}
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.new(1, 0, 0, 0)
	label.AutomaticSize = Enum.AutomaticSize.Y
	label.TextWrapped = true
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.TextYAlignment = Enum.TextYAlignment.Top
	label.RichText = false
	label.Text = text
	label.TextSize = opts.size or 14
	label.Font = if opts.mono then Enum.Font.Code elseif opts.bold then Enum.Font.GothamBold else Enum.Font.Gotham
	label.TextColor3 = opts.color or if opts.dim then C.fg2 else C.fg
	label.LayoutOrder = nextOrder()
	label.Parent = parent
	return label
end

export type ButtonOptions = {
	primary: boolean?,
	width: number?,
	danger: boolean?,
}

function Ui.button(parent: Instance, text: string, onClick: () -> (), options: ButtonOptions?): TextButton
	local opts: ButtonOptions = options or {}
	local button = Instance.new("TextButton")
	button.AutoButtonColor = true
	button.Size = if opts.width then UDim2.new(0, opts.width, 0, 28) else UDim2.new(1, 0, 0, 32)
	button.AutomaticSize = if opts.width then Enum.AutomaticSize.X else Enum.AutomaticSize.None
	button.Text = text
	button.TextSize = 14
	button.Font = Enum.Font.GothamMedium
	button.BackgroundColor3 = if opts.primary then C.brand elseif opts.danger then C.surface3 else C.surface2
	button.TextColor3 = if opts.primary then C.onBrand elseif opts.danger then C.danger else C.fg
	button.BorderSizePixel = 0
	button.LayoutOrder = nextOrder()
	corner(button, 6)
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, 10)
	pad.PaddingRight = UDim.new(0, 10)
	pad.Parent = button
	if opts.primary then
		Ui.glow(button, C.brandHover, 0.35)
	else
		Ui.glow(button, C.lineStrong, 0)
	end
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

function Ui.input(parent: Instance, placeholder: string, multiline: boolean?): TextBox
	local box = Instance.new("TextBox")
	box.Size = UDim2.new(1, 0, 0, if multiline then 64 else 28)
	box.ClearTextOnFocus = false
	box.MultiLine = multiline == true
	box.TextWrapped = multiline == true
	box.TextXAlignment = Enum.TextXAlignment.Left
	box.TextYAlignment = if multiline then Enum.TextYAlignment.Top else Enum.TextYAlignment.Center
	box.PlaceholderText = placeholder
	box.Text = ""
	box.TextSize = 14
	box.Font = Enum.Font.Gotham
	box.BackgroundColor3 = C.input
	box.TextColor3 = C.fg
	box.PlaceholderColor3 = C.fg3
	box.BorderSizePixel = 0
	box.LayoutOrder = nextOrder()
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, 8)
	pad.PaddingRight = UDim.new(0, 8)
	pad.PaddingTop = UDim.new(0, 4)
	pad.Parent = box
	Ui.glow(box, C.lineStrong, 0)
	corner(box, 6)
	box.Parent = parent
	return box
end

-- Read-only text the user can select and copy (Studio plugins cannot open a browser).
function Ui.copyable(parent: Instance, text: string, mono: boolean?): TextBox
	local box = Ui.input(parent, "")
	box.Text = text
	box.TextEditable = false
	box.Font = if mono then Enum.Font.Code else Enum.Font.Gotham
	return box
end

-- A surface card with a soft outline; an accent tints the outline (and slightly the fill).
function Ui.card(parent: Instance, accent: Color3?): Frame
	local frame = Ui.list(parent, 5)
	frame.BackgroundTransparency = 0
	frame.BackgroundColor3 = if accent then C.surface:Lerp(accent, 0.06) else C.surface
	corner(frame, 8)
	padding(frame, 12, 10)
	Ui.glow(frame, accent or C.line, if accent then 0.5 else 0)
	return frame
end

-- A small pill. Used sparingly: severity on a finding, not decoration.
function Ui.badge(parent: Instance, text: string, color: Color3?): TextLabel
	local tint = color or C.fg2
	local label = Instance.new("TextLabel")
	label.Size = UDim2.new(0, 0, 0, 18)
	label.AutomaticSize = Enum.AutomaticSize.X
	label.BackgroundColor3 = tint
	label.BackgroundTransparency = 0.85
	label.BorderSizePixel = 0
	label.Text = string.upper(text)
	label.TextSize = 10
	label.Font = Enum.Font.GothamBold
	label.TextColor3 = tint
	label.LayoutOrder = nextOrder()
	corner(label, 9)
	padding(label, 7, 0)
	label.Parent = parent
	return label
end

-- A heading inside the panel, with an optional quiet line under it.
function Ui.section(parent: Instance, title: string, hint: string?): Frame
	local frame = Ui.list(parent, 2)
	local pad = Instance.new("UIPadding")
	pad.PaddingTop = UDim.new(0, 6)
	pad.Parent = frame
	Ui.text(frame, title, { bold = true, size = 14 })
	if hint then
		Ui.text(frame, hint, { size = 12, dim = true })
	end
	return frame
end

export type NoticeKind = "info" | "success" | "warning" | "error"
local NOTICE_COLORS: { [string]: string } = {
	info = "accent",
	success = "ok",
	warning = "warn",
	error = "danger",
}

-- A tinted box with one plain sentence: what happened, or what to do.
function Ui.notice(parent: Instance, kind: NoticeKind, text: string): Frame
	local color = C[NOTICE_COLORS[kind] or "accent"]
	local card = Ui.card(parent, color)
	Ui.text(card, text, { size = 13, color = if kind == "error" then C.fg else nil })
	return card
end

export type Tab = { id: string, label: string }

-- A segmented control: the selected tab is filled blue, the others are quiet text.
function Ui.tabs(parent: Instance, tabs: { Tab }, selected: string, onSelect: (id: string) -> ()): Frame
	local bar = Instance.new("Frame")
	bar.Size = UDim2.new(1, 0, 0, 32)
	bar.BackgroundColor3 = C.surface
	bar.BorderSizePixel = 0
	bar.LayoutOrder = nextOrder()
	corner(bar, 8)
	padding(bar, 3, 3)
	Ui.glow(bar, C.line, 0)
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, 3)
	layout.Parent = bar
	local width = 1 / #tabs
	for index, tab in tabs do
		local active = tab.id == selected
		local button = Instance.new("TextButton")
		button.Size = UDim2.new(width, -3, 1, 0)
		button.AutoButtonColor = not active
		button.Text = tab.label
		button.TextSize = 12
		button.Font = if active then Enum.Font.GothamBold else Enum.Font.GothamMedium
		button.BackgroundColor3 = if active then C.brand else C.surface
		button.BackgroundTransparency = if active then 0 else 1
		button.TextColor3 = if active then C.onBrand else C.fg2
		button.BorderSizePixel = 0
		button.LayoutOrder = index
		corner(button, 6)
		if active then
			Ui.glow(button, C.brandHover, 0.4)
		end
		button.Activated:Connect(function()
			onSelect(tab.id)
		end)
		button.Parent = bar
	end
	bar.Parent = parent
	return bar
end

export type Option = { id: string, label: string, detail: string?, recommended: boolean? }

-- One question with its answers as rows; the picked one is outlined in blue.
function Ui.choice(parent: Instance, options: { Option }, selected: string?, onSelect: (id: string) -> ()): Frame
	local frame = Ui.list(parent, 6)
	for _, option in options do
		local active = option.id == selected
		local button = Instance.new("TextButton")
		button.Size = UDim2.new(1, 0, 0, 0)
		button.AutomaticSize = Enum.AutomaticSize.Y
		button.BackgroundColor3 = if active then C.surface:Lerp(C.brand, 0.12) else C.surface
		button.BorderSizePixel = 0
		button.AutoButtonColor = true
		button.Text = ""
		button.LayoutOrder = nextOrder()
		corner(button, 8)
		padding(button, 12, 8)
		Ui.glow(button, if active then C.brand else C.line, if active then 0.2 else 0)
		local inner = Instance.new("UIListLayout")
		inner.SortOrder = Enum.SortOrder.LayoutOrder
		inner.Padding = UDim.new(0, 2)
		inner.Parent = button
		local title = Ui.text(button, (if active then "● " else "○ ") .. option.label .. (if option.recommended then "  (recommended)" else ""), { bold = active, size = 13 })
		title.Active = false
		if option.detail then
			local detail = Ui.text(button, option.detail, { size = 12, dim = true })
			detail.Active = false
		end
		button.Activated:Connect(function()
			onSelect(option.id)
		end)
		button.Parent = frame
	end
	return frame
end

export type Stat = { label: string, value: string, color: Color3? }

-- A row of small figures, for example "2 critical · 1 high".
function Ui.stats(parent: Instance, stats: { Stat }): Frame
	local row = Ui.row(parent)
	for _, stat in stats do
		local chip = Instance.new("Frame")
		chip.Size = UDim2.new(0, 0, 0, 36)
		chip.AutomaticSize = Enum.AutomaticSize.X
		chip.BackgroundColor3 = C.bg
		chip.BorderSizePixel = 0
		chip.LayoutOrder = nextOrder()
		corner(chip, 6)
		padding(chip, 8, 3)
		Ui.glow(chip, C.line, 0)
		local layout = Instance.new("UIListLayout")
		layout.SortOrder = Enum.SortOrder.LayoutOrder
		layout.Parent = chip
		local value = Ui.text(chip, stat.value, { bold = true, size = 15, color = stat.color })
		value.Size = UDim2.new(0, 0, 0, 0)
		value.AutomaticSize = Enum.AutomaticSize.XY
		value.TextWrapped = false
		local label = Ui.text(chip, stat.label, { size = 10, dim = true })
		label.Size = UDim2.new(0, 0, 0, 0)
		label.AutomaticSize = Enum.AutomaticSize.XY
		label.TextWrapped = false
		chip.Parent = row
	end
	return row
end

export type DiffLine = { kind: string, text: string }

-- A code diff: added lines green, removed lines red, context quiet. Monospace, copyable.
function Ui.diff(parent: Instance, lines: { DiffLine }): Frame
	local frame = Ui.list(parent, 0)
	frame.BackgroundTransparency = 0
	frame.BackgroundColor3 = C.code
	corner(frame, 6)
	padding(frame, 8, 6)
	Ui.glow(frame, C.line, 0)
	for _, line in lines do
		local color = if line.kind == "+" then C.ok elseif line.kind == "-" then C.danger elseif line.kind == "@" then C.accent else C.fg3
		local label = Ui.text(frame, (if line.kind == "@" then "" else line.kind .. " ") .. line.text, { mono = true, size = 12, color = color })
		label.TextWrapped = true
	end
	return frame
end

-- A row of small rounded suggestions under a message, like "Check this place".
function Ui.chips(parent: Instance): Frame
	local row = Ui.row(parent)
	local layout = row:FindFirstChildOfClass("UIListLayout")
	if layout then
		layout.Padding = UDim.new(0, 6)
	end
	return row
end

function Ui.chip(parent: Instance, text: string, onClick: () -> ()): TextButton
	local button = Instance.new("TextButton")
	button.AutoButtonColor = true
	button.Size = UDim2.new(0, 0, 0, 24)
	button.AutomaticSize = Enum.AutomaticSize.X
	button.Text = text
	button.TextSize = 13
	button.Font = Enum.Font.Gotham
	button.BackgroundColor3 = C.surface
	button.TextColor3 = C.fg
	button.BorderSizePixel = 0
	button.LayoutOrder = nextOrder()
	corner(button, 12)
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, 10)
	pad.PaddingRight = UDim.new(0, 10)
	pad.Parent = button
	Ui.glow(button, C.lineStrong, 0)
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

-- A quiet line of activity inside a reply: "● Read 42 scripts".
function Ui.step(parent: Instance, text: string, color: Color3?): TextLabel
	local label = Ui.text(parent, "● " .. text, { size = 12, dim = true })
	label.RichText = false
	if color then
		label.TextColor3 = color
	end
	return label
end

export type BubbleRole = "user" | "assistant"

-- One chat message. The person's own messages sit on the right in a filled bubble; shipLua's
-- replies are plain text on the panel, as in Studio's AI assistants.
function Ui.bubble(parent: Instance, role: BubbleRole, text: string): Frame
	local row = Instance.new("Frame")
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 0)
	row.AutomaticSize = Enum.AutomaticSize.Y
	row.LayoutOrder = nextOrder()
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.HorizontalAlignment = if role == "user" then Enum.HorizontalAlignment.Right else Enum.HorizontalAlignment.Left
	layout.Parent = row
	local bubble = Instance.new("Frame")
	bubble.Size = UDim2.new(if role == "user" then 0.85 else 1, 0, 0, 0)
	bubble.AutomaticSize = Enum.AutomaticSize.Y
	bubble.BorderSizePixel = 0
	bubble.LayoutOrder = 1
	local inner = Instance.new("UIListLayout")
	inner.SortOrder = Enum.SortOrder.LayoutOrder
	inner.Padding = UDim.new(0, 2)
	inner.Parent = bubble
	if role == "user" then
		bubble.BackgroundColor3 = C.input
		bubble.BackgroundTransparency = 0
		corner(bubble, 10)
		padding(bubble, 10, 7)
		Ui.glow(bubble, C.line, 0)
	else
		bubble.BackgroundTransparency = 1
		padding(bubble, 2, 2)
	end
	local label = Ui.text(bubble, text, { size = 13 })
	bubble.Parent = row
	row.Parent = parent
	return row
end

-- Each Agent keeps one colour, picked from its name, so its icon looks the same everywhere.
local AVATAR_COLORS = { 0xE0703A, 0x4C8DF6, 0x3FB27F, 0xC45BD8, 0xE5B13A, 0x4CB8C4, 0xE5625E, 0x8A8FF0 }

function Ui.avatarColor(name: string): Color3
	local sum = 0
	for i = 1, #name do
		sum = (sum * 31 + string.byte(name, i)) % 1000003
	end
	return rgb(AVATAR_COLORS[sum % #AVATAR_COLORS + 1])
end

-- A round icon with the Agent's first letter. `ring` draws the panel colour around it, so
-- stacked icons look cut out of each other.
function Ui.avatar(parent: Instance, name: string, size: number?, ring: boolean?): Frame
	local px = size or 18
	local dot = Instance.new("Frame")
	dot.Size = UDim2.fromOffset(px, px)
	dot.BackgroundColor3 = Ui.avatarColor(name)
	dot.BorderSizePixel = 0
	dot.LayoutOrder = nextOrder()
	corner(dot, px)
	if ring then
		local stroke = Instance.new("UIStroke")
		stroke.Color = C.bg
		stroke.Thickness = 2
		stroke.Parent = dot
	end
	local letter = Instance.new("TextLabel")
	letter.BackgroundTransparency = 1
	letter.Size = UDim2.fromScale(1, 1)
	letter.Text = string.upper(string.sub(name, 1, 1))
	letter.TextSize = math.floor(px * 0.6)
	letter.Font = Enum.Font.GothamBold
	letter.TextColor3 = Color3.new(1, 1, 1)
	letter.Parent = dot
	dot.Parent = parent
	return dot
end

-- Up to four icons overlapping, like a stack of senders.
function Ui.avatarStack(parent: Instance, names: { string }, size: number?): Frame
	local px = size or 18
	local stack = Instance.new("Frame")
	stack.BackgroundTransparency = 1
	stack.Size = UDim2.fromOffset(0, px)
	stack.AutomaticSize = Enum.AutomaticSize.X
	stack.LayoutOrder = nextOrder()
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.VerticalAlignment = Enum.VerticalAlignment.Center
	layout.Padding = UDim.new(0, -math.floor(px * 0.35))
	layout.Parent = stack
	for i = 1, math.min(#names, 4) do
		local dot = Ui.avatar(stack, names[i], px, true)
		dot.ZIndex = 10 - i
		dot.LayoutOrder = i
	end
	stack.Parent = parent
	return stack
end

-- "4 messages with (M) Mika and (Q) shipLua QA", or "5 messages with (stack) 5 agents" when
-- more than two sent them. Clicking it opens the messages.
function Ui.messageSummary(parent: Instance, count: number, names: { string }, onClick: (() -> ())?): TextButton
	local button = Instance.new("TextButton")
	button.AutoButtonColor = onClick ~= nil
	button.BackgroundTransparency = 1
	button.Text = ""
	button.Size = UDim2.new(1, 0, 0, 22)
	button.LayoutOrder = nextOrder()
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.VerticalAlignment = Enum.VerticalAlignment.Center
	layout.HorizontalAlignment = Enum.HorizontalAlignment.Center
	layout.Padding = UDim.new(0, 6)
	layout.Parent = button
	local function words(text: string, strong: boolean?)
		local label = Instance.new("TextLabel")
		label.BackgroundTransparency = 1
		label.AutomaticSize = Enum.AutomaticSize.X
		label.Size = UDim2.fromOffset(0, 18)
		label.Text = text
		label.TextSize = 12
		label.Font = if strong then Enum.Font.GothamMedium else Enum.Font.Gotham
		label.TextColor3 = if strong then C.fg else C.fg2
		label.LayoutOrder = nextOrder()
		label.Parent = button
	end
	words(count .. (if count == 1 then " message with" else " messages with"))
	if #names > 2 then
		Ui.avatarStack(button, names, 16)
		words(#names .. " agents", true)
	else
		for i, name in names do
			if i == 2 then
				words("and")
			end
			Ui.avatar(button, name, 16)
			words(name, true)
		end
	end
	if onClick then
		button.MouseButton1Click:Connect(onClick)
	end
	button.Parent = parent
	return button
end

-- One line someone sent: their icon and name on top, the text under it.
function Ui.agentMessage(parent: Instance, from: string, text: string, fromYou: boolean): Frame
	if fromYou then
		return Ui.bubble(parent, "user", text)
	end
	local block = Ui.list(parent, 3)
	local top = Ui.row(block)
	Ui.avatar(top, from, 16)
	local name = Ui.text(top, from, { size = 12, bold = true })
	name.AutomaticSize = Enum.AutomaticSize.XY
	name.Size = UDim2.fromOffset(0, 16)
	Ui.text(block, text, { size = 13 })
	return block
end

-- A line of text with a blue bar sliding under it, while something works.
function Ui.progress(parent: Instance, text: string): Frame
	local frame = Ui.list(parent, 4)
	Ui.text(frame, text, { size = 12, dim = true })
	local track = Instance.new("Frame")
	track.Size = UDim2.new(1, 0, 0, 3)
	track.BackgroundColor3 = C.surface2
	track.BorderSizePixel = 0
	track.ClipsDescendants = true
	track.LayoutOrder = nextOrder()
	corner(track, 2)
	local bar = Instance.new("Frame")
	bar.Size = UDim2.new(0.3, 0, 1, 0)
	bar.Position = UDim2.new(-0.3, 0, 0, 0)
	bar.BackgroundColor3 = C.brand
	bar.BorderSizePixel = 0
	corner(bar, 2)
	bar.Parent = track
	track.Parent = frame
	local info = TweenInfo.new(1.2, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1)
	TweenService:Create(bar, info, { Position = UDim2.new(1, 0, 0, 0) }):Play()
	return frame
end

-- A quiet message for an empty list.
function Ui.empty(parent: Instance, title: string, detail: string?): Frame
	local card = Ui.card(parent)
	local heading = Ui.text(card, title, { bold = true, size = 13 })
	heading.TextXAlignment = Enum.TextXAlignment.Center
	if detail then
		local text = Ui.text(card, detail, { size = 12, dim = true })
		text.TextXAlignment = Enum.TextXAlignment.Center
	end
	return card
end

-- The panel header: the shipLua name with a small blue mark, and an optional line under it.
function Ui.header(parent: Instance, title: string, subtitle: string?): Frame
	local frame = Ui.list(parent, 2)
	local top = Ui.row(frame)
	local mark = Instance.new("Frame")
	mark.Size = UDim2.new(0, 10, 0, 10)
	mark.BackgroundColor3 = Ui.BRAND
	mark.BorderSizePixel = 0
	mark.LayoutOrder = nextOrder()
	corner(mark, 5)
	Ui.glow(mark, Ui.BRAND, 0.2)
	mark.Parent = top
	local name = Ui.text(top, title, { size = 18, bold = true })
	name.Size = UDim2.new(1, -20, 0, 0)
	if subtitle then
		Ui.text(frame, subtitle, { size = 12, dim = true })
	end
	return frame
end

return Ui
