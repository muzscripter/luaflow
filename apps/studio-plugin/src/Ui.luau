-- Small helpers that build the panel out of plain instances, coloured by the Studio theme.
local TweenService = game:GetService("TweenService")

local Ui = {}

local Colors = Enum.StudioStyleGuideColor

local function theme(color: Enum.StudioStyleGuideColor, modifier: Enum.StudioStyleGuideModifier?): Color3
	local studio = settings().Studio
	return studio.Theme:GetColor(color, modifier or Enum.StudioStyleGuideModifier.Default)
end
Ui.theme = theme

Ui.SEVERITY_COLORS = {
	CRITICAL = Color3.fromRGB(229, 72, 77),
	HIGH = Color3.fromRGB(240, 128, 60),
	MEDIUM = Color3.fromRGB(230, 180, 60),
	LOW = Color3.fromRGB(110, 160, 230),
	INFO = Color3.fromRGB(150, 150, 160),
}
Ui.ACCENT = Color3.fromRGB(64, 196, 150)

local order = 0
local function nextOrder(): number
	order += 1
	return order
end

function Ui.clear(container: Instance)
	for _, child in container:GetChildren() do
		if not child:IsA("UIListLayout") and not child:IsA("UIPadding") then
			child:Destroy()
		end
	end
end

function Ui.list(parent: Instance, padding: number?): Frame
	local frame = Instance.new("Frame")
	frame.BackgroundTransparency = 1
	frame.Size = UDim2.new(1, 0, 0, 0)
	frame.AutomaticSize = Enum.AutomaticSize.Y
	frame.LayoutOrder = nextOrder()
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, padding or 6)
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
	label.TextColor3 = opts.color
		or if opts.dim then theme(Colors.DimmedText) else theme(Colors.MainText)
	label.LayoutOrder = nextOrder()
	label.Parent = parent
	return label
end

export type ButtonOptions = {
	primary: boolean?,
	width: number?,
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
	button.BackgroundColor3 = if opts.primary then Ui.ACCENT else theme(Colors.Button)
	button.TextColor3 = if opts.primary then Color3.fromRGB(10, 20, 16) else theme(Colors.ButtonText)
	button.BorderSizePixel = 0
	button.LayoutOrder = nextOrder()
	local round = Instance.new("UICorner")
	round.CornerRadius = UDim.new(0, 6)
	round.Parent = button
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, 10)
	pad.PaddingRight = UDim.new(0, 10)
	pad.Parent = button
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
	box.BackgroundColor3 = theme(Colors.InputFieldBackground)
	box.TextColor3 = theme(Colors.MainText)
	box.PlaceholderColor3 = theme(Colors.DimmedText)
	box.BorderSizePixel = 0
	box.LayoutOrder = nextOrder()
	local pad = Instance.new("UIPadding")
	pad.PaddingLeft = UDim.new(0, 6)
	pad.PaddingRight = UDim.new(0, 6)
	pad.PaddingTop = UDim.new(0, 4)
	pad.Parent = box
	local stroke = Instance.new("UIStroke")
	stroke.Color = theme(Colors.InputFieldBorder)
	stroke.Parent = box
	local round = Instance.new("UICorner")
	round.CornerRadius = UDim.new(0, 4)
	round.Parent = box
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

-- A card tinted toward its accent, with a soft outline, so severity reads at a glance.
function Ui.card(parent: Instance, accent: Color3?): Frame
	local frame = Ui.list(parent, 5)
	frame.BackgroundTransparency = 0
	local base = theme(Colors.Item)
	frame.BackgroundColor3 = if accent then base:Lerp(accent, 0.07) else base
	corner(frame, 6)
	padding(frame, 10, 8)
	local stroke = Instance.new("UIStroke")
	stroke.Color = accent or theme(Colors.Border)
	stroke.Transparency = if accent then 0.45 else 0.3
	stroke.Parent = frame
	return frame
end

-- A small pill: a severity, a confidence, "NEW". Sized to its text.
function Ui.badge(parent: Instance, text: string, color: Color3?): TextLabel
	local tint = color or theme(Colors.DimmedText)
	local label = Instance.new("TextLabel")
	label.Size = UDim2.new(0, 0, 0, 18)
	label.AutomaticSize = Enum.AutomaticSize.X
	label.BackgroundColor3 = tint
	label.BackgroundTransparency = 0.82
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

