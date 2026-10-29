-- Builds the panel out of plain instances in shipLua's look: a dark surface, blue accents and
-- soft glows, the same colours as the website.
local TweenService = game:GetService("TweenService")

local Ui = {}

local function rgb(hex: number): Color3
	return Color3.fromRGB(bit32.rshift(hex, 16), bit32.band(bit32.rshift(hex, 8), 0xFF), bit32.band(hex, 0xFF))
end

-- The website's tokens (apps/web/app/globals.css).
Ui.C = {
	bg = rgb(0x09090B),
	surface = rgb(0x111114),
	surface2 = rgb(0x18181B),
	surface3 = rgb(0x1F1F23),
	line = rgb(0x222226),
	lineStrong = rgb(0x2E2E33),
	fg = rgb(0xF4F4F5),
	fg2 = rgb(0xA1A1AA),
	fg3 = rgb(0x71717A),
	accent = rgb(0x93A4F4),
	brand = rgb(0x2F5BFF),
	brandHover = rgb(0x4A70FF),
	ok = rgb(0x4CB782),
	warn = rgb(0xD9A441),
	danger = rgb(0xE5625E),
}
local C = Ui.C

Ui.SEVERITY_COLORS = {
	CRITICAL = rgb(0xE5625E),
	HIGH = rgb(0xDC8A5A),
	MEDIUM = rgb(0xCFA64E),
	LOW = rgb(0x8394BD),
	INFO = rgb(0x71717A),
}
Ui.ACCENT = C.brand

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
	button.TextColor3 = if opts.primary then C.fg elseif opts.danger then C.danger else C.fg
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
	box.BackgroundColor3 = C.bg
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
local NOTICE_COLORS: { [string]: Color3 } = {
	info = C.accent,
	success = C.ok,
	warning = C.warn,
	error = C.danger,
}

function Ui.upgrade(parent: Instance)
	local url = "https://shiplua.com/pricing"
	Ui.button(parent, "Upgrade to add more", function()
		local opened = pcall(function()
			game:GetService("GuiService"):OpenBrowserWindow(url)
		end)
		if not opened then
			Ui.copyable(parent, url, true)
		end
	end)
end

-- A tinted box with one plain sentence: what happened, or what to do.
function Ui.notice(parent: Instance, kind: NoticeKind, text: string): Frame
	local color = NOTICE_COLORS[kind]
	local card = Ui.card(parent, color)
	Ui.text(card, text, { size = 13, color = if kind == "error" then C.fg else nil })
	if string.find(string.lower(text), "upgrade", 1, true) then
		Ui.upgrade(card)
	end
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
		button.TextColor3 = if active then C.fg else C.fg2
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
	frame.BackgroundColor3 = C.bg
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
	mark.BackgroundColor3 = C.brand
	mark.BorderSizePixel = 0
	mark.LayoutOrder = nextOrder()
	corner(mark, 5)
	Ui.glow(mark, C.brandHover, 0.2)
	mark.Parent = top
	local name = Ui.text(top, title, { size = 18, bold = true })
	name.Size = UDim2.new(1, -20, 0, 0)
	if subtitle then
		Ui.text(frame, subtitle, { size = 12, dim = true })
	end
	return frame
end

return Ui
