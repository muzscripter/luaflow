-- Builds the panel out of plain instances, in the look of the Claudio plugin (alyssagithub/claudio,
-- used with its owner's permission): Studio's own theme colours, Builder Sans text, Builder Icons,
-- 4 px buttons, 8 px cards and bubbles. The values below are taken from Claudio's App/Theme.luau
-- and App/Components/*.luau and drawn with plain instances instead of its Vide components, so the
-- rest of shipLua keeps working as it is. When the Studio theme changes, Ui.C is refilled and the
-- panel draws itself again (Ui.onThemeChanged).
local TweenService = game:GetService("TweenService")

local Markdown = require(script.Parent.Markdown)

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
-- reaches 4.5:1 against the panel (Claudio's Theme.Readable).
local function readable(dim: Color3, full: Color3, back: Color3): Color3
	for step = 0, 20 do
		local blended = dim:Lerp(full, step / 20)
		if contrast(blended, back) >= 4.5 then
			return blended
		end
	end
	return full
end

-- Claudio's sizes: body text 14, small text 12.
Ui.TEXT = 14
Ui.SMALL = 12

local function fontOf(name: string, fallback: Enum.Font): Font
	local ok, face = pcall(function()
		return Font.fromEnum((Enum.Font :: any)[name])
	end)
	return if ok and face then face else Font.fromEnum(fallback)
end
Ui.FONT = fontOf("BuilderSans", Enum.Font.Gotham)
Ui.MEDIUM = fontOf("BuilderSansMedium", Enum.Font.GothamMedium)
Ui.BOLD = fontOf("BuilderSansBold", Enum.Font.GothamBold)
Ui.MONO = Font.fromEnum(Enum.Font.Code)
-- Studio's built-in icon font. A name such as "gear" draws that icon (Claudio's Config.IconFont).
Ui.ICON_FONT = Font.new("rbxasset://LuaPackages/Packages/_Index/BuilderIcons/BuilderIcons/BuilderIcons.json", Enum.FontWeight.Regular)
Ui.ICONS = {
	Add = "plus-large",
	Settings = "gear",
	Close = "x",
	Down = "chevron-small-down",
	Right = "chevron-small-right",
	Chosen = "check",
	Copy = "two-stacked-squares",
	Retry = "arrow-clockwise",
	Send = "arrow-large-up",
	Stop = "stop-small",
	Back = "arrow-large-left",
	More = "three-dots-horizontal",
	Warning = "triangle-exclamation",
}

-- shipLua's brand blue, kept for the small mark only.
Ui.BRAND = rgb(0x2F5BFF)

Ui.C = {} :: { [string]: Color3 }
local C = Ui.C

-- Fills Ui.C from the current Studio theme, with the same mapping as Claudio's Theme.Guide.
-- Callers read Ui.C.* while drawing, so a redraw after this picks the new colours up.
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
	C.bg = get("MainBackground", 0x2E2E2E) -- Claudio Background
	C.surface = get("Titlebar", 0x353535) -- Claudio Panel
	C.button = get("Button", 0x3C3C3C)
	C.buttonText = get("ButtonText", 0xE6E6E6)
	C.surface2 = C.button
	C.surface3 = get("Button", 0x454545, true)
	C.input = get("InputFieldBackground", 0x252525)
	C.code = get("ScriptBackground", 0x252525)
	C.codeText = get("ScriptText", 0xCCCCCC)
	C.line = get("Border", 0x222222)
	C.lineStrong = get("ButtonBorder", 0x3F3F3F)
	C.fg = get("MainText", 0xEAEAEA)
	C.fg3 = get("DimmedText", 0x858585)
	C.fg2 = readable(C.fg3, C.fg, C.surface)
	C.brand = get("DialogMainButton", 0x0077D6) -- Claudio Accent
	C.brandHover = get("DialogMainButton", 0x1A8BE3, true)
	C.onBrand = get("DialogMainButtonText", 0xFFFFFF)
	C.accent = get("LinkText", 0x35B5FF)
	C.danger = get("ErrorText", 0xFF4444)
	C.added = get("DiffTextAdditionBackground", 0x2F4A35)
	C.removed = get("DiffTextDeletionBackground", 0x4E2C2C)
	local dark = luminance(C.bg) < 0.5
	C.ok = if dark then rgb(0x62C776) else rgb(0x188038) -- Claudio AddedText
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
Ui.nextOrder = nextOrder

local function corner(instance: Instance, radius: number)
	local round = Instance.new("UICorner")
	round.CornerRadius = UDim.new(0, radius)
	round.Parent = instance
end
Ui.corner = corner

local function padding(instance: Instance, x: number, y: number, right: number?, bottom: number?)
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, x)
	pad.PaddingRight = UDim.new(0, right or x)
	pad.PaddingTop = UDim.new(0, y)
	pad.PaddingBottom = UDim.new(0, bottom or y)
	pad.Parent = instance
end
Ui.padding = padding

local function hlist(instance: Instance, gap: number, align: Enum.VerticalAlignment?): UIListLayout
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.VerticalAlignment = align or Enum.VerticalAlignment.Center
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, gap)
	layout.Parent = instance
	return layout
end
Ui.hlist = hlist

-- Lets a child take the room left in its row or column (Claudio's UIFlexItem Fill).
function Ui.fill(instance: Instance)
	local flex = Instance.new("UIFlexItem")
	flex.FlexMode = Enum.UIFlexMode.Fill
	flex.Parent = instance
end

-- A thin outline. Kept for callers; Claudio only outlines what needs your attention.
function Ui.glow(instance: GuiObject, color: Color3?, transparency: number?)
	local stroke = Instance.new("UIStroke")
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	stroke.Color = color or C.line
	stroke.Transparency = transparency or 0
	stroke.Thickness = 1
	stroke.Parent = instance
	return stroke
end

-- Hover: fills `object` with `color` while the mouse is over it (Claudio's Covers.Hover).
local function hover(object: GuiObject, color: Color3, onChange: ((boolean) -> ())?)
	object.BackgroundColor3 = color
	object.MouseEnter:Connect(function()
		object.BackgroundTransparency = 0
		if onChange then
			onChange(true)
		end
	end)
	object.MouseLeave:Connect(function()
		object.BackgroundTransparency = 1
		if onChange then
			onChange(false)
		end
	end)
end

function Ui.clear(container: Instance)
	for _, child in container:GetChildren() do
		if not child:IsA("UIListLayout") and not child:IsA("UIPadding") and not child:IsA("UIFlexItem") then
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
	local layout = hlist(frame, 6)
	layout.Wraps = true
	frame.Parent = parent
	return frame
end

export type TextOptions = {
	size: number?,
	bold: boolean?,
	medium: boolean?,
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
	-- Claudio has two sizes; anything asked smaller than 13 is its small text.
	local size = opts.size or Ui.TEXT
	label.TextSize = if size >= 20 then size elseif size >= 15 then 15 elseif size >= 13 then Ui.TEXT else Ui.SMALL
	label.FontFace = if opts.mono then Ui.MONO elseif opts.bold then Ui.MEDIUM elseif opts.medium then Ui.MEDIUM else Ui.FONT
	if opts.mono then
		label.TextSize = Ui.SMALL
	end
	label.TextColor3 = opts.color or if opts.dim then C.fg2 else C.fg
	label.LayoutOrder = nextOrder()
	label.Parent = parent
	return label
end

-- One Builder Icons glyph (Claudio's Icon component).
function Ui.icon(parent: Instance, name: string, size: number?, color: Color3?): TextLabel
	local label = Instance.new("TextLabel")
	label.Name = "Icon"
	label.AutomaticSize = Enum.AutomaticSize.XY
	label.Size = UDim2.new()
	label.BackgroundTransparency = 1
	label.FontFace = Ui.ICON_FONT
	label.Text = name
	label.TextColor3 = color or C.fg2
	label.TextSize = size or Ui.TEXT
	label.LayoutOrder = nextOrder()
	label.Parent = parent
	return label
end

export type ButtonOptions = {
	primary: boolean?,
	width: number?,
	danger: boolean?,
	small: boolean?,
}

-- Claudio's Button: sized to its text, 4 px corners, 10 × 5 padding, Studio's button colours.
-- `width` is kept for callers and works as a minimum width.
function Ui.button(parent: Instance, text: string, onClick: () -> (), options: ButtonOptions?): TextButton
	local opts: ButtonOptions = options or {}
	local button = Instance.new("TextButton")
	button.Name = "Button"
	button.AutoButtonColor = true
	button.Size = UDim2.new()
	button.AutomaticSize = Enum.AutomaticSize.XY
	button.Text = text
	button.TextSize = if opts.small then Ui.SMALL else Ui.TEXT
	button.FontFace = Ui.MEDIUM
	button.BackgroundColor3 = if opts.primary then C.brand else C.button
	button.TextColor3 = if opts.primary then C.onBrand elseif opts.danger then C.danger else C.buttonText
	button.BorderSizePixel = 0
	button.LayoutOrder = nextOrder()
	corner(button, 4)
	if opts.small then
		padding(button, 8, 3)
	else
		padding(button, 10, 5)
	end
	if opts.width then
		local limit = Instance.new("UISizeConstraint")
		limit.MinSize = Vector2.new(math.min(opts.width, 60), 0)
		limit.Parent = button
	end
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

export type IconButtonOptions = { size: number?, active: boolean?, color: Color3? }

-- Claudio's IconButton: a glyph that fills with the button colour under the mouse.
function Ui.iconButton(parent: Instance, icon: string, onClick: () -> (), options: IconButtonOptions?): TextButton
	local opts: IconButtonOptions = options or {}
	local room = opts.size or Ui.TEXT
	local button = Instance.new("TextButton")
	button.Name = "IconButton"
	button.Size = UDim2.fromOffset(room + 10, room + 6)
	button.BackgroundTransparency = 1
	button.BorderSizePixel = 0
	button.AutoButtonColor = false
	button.FontFace = Ui.ICON_FONT
	button.Text = icon
	button.TextSize = room
	local rest = opts.color or (if opts.active then C.brand else C.fg2)
	button.TextColor3 = rest
	button.LayoutOrder = nextOrder()
	corner(button, 4)
	hover(button, C.button, function(over)
		button.TextColor3 = if over and not opts.active then C.fg else rest
	end)
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

-- Claudio's pill (mode and model pickers under the input): small medium text with a chevron,
-- filled with the button colour under the mouse.
function Ui.pill(parent: Instance, text: string, onClick: () -> (), dim: boolean?): TextButton
	local button = Instance.new("TextButton")
	button.Name = "Pill"
	button.Size = UDim2.new()
	button.AutomaticSize = Enum.AutomaticSize.XY
	button.BackgroundTransparency = 1
	button.BorderSizePixel = 0
	button.AutoButtonColor = false
	button.Text = ""
	button.LayoutOrder = nextOrder()
	corner(button, 4)
	padding(button, 5, 2)
	hlist(button, 2)
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.AutomaticSize = Enum.AutomaticSize.XY
	label.Size = UDim2.new()
	label.Text = text
	label.TextSize = Ui.SMALL
	label.FontFace = Ui.MEDIUM
	label.TextColor3 = if dim then C.fg2 else C.fg
	label.LayoutOrder = 1
	label.Parent = button
	local chevron = Ui.icon(button, Ui.ICONS.Down, Ui.SMALL, C.fg2)
	chevron.LayoutOrder = 2
	hover(button, C.button, function(over)
		chevron.TextColor3 = if over then C.fg else C.fg2
		label.TextColor3 = if over or not dim then C.fg else C.fg2
	end)
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

-- Claudio's text box look: the input colour, 4 px corners, no outline.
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
	box.TextSize = Ui.TEXT
	box.FontFace = Ui.FONT
	box.BackgroundColor3 = C.input
	box.TextColor3 = C.fg
	box.PlaceholderColor3 = C.fg2
	box.BorderSizePixel = 0
	box.LayoutOrder = nextOrder()
	padding(box, 8, if multiline then 5 else 0)
	corner(box, 4)
	box.Parent = parent
	return box
end

-- Read-only text the user can select and copy (Studio plugins cannot open a browser).
function Ui.copyable(parent: Instance, text: string, mono: boolean?): TextBox
	local box = Ui.input(parent, "")
	box.Text = text
	box.TextEditable = false
	box.FontFace = if mono then Ui.MONO else Ui.FONT
	if mono then
		box.TextSize = Ui.SMALL
	end
	return box
end

-- Claudio's card: the panel colour, 8 px corners, 10 × 8 padding. Only a warning or an error
-- gets an outline; everything else stays flat, as in Claudio.
function Ui.card(parent: Instance, accent: Color3?): Frame
	local frame = Ui.list(parent, 6)
	frame.Name = "Card"
	frame.BackgroundTransparency = 0
	frame.BackgroundColor3 = C.surface
	corner(frame, 8)
	padding(frame, 10, 8)
	if accent and (accent == C.warn or accent == C.danger) then
		Ui.glow(frame, accent, 0.45)
	end
	return frame
end

-- A small pill. Used sparingly: severity on a finding, not decoration.
function Ui.badge(parent: Instance, text: string, color: Color3?): TextLabel
	local tint = color or C.fg2
	local label = Instance.new("TextLabel")
	label.Size = UDim2.new(0, 0, 0, 16)
	label.AutomaticSize = Enum.AutomaticSize.X
	label.BackgroundColor3 = tint
	label.BackgroundTransparency = 0.86
	label.BorderSizePixel = 0
	label.Text = string.upper(text)
	label.TextSize = 10
	label.FontFace = Ui.BOLD
	label.TextColor3 = tint
	label.LayoutOrder = nextOrder()
	corner(label, 8)
	padding(label, 6, 0)
	label.Parent = parent
	return label
end

-- A heading inside the panel, with an optional quiet line under it.
function Ui.section(parent: Instance, title: string, hint: string?): Frame
	local frame = Ui.list(parent, 2)
	local pad = Instance.new("UIPadding")
	pad.PaddingTop = UDim.new(0, 4)
	pad.Parent = frame
	Ui.text(frame, title, { bold = true })
	if hint then
		Ui.text(frame, hint, { size = 12, dim = true })
	end
	return frame
end

export type NoticeKind = "info" | "success" | "warning" | "error"

-- One plain sentence: what happened, or what to do. Errors and warnings are outlined.
function Ui.notice(parent: Instance, kind: NoticeKind, text: string): Frame
	local color = if kind == "error" then C.danger elseif kind == "warning" then C.warn else nil
	local card = Ui.card(parent, color)
	local line = Ui.row(card)
	local glyph = if kind == "error" or kind == "warning" then Ui.ICONS.Warning elseif kind == "success" then Ui.ICONS.Chosen else nil
	if glyph then
		Ui.icon(line, glyph, Ui.SMALL, color or C.ok)
	end
	local label = Ui.text(line, text, { size = 12 })
	label.Size = UDim2.new(1, if glyph then -20 else 0, 0, 0)
	return card
end

export type Tab = { id: string, label: string }

-- Kept for callers: a row of buttons where the picked one is the main colour.
function Ui.tabs(parent: Instance, tabs: { Tab }, selected: string, onSelect: (id: string) -> ()): Frame
	local bar = Ui.row(parent)
	for _, tab in tabs do
		Ui.button(bar, tab.label, function()
			onSelect(tab.id)
		end, { primary = tab.id == selected, small = true })
	end
	return bar
end

export type Option = { id: string, label: string, detail: string?, recommended: boolean? }

-- One question with its answers as rows (Claudio's mode menu rows): a check on the picked one.
function Ui.choice(parent: Instance, options: { Option }, selected: string?, onSelect: (id: string) -> ()): Frame
	local frame = Ui.list(parent, 2)
	frame.BackgroundTransparency = 0
	frame.BackgroundColor3 = C.surface
	corner(frame, 8)
	padding(frame, 4, 4)
	for _, option in options do
		local active = option.id == selected
		local button = Instance.new("TextButton")
		button.Size = UDim2.new(1, 0, 0, 0)
		button.AutomaticSize = Enum.AutomaticSize.Y
		button.BackgroundTransparency = if active then 0 else 1
		button.BorderSizePixel = 0
		button.AutoButtonColor = false
		button.Text = ""
		button.LayoutOrder = nextOrder()
		corner(button, 4)
		padding(button, 8, 5)
		if active then
			button.BackgroundColor3 = C.button
		else
			hover(button, C.button)
		end
		local inner = Instance.new("UIListLayout")
		inner.SortOrder = Enum.SortOrder.LayoutOrder
		inner.Padding = UDim.new(0, 1)
		inner.Parent = button
		local top = Ui.row(button)
		top.Active = false
		local title = Ui.text(top, option.label .. (if option.recommended then "  (recommended)" else ""), { medium = true, size = 13 })
		title.Size = UDim2.new(1, -24, 0, 0)
		if active then
			Ui.icon(top, Ui.ICONS.Chosen, Ui.SMALL, C.brand)
		end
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
		chip.Size = UDim2.new(0, 0, 0, 0)
		chip.AutomaticSize = Enum.AutomaticSize.XY
		chip.BackgroundColor3 = C.bg
		chip.BorderSizePixel = 0
		chip.LayoutOrder = nextOrder()
		corner(chip, 4)
		padding(chip, 8, 3)
		local layout = Instance.new("UIListLayout")
		layout.SortOrder = Enum.SortOrder.LayoutOrder
		layout.Parent = chip
		local value = Ui.text(chip, stat.value, { bold = true, size = 15, color = stat.color })
		value.Size = UDim2.new(0, 0, 0, 0)
		value.AutomaticSize = Enum.AutomaticSize.XY
		value.TextWrapped = false
		local label = Ui.text(chip, stat.label, { size = 11, dim = true })
		label.Size = UDim2.new(0, 0, 0, 0)
		label.AutomaticSize = Enum.AutomaticSize.XY
		label.TextWrapped = false
		chip.Parent = row
	end
	return row
end

export type DiffLine = { kind: string, text: string }

-- A code diff in Claudio's code box: script background, 4 px corners, Studio's diff colours.
function Ui.diff(parent: Instance, lines: { DiffLine }): Frame
	local frame = Ui.list(parent, 0)
	frame.Name = "Diff"
	frame.BackgroundTransparency = 0
	frame.BackgroundColor3 = C.code
	frame.ClipsDescendants = true
	corner(frame, 4)
	padding(frame, 0, 4)
	for _, line in lines do
		local label = Ui.text(frame, (if line.kind == "@" then "" else line.kind .. " ") .. line.text, { mono = true })
		label.TextWrapped = true
		label.TextColor3 = if line.kind == "+" then C.ok elseif line.kind == "-" then C.danger elseif line.kind == "@" then C.accent else C.codeText
		if line.kind == "+" or line.kind == "-" then
			label.BackgroundTransparency = 0
			label.BackgroundColor3 = if line.kind == "+" then C.added else C.removed
		end
		padding(label, 6, 0)
	end
	return frame
end

-- A row of small rounded suggestions under a message, like "Check this place".
function Ui.chips(parent: Instance): Frame
	return Ui.row(parent)
end

function Ui.chip(parent: Instance, text: string, onClick: () -> ()): TextButton
	local button = Instance.new("TextButton")
	button.AutoButtonColor = true
	button.Size = UDim2.new()
	button.AutomaticSize = Enum.AutomaticSize.XY
	button.Text = text
	button.TextSize = Ui.SMALL + 1
	button.FontFace = Ui.FONT
	button.BackgroundColor3 = C.surface
	button.TextColor3 = C.fg
	button.BorderSizePixel = 0
	button.LayoutOrder = nextOrder()
	corner(button, 12)
	padding(button, 10, 4)
	Ui.glow(button, C.line, 0)
	button.Activated:Connect(onClick)
	button.Parent = parent
	return button
end

-- A tool line inside a reply, as in Claudio: "● Read 42 scripts". The dot is green when done,
-- red when it failed and dim while it runs.
function Ui.step(parent: Instance, text: string, color: Color3?): Frame
	local row = Instance.new("Frame")
	row.Name = "ToolCall"
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 0)
	row.AutomaticSize = Enum.AutomaticSize.Y
	row.LayoutOrder = nextOrder()
	hlist(row, 6, Enum.VerticalAlignment.Top)
	local dot = Instance.new("TextLabel")
	dot.BackgroundTransparency = 1
	dot.Size = UDim2.fromOffset(10, 16)
	dot.Text = "●"
	dot.TextSize = 12
	dot.FontFace = Ui.FONT
	dot.TextColor3 = color or C.ok
	dot.LayoutOrder = 1
	dot.Parent = row
	local label = Ui.text(row, text, { size = 12 })
	label.Size = UDim2.new(1, -16, 0, 0)
	label.TextColor3 = if color == C.danger then C.danger else C.fg2
	label.LayoutOrder = 2
	row.Parent = parent
	return row
end
Ui.toolLine = Ui.step

export type BubbleRole = "user" | "assistant"

-- One chat message (Claudio's MessageBubble): the person's own messages sit on the right in a
-- panel-coloured bubble, 85 % wide at most; shipLua's replies are plain text on the panel.
function Ui.bubble(parent: Instance, role: BubbleRole, text: string): Frame
	local row = Instance.new("Frame")
	row.Name = if role == "user" then "UserMessage" else "AssistantMessage"
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 0)
	row.AutomaticSize = Enum.AutomaticSize.Y
	row.LayoutOrder = nextOrder()
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.HorizontalAlignment = if role == "user" then Enum.HorizontalAlignment.Right else Enum.HorizontalAlignment.Left
	layout.Parent = row
	local bubble = Instance.new("Frame")
	bubble.Name = "Bubble"
	bubble.BorderSizePixel = 0
	bubble.LayoutOrder = 1
	if role == "user" then
		-- Sized to the text, never wider than 85 % of the panel.
		bubble.Size = UDim2.new()
		bubble.AutomaticSize = Enum.AutomaticSize.XY
		bubble.BackgroundColor3 = C.surface
		bubble.BackgroundTransparency = 0
		corner(bubble, 8)
		padding(bubble, 10, 8)
		local label = Instance.new("TextLabel")
		label.BackgroundTransparency = 1
		label.AutomaticSize = Enum.AutomaticSize.XY
		label.Size = UDim2.new()
		label.TextWrapped = true
		label.TextXAlignment = Enum.TextXAlignment.Left
		label.Text = text
		label.TextSize = Ui.TEXT
		label.FontFace = Ui.FONT
		label.TextColor3 = C.fg
		label.Parent = bubble
		local limit = Instance.new("UISizeConstraint")
		limit.Parent = label
		local function fit()
			local width = row.AbsoluteSize.X
			if width > 0 then
				limit.MaxSize = Vector2.new(math.max(40, math.floor(width * 0.85) - 20), math.huge)
			end
		end
		row:GetPropertyChangedSignal("AbsoluteSize"):Connect(fit)
		task.defer(fit)
	else
		bubble.Size = UDim2.new(1, 0, 0, 0)
		bubble.AutomaticSize = Enum.AutomaticSize.Y
		bubble.BackgroundTransparency = 1
		local inner = Instance.new("UIListLayout")
		inner.SortOrder = Enum.SortOrder.LayoutOrder
		inner.Padding = UDim.new(0, 6)
		inner.Parent = bubble
		Ui.markdown(bubble, text)
	end
	bubble.Parent = row
	row.Parent = parent
	return row
end

-- The line under a reply (Claudio's Actions row): the shipLua mark and quiet details such as
-- "just now · 2,140 tokens".
function Ui.replyFooter(parent: Instance, text: string): Frame
	local row = Instance.new("Frame")
	row.Name = "Actions"
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 20)
	row.LayoutOrder = nextOrder()
	hlist(row, 6)
	local mark = Instance.new("Frame")
	mark.Size = UDim2.fromOffset(12, 12)
	mark.BackgroundColor3 = Ui.BRAND
	mark.BorderSizePixel = 0
	mark.LayoutOrder = 1
	corner(mark, 3)
	mark.Parent = row
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.AutomaticSize = Enum.AutomaticSize.X
	label.Size = UDim2.fromOffset(0, 16)
	label.Text = text
	label.TextSize = Ui.SMALL
	label.FontFace = Ui.FONT
	label.TextColor3 = C.fg2
	label.LayoutOrder = 2
	label.Parent = row
	row.Parent = parent
	return row
end

export type PermissionOptions = {
	title: string,
	detail: string?,
	warning: string?,
	onAllow: () -> (),
	onAllowChat: (() -> ())?,
	onDeny: () -> (),
	allowLabel: string?,
}

-- Claudio's PermissionCard: the panel colour outlined in the main colour (1.5 px), a medium
-- title, what will change, and Allow / Allow for this chat / Deny. Returns the card so callers
-- can put a diff in it before the buttons (the buttons are always last).
function Ui.permission(parent: Instance, options: PermissionOptions): Frame
	local card = Ui.list(parent, 6)
	card.Name = "PermissionCard"
	card.BackgroundTransparency = 0
	card.BackgroundColor3 = C.surface
	corner(card, 8)
	padding(card, 10, 8)
	local stroke = Instance.new("UIStroke")
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	stroke.Color = if options.warning then C.warn else C.brand
	stroke.Thickness = 1.5
	stroke.Parent = card
	Ui.text(card, options.title, { medium = true })
	if options.warning then
		Ui.text(card, options.warning, { size = 12, color = C.warn })
	end
	if options.detail then
		local box = Ui.text(card, options.detail, { mono = true })
		box.BackgroundTransparency = 0
		box.BackgroundColor3 = C.code
		box.TextColor3 = C.codeText
		corner(box, 4)
		padding(box, 6, 4)
	end
	local buttons = Instance.new("Frame")
	buttons.Name = "Buttons"
	buttons.BackgroundTransparency = 1
	buttons.Size = UDim2.new(1, 0, 0, 0)
	buttons.AutomaticSize = Enum.AutomaticSize.Y
	buttons.LayoutOrder = 2000000000 -- always last, after anything a caller adds
	local layout = hlist(buttons, 6)
	layout.Wraps = true
	Ui.button(buttons, options.allowLabel or "Allow", options.onAllow, { primary = true })
	if options.onAllowChat then
		Ui.button(buttons, "Allow for this chat", options.onAllowChat)
	end
	Ui.button(buttons, "Deny", options.onDeny)
	buttons.Parent = card
	return card
end

-- Claudio's usage ring: two half wedges cut with UIGradient over a dim disc, with a hole in the
-- middle. `share` is 0 to 1. Returns the ring and a function that sets a new share.
function Ui.usageRing(parent: Instance, share: number, edge: number?): (TextButton, (number) -> ())
	local size = edge or 18
	local ring = Instance.new("TextButton")
	ring.Name = "Usage"
	ring.Size = UDim2.fromOffset(size, size)
	ring.BackgroundColor3 = C.fg2
	ring.BorderSizePixel = 0
	ring.AutoButtonColor = false
	ring.Text = ""
	ring.LayoutOrder = nextOrder()
	corner(ring, size)
	local wedges: { { frame: Frame, gradient: UIGradient, order: number } } = {}
	for order, side in { "Right", "Left" } do
		local half = Instance.new("Frame")
		half.Name = side
		half.Size = UDim2.fromOffset(size / 2, size)
		half.Position = UDim2.fromOffset(if side == "Right" then size / 2 else 0, 0)
		half.BackgroundTransparency = 1
		half.ClipsDescendants = true
		half.Parent = ring
		local wedge = Instance.new("Frame")
		wedge.Name = "Wedge"
		wedge.Size = UDim2.fromOffset(size, size)
		wedge.Position = UDim2.fromOffset(if side == "Right" then -size / 2 else 0, 0)
		wedge.BorderSizePixel = 0
		wedge.Parent = half
		corner(wedge, size)
		local gradient = Instance.new("UIGradient")
		gradient.Transparency = NumberSequence.new({
			NumberSequenceKeypoint.new(0, 0),
			NumberSequenceKeypoint.new(0.4999, 0),
			NumberSequenceKeypoint.new(0.5, 1),
			NumberSequenceKeypoint.new(1, 1),
		})
		gradient.Parent = wedge
		table.insert(wedges, { frame = wedge, gradient = gradient, order = order })
	end
	local hole = Instance.new("Frame")
	hole.Name = "Hole"
	hole.AnchorPoint = Vector2.new(0.5, 0.5)
	hole.Position = UDim2.fromScale(0.5, 0.5)
	hole.Size = UDim2.fromOffset(size - 6, size - 6)
	hole.BackgroundColor3 = C.surface
	hole.BorderSizePixel = 0
	hole.ZIndex = 5
	corner(hole, size)
	hole.Parent = ring
	local function set(value: number)
		local used = math.clamp(value, 0, 1)
		-- Claudio's colour: the main colour up to half, then amber toward the error colour.
		local colour = if used <= 0.5 then C.brand else Color3.fromRGB(214, 158, 46):Lerp(C.danger, math.clamp((used - 0.5) / 0.45, 0, 1))
		for _, wedge in wedges do
			local portion = math.clamp((used - (wedge.order - 1) * 0.5) / 0.5, 0, 1)
			wedge.frame.Visible = portion > 0
			wedge.frame.BackgroundColor3 = colour
			wedge.gradient.Rotation = (wedge.order - 1) * 180 + 180 * portion
		end
	end
	set(share)
	ring.Parent = parent
	return ring, set
end

-- Each Agent keeps one colour, picked from its name, so its icon looks the same everywhere.
local AVATAR_COLORS = { 0x2F5BFF, 0x4CB782, 0xEB9F86, 0xC45BD8, 0xE5B13A, 0x4CB8C4, 0xE5625E, 0x8A8FF0 }

function Ui.avatarColor(name: string): Color3
	local sum = 0
	for i = 1, #name do
		sum = (sum * 31 + string.byte(name, i)) % 1000003
	end
	return rgb(AVATAR_COLORS[sum % #AVATAR_COLORS + 1])
end

-- "Builder" → "Bu", "QA" → "QA", "Brain" → "B": the letters on an Agent's icon.
function Ui.initials(name: string): string
	local upper = string.gsub(name, "[^%u]", "")
	if #upper >= 2 and #upper <= 3 and #name <= 4 then
		return upper
	end
	local first = string.match(name, "%w") or "?"
	if #name > 5 then
		local second = string.match(name, "^%w(%l)")
		if second then
			return string.upper(first) .. second
		end
	end
	return string.upper(first)
end

-- A round icon with the Agent's letters. `ring` draws the panel colour around it, so stacked
-- icons look cut out of each other. `grey` is for a paused Agent.
function Ui.avatar(parent: Instance, name: string, size: number?, ring: boolean?, grey: boolean?): Frame
	local px = size or 18
	local dot = Instance.new("Frame")
	dot.Size = UDim2.fromOffset(px, px)
	dot.BackgroundColor3 = if grey then C.fg3 else Ui.avatarColor(name)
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
	letter.Text = if px >= 24 then Ui.initials(name) else string.upper(string.sub(name, 1, 1))
	letter.TextSize = if px >= 24 then 11 else math.floor(px * 0.6)
	letter.FontFace = Ui.MEDIUM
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
	local layout = hlist(stack, -math.floor(px * 0.35))
	layout.Padding = UDim.new(0, -math.floor(px * 0.35))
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
	button.AutoButtonColor = false
	button.BackgroundTransparency = 1
	button.Text = ""
	button.Size = UDim2.new(1, 0, 0, 26)
	button.LayoutOrder = nextOrder()
	corner(button, 6)
	if onClick then
		hover(button, C.surface)
	end
	local layout = hlist(button, 6)
	layout.HorizontalAlignment = Enum.HorizontalAlignment.Center
	local function words(text: string, strong: boolean?)
		local label = Instance.new("TextLabel")
		label.BackgroundTransparency = 1
		label.AutomaticSize = Enum.AutomaticSize.X
		label.Size = UDim2.fromOffset(0, 18)
		label.Text = text
		label.TextSize = Ui.SMALL
		label.FontFace = if strong then Ui.MEDIUM else Ui.FONT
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
		button.Activated:Connect(onClick)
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
	Ui.markdown(block, text)
	return block
end

-- While something works: Claudio's "✻" in the main colour, breathing, then quiet text.
function Ui.progress(parent: Instance, text: string): Frame
	local row = Instance.new("Frame")
	row.Name = "Working"
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 0)
	row.AutomaticSize = Enum.AutomaticSize.Y
	row.LayoutOrder = nextOrder()
	hlist(row, 6, Enum.VerticalAlignment.Top)
	local star = Instance.new("TextLabel")
	star.BackgroundTransparency = 1
	star.Size = UDim2.fromOffset(12, 16)
	star.Text = "✻"
	star.TextSize = Ui.TEXT
	star.FontFace = Ui.FONT
	star.TextColor3 = C.brand
	star.LayoutOrder = 1
	star.Parent = row
	local label = Ui.text(row, text, { size = 12, dim = true })
	label.Size = UDim2.new(1, -18, 0, 0)
	label.LayoutOrder = 2
	row.Parent = parent
	local info = TweenInfo.new(0.9, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut, -1, true)
	TweenService:Create(star, info, { TextTransparency = 0.6 }):Play()
	return row
end
Ui.working = Ui.progress

-- A quiet message for an empty list, as Claudio's empty chat list: dim, centred text.
function Ui.empty(parent: Instance, title: string, detail: string?): Frame
	local frame = Ui.list(parent, 4)
	local pad = Instance.new("UIPadding")
	pad.PaddingTop = UDim.new(0, 8)
	pad.PaddingBottom = UDim.new(0, 8)
	pad.Parent = frame
	local heading = Ui.text(frame, title, { medium = true })
	heading.TextXAlignment = Enum.TextXAlignment.Center
	if detail then
		local text = Ui.text(frame, detail, { size = 12, dim = true })
		text.TextXAlignment = Enum.TextXAlignment.Center
	end
	return frame
end

-- The panel header on the sign-in screens: the shipLua name with a small blue mark.
function Ui.header(parent: Instance, title: string, subtitle: string?): Frame
	local frame = Ui.list(parent, 2)
	local top = Instance.new("Frame")
	top.BackgroundTransparency = 1
	top.Size = UDim2.new(1, 0, 0, 22)
	top.LayoutOrder = nextOrder()
	hlist(top, 8)
	local mark = Instance.new("Frame")
	mark.Size = UDim2.fromOffset(8, 8)
	mark.BackgroundColor3 = Ui.BRAND
	mark.BorderSizePixel = 0
	mark.LayoutOrder = 1
	corner(mark, 4)
	mark.Parent = top
	local name = Instance.new("TextLabel")
	name.BackgroundTransparency = 1
	name.AutomaticSize = Enum.AutomaticSize.X
	name.Size = UDim2.fromOffset(0, 22)
	name.Text = title
	name.TextSize = 15
	name.FontFace = Ui.MEDIUM
	name.TextColor3 = C.fg
	name.LayoutOrder = 2
	name.Parent = top
	top.Parent = frame
	if subtitle then
		Ui.text(frame, subtitle, { size = 12, dim = true })
	end
	return frame
end

-- ───────────── Replies written in Markdown ─────────────

-- A colour as RichText wants it: "RRGGBB".
local function hex(colour: Color3): string
	return colour:ToHex()
end

-- One paragraph block as RichText (headings, bold, lists, inline code, quiet source numbers).
function Ui.richText(parent: Instance, text: string, options: TextOptions?): TextLabel
	local opts: TextOptions = options or {}
	local label = Ui.text(parent, "", opts)
	label.RichText = true
	label.Text = Markdown.rich(text, label.TextSize, hex(C.fg3))
	label.LineHeight = 1.1
	return label
end

-- A code block (Claudio's CodeBlock): the script colours, mono text you can select, and Copy.
function Ui.codeBlock(parent: Instance, code: string, language: string?): Frame
	local frame = Ui.list(parent, 4)
	frame.Name = "CodeBlock"
	frame.BackgroundTransparency = 0
	frame.BackgroundColor3 = C.code
	corner(frame, 6)
	padding(frame, 8, 6)
	Ui.glow(frame, C.line, 0)
	local top = Instance.new("Frame")
	top.BackgroundTransparency = 1
	top.Size = UDim2.new(1, 0, 0, 16)
	top.LayoutOrder = nextOrder()
	top.Parent = frame
	local lang = Instance.new("TextLabel")
	lang.BackgroundTransparency = 1
	lang.Size = UDim2.new(1, -50, 1, 0)
	lang.TextXAlignment = Enum.TextXAlignment.Left
	lang.Text = language or "code"
	lang.TextSize = 11
	lang.FontFace = Ui.FONT
	lang.TextColor3 = C.fg3
	lang.Parent = top
	local box = Instance.new("TextBox")
	box.BackgroundTransparency = 1
	box.ClearTextOnFocus = false
	box.TextEditable = false
	box.MultiLine = true
	box.TextWrapped = true
	box.TextXAlignment = Enum.TextXAlignment.Left
	box.TextYAlignment = Enum.TextYAlignment.Top
	box.Size = UDim2.new(1, 0, 0, 0)
	box.AutomaticSize = Enum.AutomaticSize.Y
	box.Text = code
	box.TextSize = Ui.SMALL
	box.FontFace = Ui.MONO
	box.TextColor3 = C.codeText
	box.LayoutOrder = nextOrder()
	box.Parent = frame
	local copy = Instance.new("TextButton")
	copy.BackgroundTransparency = 1
	copy.AnchorPoint = Vector2.new(1, 0)
	copy.Position = UDim2.fromScale(1, 0)
	copy.Size = UDim2.fromOffset(46, 16)
	copy.TextXAlignment = Enum.TextXAlignment.Right
	copy.Text = "Select"
	copy.TextSize = 11
	copy.FontFace = Ui.MEDIUM
	copy.TextColor3 = C.accent
	copy.Parent = top
	-- Studio has no clipboard API for plugins: select the code so Ctrl+C copies it.
	copy.Activated:Connect(function()
		box:CaptureFocus()
		box.SelectionStart = 1
		box.CursorPosition = #box.Text + 1
		copy.Text = "Ctrl+C"
	end)
	return frame
end

-- A Markdown table (Claudio's Table): a bold header row, rows in turn a little lighter, a thin
-- outline and 6 px corners. Columns share the width evenly.
function Ui.table(parent: Instance, rows: { { string } }): Frame
	local frame = Ui.list(parent, 0)
	frame.Name = "Table"
	frame.BackgroundTransparency = 0
	frame.BackgroundColor3 = C.surface
	frame.ClipsDescendants = true
	corner(frame, 6)
	Ui.glow(frame, C.line, 0)
	local columns = 1
	for _, row in rows do
		columns = math.max(columns, #row)
	end
	for index, cells in rows do
		local line = Instance.new("Frame")
		line.BorderSizePixel = 0
		line.BackgroundColor3 = if index == 1 then C.surface3 else C.surface2
		line.BackgroundTransparency = if index == 1 then 0 elseif index % 2 == 0 then 1 else 0.6
		line.Size = UDim2.new(1, 0, 0, 0)
		line.AutomaticSize = Enum.AutomaticSize.Y
		line.LayoutOrder = nextOrder()
		hlist(line, 0, Enum.VerticalAlignment.Top)
		for column = 1, columns do
			local cell = Instance.new("TextLabel")
			cell.BackgroundTransparency = 1
			cell.Size = UDim2.new(1 / columns, 0, 0, 0)
			cell.AutomaticSize = Enum.AutomaticSize.Y
			cell.TextWrapped = true
			cell.RichText = true
			cell.TextXAlignment = Enum.TextXAlignment.Left
			cell.TextYAlignment = Enum.TextYAlignment.Top
			cell.Text = Markdown.cell(cells[column] or "", hex(C.fg3))
			cell.TextSize = Ui.SMALL
			cell.FontFace = if index == 1 then Ui.MEDIUM else Ui.FONT
			cell.TextColor3 = if index == 1 then C.fg else C.fg2
			cell.LayoutOrder = column
			padding(cell, 6, 4)
			cell.Parent = line
		end
		line.Parent = frame
	end
	return frame
end

-- A whole reply: paragraphs as RichText, tables as tables, code in code blocks, in order.
function Ui.markdown(parent: Instance, text: string, options: TextOptions?): Frame
	local frame = Ui.list(parent, 6)
	frame.Name = "Markdown"
	local ok, segments = pcall(Markdown.split, text)
	if not ok then
		Ui.text(frame, text, options)
		return frame
	end
	for _, segment in segments do
		if segment.kind == "code" then
			Ui.codeBlock(frame, segment.text, segment.language)
		elseif segment.kind == "table" and segment.rows then
			Ui.table(frame, segment.rows)
		else
			local drawn, problem = pcall(Ui.richText, frame, segment.text, options)
			if not drawn then
				warn("[shipLua] " .. tostring(problem))
				Ui.text(frame, segment.text, options)
			end
		end
	end
	return frame
end

-- A row that opens and closes what is under it (Claudio's "Thinking" and tool groups). The
-- caller keeps whether it is open, since the panel draws itself again from its state. Returns
-- the inside when open.
function Ui.disclosure(parent: Instance, text: string, opened: boolean, toggle: () -> (), dot: Color3?): Frame?
	local block = Ui.list(parent, 4)
	block.Name = "Disclosure"
	local head = Instance.new("TextButton")
	head.BackgroundTransparency = 1
	head.AutoButtonColor = false
	head.Text = ""
	head.Size = UDim2.new(1, 0, 0, 18)
	head.LayoutOrder = nextOrder()
	hlist(head, 6)
	local mark = Instance.new("TextLabel")
	mark.BackgroundTransparency = 1
	mark.Size = UDim2.fromOffset(10, 16)
	mark.Text = if dot then "●" else "✻"
	mark.TextSize = 12
	mark.FontFace = Ui.FONT
	mark.TextColor3 = dot or C.fg3
	mark.LayoutOrder = 1
	mark.Parent = head
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.AutomaticSize = Enum.AutomaticSize.X
	label.Size = UDim2.fromOffset(0, 16)
	label.Text = text .. (if opened then "  ▾" else "  ▸")
	label.TextSize = Ui.SMALL
	label.FontFace = Ui.FONT
	label.TextColor3 = C.fg2
	label.LayoutOrder = 2
	label.Parent = head
	head.MouseEnter:Connect(function()
		label.TextColor3 = C.fg
	end)
	head.MouseLeave:Connect(function()
		label.TextColor3 = C.fg2
	end)
	head.Activated:Connect(toggle)
	head.Parent = block
	if not opened then
		return nil
	end
	local inside = Ui.list(block, 4)
	padding(inside, 16, 0, 0, 0)
	return inside
end

return Ui