-- A heading inside the panel, with an optional line under it.
function Ui.section(parent: Instance, title: string, hint: string?): Frame
	local frame = Ui.list(parent, 2)
	local pad = Instance.new("UIPadding")
	pad.PaddingTop = UDim.new(0, 4)
	pad.Parent = frame
	Ui.text(frame, title, { bold = true, size = 14 })
	if hint then
		Ui.text(frame, hint, { size = 12, dim = true })
	end
	return frame
end

export type NoticeKind = "info" | "success" | "warning" | "error"
local NOTICE_COLORS: { [string]: Color3 } = {
	info = Color3.fromRGB(110, 160, 230),
	success = Ui.ACCENT,
	warning = Color3.fromRGB(230, 180, 60),
	error = Color3.fromRGB(229, 72, 77),
}
local NOTICE_WORDS: { [string]: string } = {
	info = "Note",
	success = "Done",
	warning = "Heads up",
	error = "Problem",
}

-- A tinted box with a one-word label: what happened, in a sentence.
function Ui.notice(parent: Instance, kind: NoticeKind, text: string): Frame
	local color = NOTICE_COLORS[kind]
	local card = Ui.card(parent, color)
	Ui.badge(card, NOTICE_WORDS[kind], color)
	Ui.text(card, text, { size = 13 })
	return card
end

export type Tab = { id: string, label: string }

-- A segmented control: the selected tab is filled, the others are plain text.
function Ui.tabs(parent: Instance, tabs: { Tab }, selected: string, onSelect: (id: string) -> ()): Frame
	local bar = Instance.new("Frame")
	bar.Size = UDim2.new(1, 0, 0, 32)
	bar.BackgroundColor3 = theme(Colors.InputFieldBackground)
	bar.BorderSizePixel = 0
	bar.LayoutOrder = nextOrder()
	corner(bar, 6)
	padding(bar, 3, 3)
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
		button.TextSize = 13
		button.Font = if active then Enum.Font.GothamBold else Enum.Font.GothamMedium
		button.BackgroundColor3 = if active then Ui.ACCENT else theme(Colors.InputFieldBackground)
		button.BackgroundTransparency = if active then 0 else 1
		button.TextColor3 = if active then Color3.fromRGB(10, 20, 16) else theme(Colors.DimmedText)
		button.BorderSizePixel = 0
		button.LayoutOrder = index
		corner(button, 4)
		button.Activated:Connect(function()
			onSelect(tab.id)
		end)
		button.Parent = bar
	end
	bar.Parent = parent
	return bar
end

export type Stat = { label: string, value: string, color: Color3? }

-- A row of small figures, for example "2 critical · 1 high".
function Ui.stats(parent: Instance, stats: { Stat }): Frame
	local row = Ui.row(parent)
	for _, stat in stats do
		local chip = Instance.new("Frame")
		chip.Size = UDim2.new(0, 0, 0, 36)
		chip.AutomaticSize = Enum.AutomaticSize.X
		chip.BackgroundColor3 = theme(Colors.InputFieldBackground)
		chip.BorderSizePixel = 0
		chip.LayoutOrder = nextOrder()
		corner(chip, 6)
		padding(chip, 8, 3)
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

-- A line of text with a bar sliding under it, while the server works.
function Ui.progress(parent: Instance, text: string): Frame
	local frame = Ui.list(parent, 4)
	Ui.text(frame, text, { size = 12, dim = true })
	local track = Instance.new("Frame")
	track.Size = UDim2.new(1, 0, 0, 3)
	track.BackgroundColor3 = theme(Colors.InputFieldBackground)
	track.BorderSizePixel = 0
	track.ClipsDescendants = true
	track.LayoutOrder = nextOrder()
	corner(track, 2)
	local bar = Instance.new("Frame")
	bar.Size = UDim2.new(0.3, 0, 1, 0)
	bar.Position = UDim2.new(-0.3, 0, 0, 0)
	bar.BackgroundColor3 = Ui.ACCENT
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

return Ui
